"""Recognize spoken English references without mapping English numbering to Russian."""
from dataclasses import replace
import re
from time import monotonic

from .commands import VerseRequest
from .english_numbers import PSALMS, joined, number, with_hundreds
from .english_titles import hanging_title, match_title, name_before_chapter, near_name
from .grammar import ONE_CHAPTER, Token, addresses, counting, split_books
from .resolve import CONTEXT_TTL, Decision

LABELS = {"chapter": "chapter", "chapters": "chapter",
          "verse": "verse", "verses": "verse", "versus": "verse", "vs": "verse", "v": "verse"}
SEPARATORS = {":": "colon", ",": "comma", "and": "and"}
RANGE = {"through", "thru", "to", "until", "till", "-", "–", "—"}
CORRECTION = {"no", "sorry", "actually", "wait", "rather", "correction", "pardon", "or"}
CORRECTION_PAIRS = {("i", "mean"), ("make", "that"), ("excuse", "me"), ("scratch", "that")}
NEGATION = {"not", "dont", "never", "except", "instead"}
# Words that may stand between the parts of a reference, the second group only before a label or a book.
LIGHT = {"the", "of", "at", "from", "in", "on", "to", "it", "is", "that", "uh", "um", "er", "ah"}
HEAVY = set(("starting starts beginning begins reading reads read we will let lets us please turn with our my his text "
             "gospel according book epistle letter prophet apostle saint st says writes wrote said then now also "
             "look looking go going open find").split())
ROMAN = {"ii": "two", "iii": "three", "iv": "four"}
HEARD_AS = {"for": 4, "fore": 4, "to": 2, "too": 2, "won": 1, "tree": 3}
COUNTED = set(("people persons men women children kids guys years year months month weeks week days day hours hour "
               "minutes minute seconds times time things thing percent dollars thousand million more").split())
# These titles are also names or ordinary words, so "Mark nine thirty" may be a meeting.
NAMES = set("MAT MAR LUK JOH JAM JUD RUT EST JOB DAN JOE AMO JON MIC TIT PHM JOS NUM JDG ACT ISA JER EZE EZR NEH HOS".split())
ORDINARY = {"NUM", "JOB", "ACT", "JDG", "MAR"}
CLOCK = set(("am pm oclock today tonight tomorrow morning afternoon evening sharp "
             "monday tuesday wednesday thursday friday saturday sunday").split())
QUOTING = set("says say said reads read tells tell teaches reminds declares states it he she they we you i for but "
              "because if when where jesus god lord paul so therefore even".split())
STEP = re.compile(r"(?:please )?(?:show |read |go to )?(?:the )?(next|previous) verse(?: please)?")
CANCEL = re.compile(r"\b(?:cancel|never mind|do not show|don't show)\b")
PARTS = {"num", "chapter", "verse", "book"}


def verse_request(text):
    match = STEP.fullmatch(text.lower().strip(" .!?"))
    return VerseRequest(match[1]) if match else None


def spoken_words(text):
    text = re.sub(r"\b([ap])\.? ?m\b\.?", r"\1m", text.lower())
    text = re.sub(r"['’]s\b|['’](?=[a-z])", "", text)
    found = re.findall(r"[a-z]+|\d+(?:st|nd|rd|th)?|[:,–—-]", re.sub(r"(?<=[a-z])-(?=[a-z])", " ", text))
    return [ROMAN.get(word, word) for word in found]


def counted_next(words, position):
    return position < len(words) and bool(number(words, position))


def psalms(tokens):
    return next((token.value == PSALMS for token in reversed(tokens) if token.kind == "book"), False)


def heard_tokens(words):
    """What each word can be. Words outside a reference keep the phrase that starts with them."""
    repaired = {i for i, word in enumerate(words) if word == "ate"}
    words = [{"ate": "eight", "salm": "psalm"}.get(word, word) for word in words]
    for index, word in enumerate(words):
        name, sure = near_name(word), False
        if not name and words[index + 1:index + 2] == ["chapter"] and counted_next(words, index + 2):
            name, sure = name_before_chapter(word) or (None, False)
        if name:
            words[index] = name
        if name and not sure:
            repaired.add(index)
    if words[:1] in (["some"], ["sum"]) and ({"verse", "verses"} & set(words) or words[1:] and number(words, 1)):
        words[0] = "psalm"
        repaired.add(0)
    tokens, position = [], 0
    while position < len(words):
        word, pair = words[position], tuple(words[position:position + 2])
        last = tokens[-1].kind if tokens else ""
        rest = " ".join(words[position:position + 4])
        end = position + 1
        if title := match_title(words, position, last in {"num", "book", "chapter", "verse", "colon"}):
            code, end, sure = title
            token = Token("book", frozenset({code}), unsure=not sure or position in repaired)
        elif pair == ("no", "one"):
            token, end = Token("break", rest), position + 2
        elif word in HEARD_AS and (last in {"chapter", "verse"} or last == "book" and counted_next(words, end)
                                   and (word == "won" or not tokens[-1].value <= NAMES)):
            token = Token("num", HEARD_AS[word], unsure=True)
        elif last in {"book", "chapter"} and not psalms(tokens) and (verse := joined(words, position)):
            token, end = Token("num", number([word], 0)[0]), verse
        elif found := number(words, position):
            value, ordinal, end = found
            after = words[end] if end < len(words) else ""
            one_of = after == "of" and value == 1 and last not in {"chapter", "verse"}
            token = Token("ordinal" if ordinal else "num", value, unsure=not repaired.isdisjoint(range(position, end)))
            if not value or after in COUNTED or one_of:
                token = Token("break", rest)
        elif word in LABELS or word in SEPARATORS:
            token = Token({**LABELS, **SEPARATORS}[word])
        elif pair in CORRECTION_PAIRS:
            token, end = Token("correct", rest), position + 2
        elif word in {"oh", "o", "zero"} and last == "num":
            token = Token("oh", rest)
        elif word in RANGE and last in {"num", "ordinal"}:
            token = Token("range", rest)
        else:
            kinds = (("correct", CORRECTION), ("not", NEGATION), ("light", LIGHT), ("heavy", HEAVY))
            token = Token(next((kind for kind, group in kinds if word in group), "break"), rest)
        tokens.append(token)
        position = end
    return tokens


def lex(text):
    """Parts of references in the utterance and whether a negation stands right before one of them."""
    tokens = heard_tokens(spoken_words(text))
    result, negated = [], False
    for index in range(len(tokens) - 1, -1, -1):
        token, kind = tokens[index], tokens[index].kind
        following = result[-1].kind if result else "end"
        part = following in PARTS
        if kind == "ordinal":
            # "The third chapter", "the twenty third psalm", but not "first of all".
            ahead = next((t for t in reversed(result) if t.kind not in {"num", "and", "range"}), None)
            named = any(t and (t.kind in {"chapter", "verse"} or t.value == frozenset({"PSA"}))
                        for t in (ahead, tokens[index - 1] if index else None))
            token = replace(token, kind="num") if named else Token("break", "first")
        elif kind == "light" and part and token.value.startswith("at ") and tokens[index - 1].kind == "book":
            # "Mark at nine thirty" is a meeting.
            result[-1] = replace(result[-1], unsure=True)
            continue
        elif (kind == "light" and part or kind == "heavy" and following in {"chapter", "verse", "book"}
              or kind == "range" and following == "book" or kind == "correct" and following == "correct"):
            continue
        elif kind == "not" and part:
            negated = True
            continue
        elif (kind in {"light", "heavy", "not"} or kind == "range" and not part or kind == "oh" and following != "num"
              or kind == "correct" and not part and following != "end"):
            token = Token("break", token.value)
        result.append(token)
    return result[::-1], negated


def runs(tokens):
    """Uninterrupted parts of references, each with the words that follow it."""
    run = []
    for token in [*tokens, Token("break", "")]:
        if token.kind != "break":
            if run or token.kind not in {"and", "comma", "colon", "range"}:
                run.append(token)
        elif run:
            yield run, token.value.split()
            run = []


def address(clause):
    clause = with_hundreds(clause)
    found = addresses(clause)
    if len(found) != 1:
        return None
    spans = []
    for first, last in found[0].spans:
        if spans and first == spans[-1][1] + 1:
            first = spans.pop()[0]
        spans.append((first, last))
    valid = found[0].chapter <= 150 and all(first <= last <= 176 and last - first < 60 for first, last in spans)
    return replace(found[0], spans=tuple(spans), language="en") if valid else None


def doubtful(clause, found, following):
    """Without a label "Mark nine thirty" may be a time and "numbers one two" a count."""
    if any(token.kind in {"chapter", "verse", "colon"} for token in clause):
        return False
    first = found.spans[0][0]
    if [token.kind for token in clause] == ["book", "num", "and", "num"] and found.book_id not in ONE_CHAPTER:
        return True  # "Psalm ninety one and two" may be two verses after a chapter that was not heard.
    if found.book_id in ORDINARY and first == found.chapter + 1 or counting(clause, found):
        return True
    if found.book_id in ONE_CHAPTER and sum(token.kind == "num" for token in clause) == 1:
        return bool(following) and following[0] not in QUOTING
    if not following or found.chapter > 12 or not 10 <= first < 60 or first % 5:
        return False
    return bool(CLOCK & set(following)) or (
        found.book_id in NAMES and first in {15, 30, 45} and following[0] not in QUOTING)


def corrected(run, previous):
    """Keep what the speaker said last: "John three sixteen, I mean seventeen"."""
    index = max(i for i, token in enumerate(run) if token.kind == "correct")
    before, after = run[:index], run[index + 1:]
    kinds = [token.kind for token in after]
    if "book" in kinds or not before and not {"chapter", "verse"} & set(kinds):
        return after
    book = next((token for token in reversed(before) if token.kind == "book"), None)
    chapter = next((token for token in before if token.kind == "num"), None)
    if not book and previous:
        book, chapter = Token("book", frozenset({previous.book_id})), Token("num", previous.chapter)
    if not book:
        return after
    whole = "chapter" in kinds or kinds[:2] == ["num", "num"] or kinds[1:2] == ["colon"]
    return [book, *after] if whole or not chapter else [book, Token("chapter"), chapter, *after]


def parse(text, active=None):
    tokens, doubt = lex(text)
    named = any(token.kind == "book" for token in tokens)
    if active and not named and tokens and tokens[0].kind == "verse":
        place = [Token("book", frozenset({active.book_id})), Token("chapter"), Token("num", active.chapter)]
        if found := address([*place, *next(runs(tokens))[0]]):
            return Decision((found,), "relative", "suggest", "context")
    matches, pending, loose = [], False, False
    for run, following in runs(tokens):
        if run[-1].kind == "correct":
            run = run[:-1]
            doubt |= bool(run)
        if any(token.kind == "correct" for token in run):
            replaced = corrected(run, matches[-1] if matches else None)
            if any(token.kind == "book" for token in replaced):
                matches.clear()
                doubt = True
            run = replaced
        clauses = list(split_books(run)) if run else []
        for clause in clauses:
            if found := address(clause):
                matches.append(found)
                doubt |= any(token.unsure for token in clause) or doubtful(clause, found, following)
            elif any(token.kind == "book" for token in clause):
                pending = clause is clauses[-1] and all(word in LIGHT | HEAVY for word in following)
                doubt |= any(token.kind == "num" for token in clause)
            else:
                loose |= {"verse", "num"} <= {token.kind for token in clause}
    if matches:
        return Decision(tuple(dict.fromkeys(matches)), "mention", "suggest", "single" if doubt else "exact")
    if loose and not pending:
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
        result = parse(text, active)
        if previous and now - self.time <= CONTEXT_TTL and text:
            # "The first epistle of", a breath, "John chapter four verse eight".
            hanging = hanging_title(spoken_words(previous))
            start = next((token.kind for token in lex(text)[0]), "")
            if hanging or start in {"num", "chapter", "verse", "colon", "and", "range"}:
                joined = parse(previous + " " + text)
                if joined.addresses:
                    found = (*joined.addresses, *(result.addresses if hanging else ()))
                    return Decision(tuple(dict.fromkeys(found)), joined.intent, "suggest", "context")
                if joined.intent == "pending":
                    text, result = previous + " " + text, joined
        if result.intent == "pending" or not result.addresses and hanging_title(spoken_words(text)):
            self.fragment, self.time = text[-180:], now
        return result
