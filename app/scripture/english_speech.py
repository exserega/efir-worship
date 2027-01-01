"""Recognize spoken English references without mapping English numbering to Russian."""
import re
from time import monotonic

from .commands import VerseRequest
from .english import ENGLISH, ORDER
from .grammar import Address
from .resolve import CONTEXT_TTL, Decision

SMALL = {s: n for n, s in enumerate(
    "one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen "
    "sixteen seventeen eighteen nineteen".split(), 1)}
TENS = {s: n * 10 for n, s in enumerate("twenty thirty forty fifty sixty seventy eighty ninety".split(), 2)}
BOOKS = {}
for name, code in zip(ENGLISH, ORDER, strict=True):
    if name[0].isdigit():
        n = int(name[0])
        for prefix in (name[0], ("first", "second", "third")[n-1], ("one", "two", "three")[n-1]):
            BOOKS[prefix, name[2:].lower()] = code
    else:
        BOOKS[tuple(name.lower().split())] = code
BOOKS.update({("psalm",): "PSA", ("song", "of", "songs"): "SOL", ("revelations",): "REV"})
VERSE = {"verse", "verses"}
CONTINUATION = VERSE | {"chapter", "and", "a"} | SMALL.keys() | TENS.keys()
RANGE = {"through", "to", "until", "-", "–", "—"}
STEP = re.compile(r"(?:please )?(?:show |read |go to )?(?:the )?(next|previous) verse(?: please)?")
CANCEL = re.compile(r"\b(?:cancel|never mind|do not show|don't show)\b")


def verse_request(text):
    match = STEP.fullmatch(text.lower().strip(" .!?"))
    return VerseRequest(match[1]) if match else None


def number(words, i):
    word = words[i]
    if word.isdecimal():
        return (int(word) if len(word) <= 3 else 0), i + 1
    hundreds = 0
    if word in ("a", "one") and words[i+1] == "hundred":
        hundreds, i = 100, i + 2
        if words[i] == "and":
            i += 1
    if words[i] in TENS:
        n = TENS[words[i]]
        i += 1
        if 1 <= SMALL.get(words[i], 0) <= 9:
            return hundreds + n + SMALL[words[i]], i + 1
        return hundreds + n, i
    if words[i] in SMALL:
        return hundreds + SMALL[words[i]], i + 1
    return hundreds, i


def passage(words, code, chapter, i):
    first, i = number(words, i)
    last = first
    if words[i] in RANGE:
        i += 1
        if words[i] in VERSE:
            i += 1
        last, i = number(words, i)
    if words[i] == "and" and not any(tuple(words[i+1:i+1+n]) in BOOKS for n in (1, 2, 3)):
        # Contiguous pairs like "verses sixteen and seventeen" form a single passage.
        following, end = number(words, i + 1)
        if following:
            if first != last or following != first + 1:
                return None
            last, i = following, end
    if not (1 <= chapter <= 150 and 1 <= first <= last <= 176 and last - first < 60):
        return None
    if words[i] == ":" or number(words, i)[0]:
        return None
    return Address(code, chapter, ((first, last),), language="en")


def parse(text, active=None):
    tokens = re.findall(r"[a-z]+|\d+|[:–—-]", re.sub(r"(?<=[a-z])-(?=[a-z])", " ", text.lower()))
    # Homophones are only candidates inside a verse address. Never auto-project a repair.
    repaired = False
    if tokens and tokens[0] in {"some", "sum", "salm"} and VERSE.intersection(tokens):
        tokens[0] = "psalm"
        repaired = True
    if "ate" in tokens:
        tokens = ["eight" if word == "ate" else word for word in tokens]
        repaired = True
    # A sentinel keeps optional labels and number lookahead at the end of speech simple.
    words = tokens + [""]
    matches = []
    pending = False
    book_count = 0
    skip = 0
    for start in range(len(tokens)):
        if start < skip:
            continue
        for size in (3, 2, 1):
            code = BOOKS.get(tuple(words[start:start+size]))
            if code:
                break
        if not code:
            continue
        book_count += 1
        skip = i = start + size
        if start and words[start-1] in {"four", "fourth", "4", "third", "second", "first", "3", "2", "1"}:
            continue
        if i == len(tokens):
            pending = True
            continue
        if words[i] == "chapter":
            i += 1
        if words[i] in VERSE and code in {"OBA", "PHM", "2JO", "3JO", "JUD"}:
            chapter = 1
        else:
            chapter, i = number(words, i)
        if not chapter:
            pending |= i == len(tokens)
            continue
        if words[i] == "and" and words[i+1] in VERSE:
            i += 1
        if words[i] in VERSE or words[i] == ":":
            i += 1
        if i == len(tokens):
            pending = True
            continue
        if address := passage(words, code, chapter, i):
            matches.append(address)
    if matches:
        uncertain = repaired or book_count != len(matches) or re.search(
            r"\b(?:sorry|correction|instead|not|don't|except|rather)\b", text.lower())
        evidence = "single" if uncertain else "exact"
        return Decision(tuple(dict.fromkeys(matches)), "mention", "suggest", evidence)
    if active and not book_count and words[0] in VERSE:
        if address := passage(words, active.book_id, active.chapter, 1):
            return Decision((address,), "relative", "suggest", "context")
    if not pending and VERSE.intersection(tokens) and any(number(words, i)[0] for i in range(len(tokens))):
        return Decision(intent="incomplete", expected_action="dismiss")
    return Decision(intent="pending" if pending else "mention")


class EnglishContext:
    def __init__(self):
        self.fragment = ""
        self.time = 0

    def accept(self, heads, active=None):
        text = (heads.get("raw") or heads.get("e2e") or "").lower().strip()
        previous, self.fragment = self.fragment, ""
        if CANCEL.search(text):
            return Decision(intent="cancel", expected_action="dismiss")
        now = monotonic()
        if previous and now - self.time <= CONTEXT_TTL and text:
            first = text.split()[0].strip(".,")
            if first in CONTINUATION or first.isdecimal():
                joined = previous + " " + text
                result = parse(joined)
                if result.addresses:
                    return Decision(result.addresses, result.intent, "suggest", "context")
                if result.intent == "pending":
                    text = joined
        result = parse(text, active)
        if result.intent == "pending":
            self.fragment, self.time = text[-180:], now
        return result
