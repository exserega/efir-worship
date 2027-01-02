"""Письменные ссылки из сообщения, без правил распознавания речи."""
from dataclasses import dataclass, replace
import re

from scripture import english_titles
from scripture.books import ALIAS_WIDTH, DISPLAY, match_book, normalize, unread_letter
from scripture.english import ENGLISH, ENGLISH_ALIASES
from scripture.grammar import ENGLISH_NAMES, ONE_CHAPTER


@dataclass(frozen=True)
class Place:
    source: str
    book: str | None
    chapter: int
    first: int | None
    last: int | None


@dataclass(frozen=True)
class Word:
    text: str
    start: int
    end: int


# Сокращения из печатных изданий и самого пульта. В речи такие обрывки значат другое.
SHORT_FORMS = {
    "NUM": "числ", "JOS": "ис нав|иснав", "PSA": "псал", "PRO": "пр", "ECC": "екк|экл|экк|екклезиаст|екклезиаста",
    "SOL": "пес|п песн", "LAM": "плч", "JOE": "иоил", "ZEP": "соф", "MAT": "матф", "MAR": "мр", "JOH": "иоана",
    "ROM": "римл", "EPH": "ефес", "PHI": "фил|филип", "COL": "колос", "REV": "отк|апок",
    "1TH": "1 фесс", "2TH": "2 фесс", "1JO": "1 иоана", "2JO": "2 иоана", "3JO": "3 иоана",
}
WRITTEN = {tuple(form.split()): DISPLAY[code] for code, forms in SHORT_FORMS.items() for form in forms.split("|")}
WRITTEN |= ENGLISH_ALIASES
# «is 5:30» посреди сообщения — это время, а «Is 53:5» — Исаия.
CAPITAL = {"is", "act", "song", "songs", "mar", "ti", "пр", "пес", "фил"}
SINGLE = {names[code] for names in (DISPLAY, ENGLISH_NAMES) for code in ONE_CHAPTER}
GOSPEL = {DISPLAY["JOH"], ENGLISH_NAMES["JOH"]}
ROMAN = {"I": "1", "II": "2", "III": "3", "IV": "4"}

ENDING = r"(?![^\W\d_])"
TOKEN = re.compile(rf"(?:1st|2nd|3rd|4th|[1-4]-?(?:ое|ая|го|е|я|й)){ENDING}|[^\W\d_]+|\d+|[^\s]|[\r\n]", re.I)
ORDINAL = re.compile(r"([1-4])-?[^\W\d_]+")
NUMBER = r"\d{1,4}(?!\d)"
SPACE = r"[^\S\r\n]*"
DASH = rf"{SPACE}[-–—−‑]{SPACE}"
SPAN = (rf"(?P<first>{NUMBER})(?:{DASH}(?P<last>{NUMBER})(?P<cross>{SPACE}[:.]{SPACE}{NUMBER})?)?"
        rf"(?:(?:ff?|[a-e]){ENDING})?")
VERSE = re.compile(SPAN)
CHAPTER = re.compile(rf"(?P<chapter>{NUMBER})(?:(?P<sep>{SPACE}[:.,]{SPACE}){SPAN}|"
                     rf"{DASH}(?P<through>{NUMBER})(?!{SPACE}[:.]{SPACE}\d))?")
MARKER = re.compile(r"\d+[.)][ \t]+(?=[^\W\d_]|[1-4])")
SEPARATOR = re.compile(r"\s*(?:[;,\n]|и|and)\s*", re.I)
BOOK_WIDTH = max(ALIAS_WIDTH, max(map(len, WRITTEN)))
CHAPTERS = 20


def spelled(text):
    """Слова ссылки. Точка после сокращения принадлежит ему: «1 Кор.», «ап. Иоанна», «Ис. Нав.»."""
    words = []
    for token in TOKEN.finditer(text):
        source = token.group()
        if source == "." and words and words[-1].text.isalpha():
            words[-1] = replace(words[-1], end=token.end())
            continue
        words.append(Word(ROMAN.get(source) or ORDINAL.sub(r"\1", normalize(source)), token.start(), token.end()))
    return words


def book_at(words, start):
    """Книга и место после её названия. None вместо книги, если название неполное или подходит нескольким."""
    found = None
    for size in range(min(BOOK_WIDTH, len(words) - start), 0, -1):
        if book := WRITTEN.get(tuple(words[start:start + size])):
            found = book, start + size
            break
    codes, size = match_book(words, start)
    if size and (not found or start + size > found[1]):
        found = DISPLAY[next(iter(codes))] if len(codes) == 1 else None, start + size
    title = english_titles.match_title(words, start, False)
    if title and (not found or title[1] > found[1]):
        found = ENGLISH_NAMES[title[0]] if title[2] else None, title[1]
    if found and found[0] in GOSPEL and (unread_letter(words, start) or english_titles.unread_letter(words, start)):
        # Непонятое «послание» перед именем: это может быть не Евангелие.
        return None, found[1]
    return found


def places(text, typed=False):
    spelling = spelled(text)
    words = [word.text for word in spelling]
    book = None
    chapter = end = 0
    for index, word in enumerate(words):
        start = spelling[index].start
        if start < end:
            continue
        if marker := MARKER.match(text, start):
            end = marker.end()
            book = None
            continue

        name = book_at(words, index)
        # Never silently read an invalid numbered book (4 John) as the Gospel.
        if not name and word.isdecimal() and index + 1 < len(words):
            following = book_at(words, index + 1)
            if following and following[0] in {*ENGLISH, *GOSPEL}:
                name = (None, following[1])
        if name and not typed and word in CAPITAL and text[start].islower():
            name = None
        continuation = False
        if name or (word.isalpha() and word not in {"и", "and", "в", "к", "с", "до", "на", "после"}):
            candidate, pos = name or (None, index + 1)
            if pos >= len(words):
                continue
            match = CHAPTER.match(text, spelling[pos].start)
            if not match or (not name and (match["sep"] or "").strip() != ":"):
                continue
            # После целой главы запятая может отделять книгу с номером, а в Послании Иуды — следующий стих.
            verses = candidate in SINGLE and int(match["chapter"]) > 1
            if (match["sep"] or "").strip() == "," and (verses or book_at(words, pos + 2)):
                match = CHAPTER.match(text, match.start(), match.end("chapter"))
            book = candidate
        elif book and word.isdecimal() and SEPARATOR.fullmatch(text[end:start]):
            # Без книги точка может обозначать дату, запятая продолжает список стихов.
            match = CHAPTER.match(text, start)
            if not match or (match["sep"] or "").strip() == ".":
                continue
            if (match["sep"] or "").strip() != ":":
                if text[end:start].strip() != ",":
                    continue
                match = VERSE.match(text, start)
                continuation = True
        else:
            continue

        end = match.end()
        through = None
        if not continuation:
            chapter = int(match["chapter"])
            through = int(match["through"]) if match["through"] else None
        first = int(match["first"]) if match["first"] else None
        last = int(match["last"]) if match["last"] else first
        if book in SINGLE and first is None and (through or chapter > 1):
            # «Иуды 3» и «Jude 24-25» называют стихи единственной главы.
            chapter, first, last, through = 1, chapter, through or chapter, None
        if (match["cross"] or not chapter or first == 0 or (first and last < first)
            or through is not None and not chapter < through < chapter + CHAPTERS):
            book = through = None
        for number in range(chapter, (through or chapter) + 1):
            yield Place(text[start:end], book, number, first, last)


def parse_list(text: str) -> list[Place]:
    unique = {}
    for place in places(text):
        key = (place.book, place.chapter, place.first, place.last) if place.book else normalize(place.source)
        unique.setdefault(key, place)
        if len(unique) == 40:
            break
    return list(unique.values())
