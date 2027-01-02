"""Что набрано в поиске: «Ин 3:16,18», «John chapter 3 verse 16», «22 псалом» или обычные слова."""
import re

from scripture import english_speech, grammar
from scripture.english_numbers import with_hundreds
from scripture.grammar import DISPLAY, ENGLISH_NAMES
from scripture.listing import DASH, Place, book_at, places, spelled
from scripture.resolve import SpeechContext


JOINED = re.compile(r"\b(?:и|and)\b", re.I)
SPACED = re.compile(rf"(.*[^\W\d_]\.?\s*\d{{1,3}})\s+(\d{{1,3}}(?:{DASH}\d{{1,3}})?)\s*")
ACROSS = re.compile(rf"(\d{{1,3}})\s*[:.]\s*(\d{{1,3}}){DASH}(\d{{1,3}})\s*[:.]\s*(\d{{1,3}})\s*")


def across_chapters(text):
    """«Исаия 52:13–53:12» начинается в одной главе и заканчивается в другой."""
    words = spelled(text)
    name = words and book_at([word.text for word in words], 0)
    if not name or not name[0] or name[1] >= len(words):
        return None
    match = ACROSS.fullmatch(text, words[name[1]].start)
    if not match:
        return None
    chapter, first, through, last = map(int, match.groups())
    if not 0 < chapter < through < chapter + 10 or not first or not last:
        return [Place(text, None, chapter, first, last)]
    return [Place(text, name[0], number, first if number == chapter else 1, last if number == through else None)
            for number in range(chapter, through + 1)]


def spoken(text):
    """Ссылка, записанная словами."""
    latin = re.search(r"[a-z]", text, re.I)
    context = english_speech.EnglishContext() if latin else SpeechContext()
    if found := context.accept({"raw": text}).addresses:
        return [Place(text, address.book_name, address.chapter, first, last)
                for address in found for first, last in address.spans]
    tokens = with_hundreds(english_speech.lex(text)[0]) if latin else grammar.lex(text)
    parts = {token.kind: token.value for token in tokens if token.kind != "comma"}
    if len(parts) == len(tokens) and {"book", "num"} <= {*parts} <= {"book", "num", "chapter"} and len(parts["book"]) == 1:
        names = ENGLISH_NAMES if latin else DISPLAY
        return [Place(text, names[next(iter(parts["book"]))], parts["num"], None, None)]
    return None


def with_colon(text):
    """«Rom 8 28»: после сокращения главу и стих разделяет пробел."""
    spaced = SPACED.fullmatch(text)
    found = list(places(f"{spaced[1]}:{spaced[2]}", typed=True)) if spaced else []
    return found if len(found) == 1 and found[0].book else None


def typed_places(text):
    """Места из запроса. None, если это не ссылка и надо искать по словам."""
    if not re.search(r"\d", text):
        return spoken(text)
    if found := across_chapters(text):
        return found
    found = list(places(text, typed=True))
    rest = text
    for place in found:
        rest = rest.replace(place.source, " ", 1)
    if found and not re.search(r"[^\W_]", JOINED.sub(" ", rest)):
        return found
    return spoken(text) or with_colon(text)
