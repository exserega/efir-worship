"""Названия книг на слух: «голатам», «паралепоменон» и «есферь» звучат как настоящие."""

from collections import defaultdict
from functools import lru_cache
import re

from .books import ALIASES, ALIAS_WIDTH, KINGDOM_ALIASES, ORDINAL, QUALIFIERS, match_book


# Безударные гласные, звонкие согласные на конце и мягкий знак распознаватель угадывает.
SOUNDS = str.maketrans({
    "о": "а", "е": "и", "э": "и", "я": "и", "ы": "и", "й": "и", "ю": "у",
    "б": "п", "в": "ф", "г": "к", "д": "т", "ж": "ш", "з": "с", "ь": None, "ъ": None,
})
DOUBLE = re.compile(r"(.)\1+")
COMMON = {word for group in (*ORDINAL, *QUALIFIERS) for word in group.split()}
# На слух «деян» не отличить от «день».
WRITTEN_ONLY = {"втор", "неем", "прит", "еккл", "песн", "софон", "иоан", "деян", "откр"}
CLEAR = 6  # Столько звуков имени не спутать с обычным словом.
LONG = 11  # Имя такой длины узнаётся и с ошибкой: «паралипомина».


def sound(word: str) -> str:
    return DOUBLE.sub(r"\1", word.translate(SOUNDS))


def build_names():
    names = defaultdict(set)
    for alias in ALIASES:
        for word in alias:
            if len(word) >= 4 and word not in COMMON | WRITTEN_ONLY and not word.startswith("евангели"):
                names[sound(word)].add(word)
    return {key: tuple(sorted(found)) for key, found in names.items()}


NAMES = build_names()
SPELLED = {word for alias in (*ALIASES, *KINGDOM_ALIASES) for word in alias}


def distance(left: str, right: str, limit: int) -> int:
    row = list(range(len(right) + 1))
    for i, a in enumerate(left, 1):
        previous, row[0] = row[0], i
        for j, b in enumerate(right, 1):
            previous, row[j] = row[j], min(row[j] + 1, row[j - 1] + 1, previous + (a != b))
        if min(row) > limit:
            return limit + 1
    return row[-1]


@lru_cache(maxsize=4096)
def near(heard: str) -> tuple[str, ...]:
    """Имена с одной лишней, пропущенной или другой буквой, у длинных — с двумя."""
    limit = 2 if len(heard) >= 9 else 1 if len(heard) >= 5 else 0
    for allowed in range(1, limit + 1):
        found = [key for key in NAMES if abs(len(key) - len(heard)) <= allowed and distance(heard, key, allowed) <= allowed]
        if found:
            return tuple(word for key in found for word in NAMES[key])
    return ()


def heard_book(tokens: list[str], start: int, explicit: bool, ordinary):
    """Книги, длина названия, признак ясного имени и признак точного звучания. Без слов «глава» и «стих»
    короткое похожее имя не годится: им оказывается обычное слово."""
    for position in range(start, min(start + ALIAS_WIDTH, len(tokens))):
        word = tokens[position]
        if word in SPELLED:
            continue
        if word in ordinary or len(word) < 4 or not word.isalpha():
            break
        key = sound(word)
        same = key in NAMES
        if not same and not explicit and len(key) < LONG:
            break
        matches = {}
        for name in NAMES[key] if same else near(key):
            books, size = match_book([*tokens[start:position], name, *tokens[position + 1:start + ALIAS_WIDTH]], 0)
            if books and size > position - start:
                matches[books] = max(size, matches.get(books, 0))
        if len(matches) == 1:
            (books, size), = matches.items()
            return books, size, len(key) >= (CLEAR if same else LONG) or same and size > 1, same
        break
    return None
