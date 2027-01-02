from dataclasses import dataclass
import re
from time import monotonic

from .books import ALIASES, words
from .commands import verse_request
from .grammar import Address, CHAPTER, Token, VERSE, addresses, blocks, lex, split_books


INTENTS = {
    "show": {"покажи", "покажите", "выведи", "выведите", "отобрази", "отобразите"},
    "read": {"прочитаем", "прочитай", "прочитайте", "читаем", "откроем", "откройте",
             "найдите", "начнем", "посмотрим", "обратимся"},
}
CANCEL = re.compile(
    r"(?:^|\b)(?:отмена|отмени|отмените|не надо (?:показывать|выводить)|"
    r"не (?:показывайте|показывай|выводите|выводи|открывайте))(?:\b|$)"
)
# Переход по главам разбирается отдельно от шага по стихам.
CHAPTER_STEP = re.compile(r"\b(следующ\w+|предыдущ\w+) глав\w+\b(?:[, ]+(?:с )?(?:перв\w+ стих\w*|стих один))?$")
REPEAT = re.compile(r"\b(?:повтори|повторите|повторим)(?: этот| тот же)? стих\b")
MORE = re.compile(r"(?:^|\b)(?:еще|прочитаем|покажи|покажите|начнем|перейдем)\b")
CONTEXT_TTL = 20.0


@dataclass(frozen=True)
class Decision:
    addresses: tuple[Address, ...] = ()
    intent: str = "mention"
    expected_action: str = "none"
    evidence: str = "exact"


def clean(tokens):
    return [tok for tok in tokens if tok.kind not in {"comma", "and"}]


def corrected(block):
    index = next((i for i in range(len(block) - 1, -1, -1) if block[i].kind == "correct"), None)
    if index is None:
        return block
    before, after = clean(block[:index]), block[index + 1:]
    anchor = next((token for token in reversed(before) if token.kind == "book"), None)
    if any(token.kind == "book" for token in after) or anchor is None:
        return after
    nums = [token for token in before if token.kind == "num"]
    if sum(token.kind == "num" for token in after) == 1 and nums:
        return [anchor, Token("chapter"), nums[0], *after]
    return [anchor, *after]


def relative(text, active, original):
    if not active:
        return ()
    request = verse_request(original)
    if request and request.direction != "current":
        backwards = request.direction == "previous"
        number = active.spans[0][0] - 1 if backwards else active.spans[-1][1] + 1
        return (Address(active.book_id, active.chapter, ((number, number),)),) if number > 0 else ()
    if match := CHAPTER_STEP.search(text):
        chapter = active.chapter + (-1 if "предыдущ" in match[1] else 1)
        return (Address(active.book_id, chapter, ((1, 1),)),) if chapter > 0 else ()
    if REPEAT.search(text):
        return (active,)
    if MORE.search(text):
        for group in blocks(lex(text)):
            span = clean(group)
            if sorted(token.kind for token in span) == ["num", "verse"] and not any(
                token.kind == "book" for token in lex(text)
            ):
                number = next(token.value for token in span if token.kind == "num")
                if number > 0:
                    return (Address(active.book_id, active.chapter, ((number, number),)),)
    return ()


def single_edit(left, right):
    if left == right or abs(len(left) - len(right)) > 1:
        return False
    if len(left) == len(right):
        return sum(a != b for a, b in zip(left, right)) == 1
    shorter, longer = sorted((left, right), key=len)
    index = next((i for i, (a, b) in enumerate(zip(shorter, longer)) if a != b), len(shorter))
    return shorter == longer[:index] + longer[index + 1:]


def repair_in_active_book(raw, active):
    if not active or not set(raw).intersection(CHAPTER) or not set(raw).intersection(VERSE):
        return ()
    aliases = {
        key[0] for key, ids in ALIASES.items()
        if len(key) == 1 and len(key[0]) >= 4 and ids == {active.book_id}
    }
    # Только слово перед главой/числом и только при уже выбранной книге.
    results = set()
    for index in range(min(6, len(raw) - 1)):
        word = raw[index]
        if len(word) < 4 or not word.isalpha():
            continue
        following = next((token for token in lex(" ".join(raw[index + 1:])) if token.kind != "comma"), None)
        if not following or following.kind not in {"chapter", "num"}:
            continue
        for alias in aliases:
            if single_edit(word, alias):
                corrected_text = " ".join([*raw[:index], alias, *raw[index + 1:]])
                for group in blocks(lex(corrected_text)):
                    results.update(a for a in addresses(group) if a.book_id == active.book_id)
    return tuple(results) if len(results) == 1 else ()


def interpret(text, active=None, previous=None) -> Decision:
    raw = words(text)
    normalized = " ".join(raw)
    if CANCEL.search(normalized):
        return Decision(intent="cancel", expected_action="dismiss")
    tokens = lex(text)
    correct = any(token.kind == "correct" for token in tokens)
    intent = "correct" if correct else next(
        (name for name, triggers in INTENTS.items() if triggers.intersection(raw)), "mention",
    )
    if correct and previous and not any(token.kind == "book" for token in tokens):
        tokens = [
            Token("book", frozenset({previous.book_id})), Token("num", previous.chapter),
            Token("colon"), Token("num", previous.spans[-1][1]), *tokens,
        ]
    matches = []
    contextual = similar = False
    for group in blocks(tokens):
        if any(token.kind == "correct" for token in group):
            if matches and not any(token.kind == "book" for token in group):
                last = matches[-1]
                group = [Token("book", frozenset({last.book_id})), Token("num", last.chapter),
                         Token("colon"), Token("num", last.spans[-1][1]), *group]
            matches.clear()
            group = corrected(group)
        for clause in split_books(group):
            options = addresses(clause)
            if len(options) > 1:
                options = tuple(option for option in options if active and option.book_id == active.book_id)
                contextual |= bool(options)
            if len(options) == 1:
                matches.append(options[0])
                similar |= any(token.similar for token in clause)
    if matches:
        evidence = "context" if contextual else "similar_name" if similar else "exact"
        return Decision(tuple(dict.fromkeys(matches)), intent, "suggest", evidence)
    if not any(token.kind == "book" for token in tokens):
        if options := relative(normalized, active, text):
            return Decision(options, "relative", "suggest", "context")
        if options := repair_in_active_book(raw, active):
            return Decision(options, intent, "suggest", "context")
    return Decision(intent=intent)


class SpeechContext:
    def __init__(self):
        self.pending: dict[str, tuple[str, float]] = {}
        self.previous: Address | None = None
        self.previous_time = 0.0

    def accept(self, heads, active=None, now=None) -> Decision:
        now = monotonic() if now is None else now
        previous = self.previous if now - self.previous_time <= CONTEXT_TTL else None
        decisions = [
            self._head(key, value, active, previous, now)
            for key, value in heads.items() if value.strip()
        ]
        if any(result.intent == "cancel" for result in decisions):
            self.pending.clear()
            self.previous = None
            return Decision(intent="cancel", expected_action="dismiss")
        valid = [result for result in decisions if result.addresses]
        if len(valid) > 1 and any(result.addresses != valid[0].addresses for result in valid):
            return Decision(intent="ambiguous", expected_action="dismiss")
        if not valid:
            return Decision(intent="pending" if self.pending else "mention")
        result = valid[0]
        self.pending.clear()
        self.previous = result.addresses[-1]
        self.previous_time = now
        if len(valid) == 1 and len(decisions) > 1 and result.evidence == "exact":
            return Decision(result.addresses, result.intent, "suggest", "single")
        return result

    def _head(self, key, value, active, previous, now):
        parsed = interpret(value, active, previous)
        fragment = value.rstrip(" .!?")
        tokens = lex(fragment)
        book_count = sum(token.kind == "book" for token in tokens)
        pending, last = self.pending.pop(key, ("", 0.0))
        if now - last > CONTEXT_TTL:
            pending = ""
        if parsed.expected_action != "none":
            return parsed
        previous_has_book = any(token.kind == "book" for token in lex(pending))
        has_fields = any(token.kind in {"num", "chapter", "verse"} for token in tokens)
        if pending and (not (previous_has_book and book_count)) and (has_fields or book_count):
            joined = pending + ", " + fragment
            combined = interpret(joined, active, previous)
            if combined.addresses:
                return Decision(combined.addresses, combined.intent, "suggest", "context")
            if len(words(joined)) < 65 and any(len(clause) > 1 for clause in blocks(lex(joined))):
                self.pending[key] = (joined, last)
        elif any(
            any(token.kind == "book" for token in clause)
            and (len(clause) > 1 or tokens[-1:] == clause)
            for clause in blocks(tokens)
        ):
            self.pending[key] = (fragment, now)
        elif any(
            sorted(token.kind for token in clean(clause)) in (["chapter", "num"], ["num", "verse"])
            for clause in blocks(tokens)
        ):
            self.pending[key] = (fragment, now)
        elif pending and len(words(value)) <= 12:
            self.pending[key] = (pending, last)
        return parsed
