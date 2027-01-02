"""Words around an English reference that make it uncertain. An uncertain verse is offered, not shown.

"Mark nine thirty" may be a time, "numbers one two" a count, and "in Revelation John says" is not about the Gospel.
"""
import re

from .counted import COUNTED, counting, english_thing, maybe_chapters
from .grammar import ONE_CHAPTER

# These titles are also names or ordinary words, so "Mark nine thirty" may be a meeting.
NAMES = set("MAT MAR LUK JOH JAM JUD RUT EST JOB DAN JOE AMO JON MIC TIT PHM JOS NUM JDG ACT ISA JER EZE EZR NEH HOS".split())
ORDINARY = {"NUM", "JOB", "ACT", "JDG", "MAR"}
WEEKDAY = "(?:mon|tues|wednes|thurs|fri|satur|sun)day"
# The words right after the numbers. "John six thirty five, I am the bread" and "this morning" name no hour.
CLOCK = re.compile(rf"^am\b|\b(?:pm|oclock|today|tonight|tomorrow|afternoon|evening|sharp|{WEEKDAY})\b|(?<!this )\bmorning\b")
# "On Wednesday Bible study with John, seven thirty", but not "this Sunday our text is John eleven twenty five".
DAY = re.compile(rf"\b(?:{WEEKDAY}|tomorrow|tonight)\b")
APPOINTMENT = re.compile(r"\b(?:meet|meets|meeting|calls?|study|practice|rehearsal|appointment|breakfast|lunch|dinner|coffee|"
                         r"visits?|pick)\b")
# "In Revelation John says in chapter one", but not "the gospel of John says" or "Luke says in Luke chapter five".
AUTHOR = "(?:john|luke|jeremiah|ezra)"
AUTHOR_SAYS = re.compile(rf"(?<!gospel of )(?<!according to )\b{AUTHOR} (?:\w+ )?(?:says|said|writes|wrote|tells|told) "
                         rf"(?:(?!{AUTHOR}\b)\w+ ){{0,3}}(?:chapter|verse)\b")
QUOTING = set("says say said reads read tells tell teaches reminds declares states this it he she they we you i for but "
              "because if when where jesus god lord paul so therefore even".split())


def doubtful(clause, found, following, spoken):
    """Without a label "Mark nine thirty" may be a time and "numbers one two" a count."""
    if maybe_chapters(clause) and found.book_id not in ONE_CHAPTER:
        return True  # "Psalm ninety one and two" may also be two verses after a chapter that was not heard.
    if any(token.kind in {"chapter", "verse", "colon"} for token in clause):
        return False
    first = found.spans[0][0]
    if found.book_id in ORDINARY and first == found.chapter + 1 or counting(clause, found):
        return True
    if found.book_id in ONE_CHAPTER and sum(token.kind == "num" for token in clause) == 1:
        return bool(following) and following[0] not in QUOTING
    if found.chapter > 12 or not 10 <= first < 60 or first % 5:
        return False
    return bool(CLOCK.search(" ".join(following))) or found.book_id in NAMES and (
        bool(DAY.search(spoken) and APPOINTMENT.search(spoken))
        or bool(following) and first in {15, 30, 45} and following[0] not in QUOTING)


def counted_thing(clause, following):
    """"Chapter twenty ten commandments": the word that the number may count."""
    kinds, word, last = {token.kind for token in clause}, "".join(following[:1]), clause[-1]
    if kinds & {"verse", "colon"}:
        # "Verse forty. Two men will be in the field" sounds like verse forty two.
        two = last.kind == "num" and last.value > 20 and last.value % 10
        return word if two and word in COUNTED else ""
    return word if last.kind == "num" and english_thing(word, last.value, "chapter" in kinds) else ""


def left_out(clause, part, following):
    """A number after the verse was left out: "Matthew twenty five one. Ten virgins", "Ephesians four five. One Lord".

    With the word "verse", or if the number clearly counts something, the reference itself is certain.
    """
    return part[-1] is not clause[-1] and (
        all(token.kind != "verse" for token in part) and not english_thing("".join(following[:1]), clause[-1].value))
