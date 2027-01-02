"""Адреса и быстрый поиск цитат в локальных переводах."""
import re
import sqlite3
from contextlib import closing
from itertools import product

from backend.bible_shelf import book_names
from backend.domain import reference_key
from backend.verse_navigation import chapter_verses, neighbors
from scripture.books import normalize
from scripture.listing import Place
from scripture.typed import typed_places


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


def named_rows(db, place, book, versions):
    """Названные стихи в каждом переводе, где они есть."""
    found = []
    for version in versions:
        chapter = chapter_verses(db, version, book, place.chapter)
        first, last = place.first or 1, place.last or max(chapter, default=0)
        if not place.last or all(number in chapter for number in range(first, last + 1)):
            found += [(number, row) for number, row in chapter.items() if first <= number <= last]
    if place.first and place.last and place.last > place.first:
        # Короткий отрывок показываем одним кадром, длинный — по стихам.
        rows = [row["current"] for row in neighbors(db, f"{book} {place.chapter}:{place.first}–{place.last}", versions)]
        if rows:
            return rows
    return [row for _, row in sorted(found, key=lambda item: item[0])]


def address_rows(db, query, translation):
    places = typed_places(query)
    match = ADDRESS.fullmatch(query.strip().rstrip(":"))
    if places is None and not match:
        return None
    versions = [translation] if translation else [
        row[0] for row in db.execute("SELECT DISTINCT translation FROM verses ORDER BY translation")]
    rows = []
    for place in places or ():
        if place.book:
            # В одном переводе может быть «От Иоанна», в другом «Иоанна».
            found = named_rows(db, place, place.book, versions)
            for version in versions if not found else ():
                found += named_rows(db, place, book_names(db, version).get(place.book, place.book), [version])
            rows += found
    if not rows and match:
        # Книга добавленного перевода, которой нет в каноне.
        first = int(match["verse"]) if match["verse"] else None
        place = Place(query, match["book"].strip(), int(match["chapter"]), first, int(match["end"] or first or 0) or None)
        rows = named_rows(db, place, place.book, versions)
    # Явная ссылка никогда не подменяется ссылкой с похожими цифрами.
    return rows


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
    address = address_rows(db, query, translation)
    if address is not None:
        return address
    if exact := exact_verses(db, query, translation):
        return exact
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
    best = [row for _, row in sorted(ranked.values(), key=lambda item: item[0])[:20]]
    return best if translation else with_editions(db, best, words)


def with_editions(db, rows, words):
    """Каждое найденное место со всеми переводами, где есть эти слова. Иначе предел выдачи отрезает выбранный перевод."""
    shown = {(row["translation"], row["reference"]) for row in rows}
    places = {}
    for row in rows:
        places.setdefault(row["reference"], []).append(row)
    for reference, same in places.items():
        same += [row for row in exact_verses(db, reference, None)
                 if (row["translation"], row["reference"]) not in shown and score(row, words) is not None]
    return [row for same in places.values() for row in same]
