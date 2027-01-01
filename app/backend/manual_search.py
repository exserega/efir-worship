"""Адреса и быстрый поиск цитат в локальных переводах."""
import re
import sqlite3
from contextlib import closing
from itertools import product

from backend.domain import reference_key
from backend.verse_navigation import chapter_verses, neighbors
from scripture.books import ALIASES, DISPLAY, normalize
from scripture.english import ENGLISH_ALIASES


ADDRESS = re.compile(
    r"(?P<book>(?:[1-4]\s*)?[^\d:]+?)\s*(?P<chapter>\d{1,4})"
    r"(?:(?:\s*[:.,]\s*|\s+)(?P<verse>\d{1,4})(?:\s*[-–—]\s*(?P<end>\d{1,4}))?)?"
)


def from_archive(path, query, translation):
    # Соединение на время запроса, чтобы поиск не задерживал команды пульта.
    with closing(sqlite3.connect(path.as_uri() + "?mode=ro", uri=True, timeout=2)) as db:
        db.row_factory = sqlite3.Row
        db.execute("BEGIN")
        return search(db, query, translation)


def exact_verses(db, query, translation):
    rows = db.execute(
        "SELECT translation, reference, text FROM verses WHERE key = ? "
        "AND (? IS NULL OR translation = ?) ORDER BY translation LIMIT 20",
        (reference_key(query), translation, translation),
    )
    return list(map(dict, rows))


def address_rows(db, query, translation):
    match = ADDRESS.fullmatch(query.strip().rstrip(":"))
    if not match:
        return None
    book = reference_key(match["book"])
    parts = tuple(normalize(book).split())
    aliases = ALIASES.get(parts, ())
    chapter = int(match["chapter"])
    versions = [translation] if translation else [row[0] for row in db.execute("SELECT DISTINCT translation FROM verses ORDER BY translation")]
    books = [match["book"].strip()]
    if english := ENGLISH_ALIASES.get(parts):
        books.append(english)
    if book == "иоана":
        books.append("Иоанна")
    if len(aliases) == 1:
        books.append(DISPLAY[next(iter(aliases))])
    for candidate in dict.fromkeys(books):
        if not match["verse"]:
            numbered = [item for version in versions
                        for item in chapter_verses(db, version, candidate, chapter).items()]
            if numbered:
                return [row for _, row in sorted(numbered, key=lambda item: item[0])]
        else:
            reference = f'{candidate} {chapter}:{int(match["verse"])}'
            if match["end"]:
                reference += "–" + match["end"]
                rows = [row["current"] for row in neighbors(db, reference, versions)]
            else:
                rows = exact_verses(db, reference, translation)
            if rows:
                return rows
    # Явная ссылка никогда не подменяется ссылкой с похожими цифрами.
    return []


def prefix(word):
    # FTS5 unicode61 сохраняет разницу между кириллическими е и ё.
    # Ограничиваем число вариантов даже для искусственных длинных запросов.
    forms = [word]
    if "е" in word:
        if word.count("е") <= 3:
            forms = ["".join(chars) for chars in product(*("её" if ch == "е" else ch for ch in word))]
        else:
            forms = [word[:word.index("е") + 1], word[:word.index("е")] + "ё"]
    return "(" + " OR ".join(f'"{form}"*' for form in forms) + ")"


def score(row, words):
    tokens = normalize(reference_key(row["text"])).split()
    positions = [[i for i, token in enumerate(tokens) if token.startswith(word)] for word in words]
    if not any(positions):
        return None
    # Сначала фраза целиком, затем слова по порядку с минимальным пропуском.
    gaps = []
    for start in positions[0]:
        last = start
        for possible in positions[1:]:
            last = next((i for i in possible if i > last), -1)
            if last < 0:
                break
        if last >= 0:
            gaps.append(last - start + 1 - len(words))
    if gaps:
        gap = min(gaps)
        if not gap and any(tokens[i:i + len(words)] == words for i in positions[0]):
            return (0, 0)
        return (1 if not gap else 2, gap)
    count = sum(bool(p) for p in positions)
    if count == len(words):
        return (3, 0)
    if count < max(2, (len(words) + 1) // 2):
        return None
    return (4, -count)


def search(db, query, translation=None):
    key = reference_key(query)
    if not key:
        return []
    exact = exact_verses(db, query, translation)
    if exact:
        return exact
    address = address_rows(db, query, translation)
    if address is not None:
        return address
    if ":" in query and any(ch.isdigit() for ch in query):
        return []
    words = normalize(key).split()[:20]
    terms = list(dict.fromkeys(map(prefix, words)))

    def lookup(expression, limit):
        return db.execute(
            "SELECT translation, reference, text FROM verse_search WHERE verse_search MATCH ? "
            "AND (? IS NULL OR translation=?) ORDER BY rank LIMIT ?",
            ("text : (" + expression + ")", translation, translation, limit),
        )

    ranked = {}
    def collect(rows):
        for row in rows:
            label = row["translation"], row["reference"]
            if label not in ranked and (order := score(row, words)) is not None:
                ranked[label] = order, dict(row)

    collect(lookup(" AND ".join(terms), 100))
    informative = list(dict.fromkeys(prefix(word) for word in words if len(word) >= 3))
    if len(terms) >= 3 and len(ranked) < 20 and informative:
        collect(lookup(" OR ".join(informative), 120))
    return [row for _, row in sorted(ranked.values(), key=lambda item: item[0])[:20]]
