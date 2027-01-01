"""Письменные ссылки из сообщения, без правил распознавания речи."""
from dataclasses import dataclass
import re

from scripture.books import ALIASES, ALIAS_WIDTH, DISPLAY, normalize
from scripture.english import ENGLISH, ENGLISH_ALIASES


@dataclass(frozen=True)
class Place:
    source: str
    book: str | None
    chapter: int
    first: int | None
    last: int | None


TOKEN = re.compile(r"[1-4]-[еЕ]|[^\W\d_]+|\d+|[^\s]|[\r\n]")
NUMBER = r"\d{1,4}(?!\d)"
SPACE = r"[^\S\r\n]*"
SPAN = rf"(?P<first>{NUMBER})(?:{SPACE}[-–—]{SPACE}(?P<last>{NUMBER})(?P<cross>{SPACE}[:.]{SPACE}{NUMBER})?)?"
VERSE = re.compile(SPAN)
CHAPTER = re.compile(rf"(?P<chapter>{NUMBER})(?:(?P<sep>{SPACE}[:.,]{SPACE}){SPAN})?")
MARKER = re.compile(r"\d+[.)][ \t]+(?=[^\W\d_]|[1-4])")
SEPARATOR = re.compile(r"\s*(?:[;,\n]|и|and)\s*", re.I)
BOOK_WIDTH = max(ALIAS_WIDTH, max(map(len, ENGLISH_ALIASES)))


def book_at(tokens, start):
    parts = []
    result = None
    for i in range(start, min(start + BOOK_WIDTH, len(tokens))):
        word = normalize(tokens[i].group()).removesuffix("-е")
        if not word.isalnum():
            break
        parts.append(word)
        codes = ALIASES.get(tuple(parts))
        if english := ENGLISH_ALIASES.get(tuple(parts)):
            result = (english, i + 1)
        elif codes:
            result = (DISPLAY[next(iter(codes))] if len(codes) == 1 else None, i + 1)
    return result


def places(text):
    tokens = list(TOKEN.finditer(text))
    book = None
    chapter = end = 0
    for index, token in enumerate(tokens):
        start = token.start()
        if start < end:
            continue
        if marker := MARKER.match(text, start):
            end = marker.end()
            book = None
            continue

        name = book_at(tokens, index)
        # Never silently read an invalid numbered book (4 John) as the Gospel.
        if not name and token.group().isdecimal() and index + 1 < len(tokens):
            following = book_at(tokens, index + 1)
            if following and following[0] in ENGLISH:
                name = (None, following[1])
        word = normalize(token.group())
        continuation = False
        if name or (word.isalpha() and word not in {"и", "and", "в", "к", "с", "до", "на", "после"}):
            candidate, pos = name or (None, index + 1)
            if pos < len(tokens) and tokens[pos].group() == ".":
                pos += 1
            if pos >= len(tokens):
                continue
            match = CHAPTER.match(text, tokens[pos].start())
            if not match or (not name and (match["sep"] or "").strip() != ":"):
                continue
            # После целой главы запятая может отделять книгу с номером.
            if (match["sep"] or "").strip() == "," and book_at(tokens, pos + 2):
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
        if not continuation:
            chapter = int(match["chapter"])
        first = int(match["first"]) if match["first"] else None
        last = int(match["last"]) if match["last"] else first
        if match["cross"] or not chapter or first == 0 or (first and last < first):
            book = None
        yield Place(text[start:end], book, chapter, first, last)


def parse_list(text: str) -> list[Place]:
    unique = {}
    for place in places(text):
        key = (place.book, place.chapter, place.first, place.last) if place.book else normalize(place.source)
        unique.setdefault(key, place)
        if len(unique) == 40:
            break
    return list(unique.values())
