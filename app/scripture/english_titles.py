"""Spoken titles of English Bible books: "the first epistle of John" is not the Gospel of John."""
import re

from .english import ENGLISH, ORDER
from .soundalike import distance

CODES = {name.lower(): code for name, code in zip(ENGLISH, ORDER, strict=True)}
NAMES = {name: code for name, code in CODES.items() if name.isalpha()}
NAMES |= {"psalm": "PSA", "proverb": "PRO", "revelations": "REV", "apocalypse": "REV", "canticles": "SOL"}

LONG_NAMES = sorted({name.split()[-1] for name in CODES if len(name.split()[-1]) >= 7} - {"numbers", "solomon"})
LOOKALIKES = {*LONG_NAMES, *NAMES, "numbers", "solomon", "revolution", "philippines"}
# Letters that read the same: "habacook" and "malaki" are Habakkuk and Malachi.
ALIKE = (("ch", "k"), ("ck", "k"), ("c", "k"), ("ph", "f"), ("oo", "u"), ("y", "i"))

WRITTEN = {"first": 1, "1st": 1, "second": 2, "2nd": 2, "third": 3, "3rd": 3, "thir": 3}
COUNTED = {"one": 1, "1": 1, "two": 2, "2": 2, "three": 3, "3": 3}
BASE = "(?P<base>" + "|".join(sorted({name[2:] for name in CODES if name[0].isdigit()})) + ")"
ORDINAL = "(?P<number>" + "|".join([*WRITTEN, *COUNTED]) + ")"
FIRST = "(?:" + "|".join(WRITTEN) + ")"
LETTER = "(?:epistle|letter)s?"
LINK = "(?: (?:of|to|from|by|the|saint|st|apostle|paul|general))"
SEER = "(?:john(?: the (?:divine|apostle|revelator))?|jesus christ)"


def title(pattern):
    return re.compile(pattern + r"\b")


NUMBERED = [
    title(f"{ORDINAL}(?: (?:{LETTER}|book){LINK}*)? {BASE}"),
    title(f"(?:{LETTER}|book){LINK}+ {ORDINAL} {BASE}"),
    title(f"(?P<base>john|peter) (?P<number>{'|'.join(WRITTEN)}) {LETTER}"),
]
LONG = [
    (title(f"(?:revelations?|apocalypse){LINK}+ {SEER}"), "REV"),
    (title("lamentations of(?: the prophet)? jeremiah"), "LAM"),
    (title("acts of(?: the)?(?: holy)? apostles"), "ACT"),
    (title("songs? of (?:songs|solomon)|solomon song"), "SOL"),
    (title("proverbs of(?: king)? solomon"), "PRO"),
]
# John wrote three letters. Without a number the first one is only a guess.
SOME_LETTER = title(f"(?:{LETTER}{LINK}+ john|john {LETTER})")
SEVERAL = re.compile(r"(?<!number )(?<!point )\b(?:first|second|1st|2nd|one|two|1|2)(?: and| or| ,)? $")
MOMENT = re.compile(r"\b(?:a|one|just|this|any|every|each|last|next) $")
WAIT = re.compile(r"\b(?:a|one|just|this) second $")
UNREAD = re.compile(rf"\b(?:{FIRST}|{LETTER})(?: (?:of|to|from|by|the|his|saint|st|apostle|general|in|is|uh|um|er|ah|,))* $")
HANGING = re.compile(rf"\b(?:{FIRST}(?: (?:{LETTER}|book))?|{LETTER}|lamentations|revelations?){LINK}*$")


def near_name(word):
    """"Obediah" and "gallations" are names with a letter or two heard wrong."""
    limit = 2 if len(word) >= 9 else 1
    found = [name for name in LONG_NAMES if abs(len(name) - len(word)) <= limit and distance(word, name, limit) <= limit]
    return found[0] if len(word) >= 7 and word not in LOOKALIKES and len(found) == 1 else None


def reading(word):
    for letters, sound in ALIKE:
        word = word.replace(letters, sound)
    return re.sub(r"(.)\1+", r"\1", word)


READINGS = {reading(name): name for name in CODES if name.isalpha() and len(name) >= 5}


def name_before_chapter(word):
    """Right before "chapter ten" a short name is clear too: "hosia" is Hosea. The second value is false for a guess."""
    key = reading(word)
    if len(word) < 4 or word in LOOKALIKES:
        return None
    if key in READINGS:
        return READINGS[key], True
    found = [name for read, name in READINGS.items() if abs(len(read) - len(key)) <= 1 and distance(key, read, 1) <= 1]
    return (found[0], False) if len(found) == 1 else None


def unread_letter(words, start):
    """An "epistle" or "first" right before John was not understood, so this may not be the Gospel."""
    before = " ".join(words[max(0, start - 6):start]) + " "
    return bool(UNREAD.search(WAIT.sub("", before)))


def match_title(words, start, after_part):
    """Code of the book, the next position and whether the title leaves no doubt."""
    line = " ".join(words[start:start + 12])
    before = " ".join(words[max(0, start - 6):start]) + " "
    for pattern in NUMBERED:
        match = pattern.match(line)
        if not match:
            continue
        number = match["number"]
        # "Verse one. John three sixteen" and "wait a second. John three sixteen" name the Gospel.
        if number in COUNTED and after_part or number == "second" and MOMENT.search(before):
            continue
        code = CODES.get(f"{(WRITTEN | COUNTED)[number]} {match['base']}")
        if code:
            return code, start + len(match[0].split()), not SEVERAL.search(before)
    for pattern, code in LONG:
        if match := pattern.match(line):
            return code, start + len(match[0].split()), True
    if match := SOME_LETTER.match(line):
        return "1JO", start + len(match[0].split()), False
    code = NAMES.get(words[start])
    if not code or words[start] == "james" and before.endswith("king "):
        return None
    # "Matthew's gospel", "James's letter".
    end = start + 1 + (words[start + 1:start + 2] in (["gospel"], ["letter"], ["epistle"]))
    return code, end, code != "JOH" or not unread_letter(words, start)


def hanging_title(words):
    """The speaker stopped inside a title: "the first epistle of"."""
    return bool(HANGING.search(" ".join(words)))
