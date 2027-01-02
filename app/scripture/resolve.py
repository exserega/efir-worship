from dataclasses import dataclass
import re
from time import monotonic

from .books import ALIASES, hanging_title, words
from .commands import verse_request
from .counted import counting, maybe_chapters, reference_part, russian_thing, several_chapters
from .grammar import (
    Address, CHAPTER, LETTERS_OF_JOHN, ONE_CHAPTER, Token, VERSE, addresses, author_speaks, blocks, lex, split_books,
    spoken_blocks,
)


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
# «Три притчи», «двенадцать судей»: названия этих книг тоже считают.
COUNTABLE = {"PRO", "JDG"}
# Одного дня недели мало: «В это воскресенье читаем Луки шесть тридцать».
MEETING = re.compile(r"\b(?:встреч|собира|соберем|увидимся|приход|придет|придут|приед|приезж|репетиц|созвон|позвон|"
                     r"у (?:матфея|марка|луки|иоанна)\b|утра\b|вечера\b|час(?:а|ов)\b)")
# «В Откровении Иоанн говорит в первой главе», «Деяния, Лука, первая глава».
AUTHOR_SAYS = re.compile(r"\b(?:иоанн|лука|иеремия|ездра) (?:\w+ )?(?:говорит|сказал|пишет|писал|написал|рассказывает|"
                         r"видит|видел|услышал)\b|\b(?:откровени|деяни|плач|неемии?)\w*[ ,]+(?:иоанн|лука|иеремия|ездра)\b")


@dataclass(frozen=True)
class Decision:
    addresses: tuple[Address, ...] = ()
    intent: str = "mention"
    expected_action: str = "none"
    evidence: str = "exact"
    # Слово после номера, которое могут считать. Если с него начинается сам стих, сомнения нет.
    counted: str = ""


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


def doubtful(clause, found, following, text):
    """Без слов «глава» и «стих» числа могут быть временем встречи или счётом."""
    kinds = {token.kind for token in clause}
    # «Псалом двенадцать, первый и третий куплеты» — это песня из сборника.
    if following.startswith("куплет") or any(token.kind in {"book", "verse", "and"} and token.unsure for token in clause):
        return True
    if maybe_chapters(clause) and found.book_id not in ONE_CHAPTER:
        return True
    if kinds & {"chapter", "verse", "colon"}:
        return False
    first = found.spans[0][0]
    alone = sum(token.kind == "num" for token in clause) == 1
    return (any(token.unsure for token in clause) or counting(clause, found)
            or found.book_id in ONE_CHAPTER and alone and bool(following)
            or found.chapter <= 24 and first in {15, 30, 45} and bool(MEETING.search(text)))


def another_verse(tokens, *places):
    """«Стих семнадцатый», «стихи с 17 по 19»: глава та же, что названа только что или стоит на экране."""
    kinds = {token.kind for token in tokens}
    if not {"verse", "num"} <= kinds <= {"verse", "num", "range", "and", "comma"} or any(token.unsure for token in tokens):
        return ()
    found = [addresses([Token("book", frozenset({place.book_id})), Token("chapter"), Token("num", place.chapter), *tokens])
             for place in places if place]
    return tuple(dict.fromkeys(options[0] for options in found if len(options) == 1))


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
    matches, mentioned, counted = [], set(), ""
    contextual = similar = doubt = False
    for group, following in spoken_blocks(tokens):
        if any(token.kind == "correct" for token in group):
            if matches and not any(token.kind == "book" for token in group):
                last = matches[-1]
                group = [Token("book", frozenset({last.book_id})), Token("num", last.chapter),
                         Token("colon"), Token("num", last.spans[-1][1]), *group]
            matches.clear()
            group = corrected(group)
        bare = False  # Ссылка кончилась числом без слова «стих».
        clauses = list(split_books(group))
        for index, clause in enumerate(clauses, 1):
            after = following if index == len(clauses) else ""
            part = [] if several_chapters(clause) else reference_part(clause, after, russian_thing(after))
            options = addresses(part) if part else ()
            if part and part[-1] is not clause[-1]:
                # «Луки 18:10. Два человека», «Римлянам 8:28. Это один из любимых»: последнее число относится к другому.
                doubt |= all(token.kind != "verse" for token in part) and after != "из" and not russian_thing(after)
                after = ""
            clause = part or clause
            kinds = [token.kind for token in clause]
            if not options:
                books = [token.value for token in clause if token.kind == "book"]
                doubt |= bare and kinds == ["book"] and books[0] <= COUNTABLE
                mentioned.update(*books)
            bare = bool(options) and kinds[-1] == "num" and not {"verse", "colon"} & {*kinds}
            if {option.book_id for option in options} == LETTERS_OF_JOHN and options[0].chapter > 1:
                # Вторая и третья главы есть только в Первом послании Иоанна.
                options, doubt = tuple(option for option in options if option.book_id == "1JO"), True
            if len(options) > 1:
                options = tuple(option for option in options if active and option.book_id == active.book_id)
                contextual |= bool(options)
            if len(options) == 1:
                matches.append(options[0])
                similar |= any(token.similar for token in clause)
                doubt |= doubtful(clause, options[0], after, normalized)
                number = clause[-1].value if kinds[-1] == "num" else 0
                if not counted and not {"verse", "colon"} & {*kinds} and russian_thing(after, number, "chapter" in kinds):
                    counted = after
    if matches:
        doubt |= bool(AUTHOR_SAYS.search(normalized)) and author_speaks(matches, mentioned)
        evidence = "context" if contextual else "similar_name" if similar else "single" if doubt or counted else "exact"
        return Decision(tuple(dict.fromkeys(matches)), intent, "suggest", evidence,
                        "" if doubt or contextual or similar else counted)
    if not any(token.kind == "book" for token in tokens):
        options = relative(normalized, active, text)
        if not options and MORE.search(normalized):
            options = next(filter(None, (another_verse(group, previous, active) for group in blocks(tokens))), ())
        if options:
            return Decision(options, "relative", "suggest", "context")
        if options := repair_in_active_book(raw, active):
            return Decision(options, intent, "suggest", "context")
    return Decision(intent=intent)


class SpeechContext:
    def __init__(self):
        self.pending: dict[str, tuple[str, float]] = {}
        self.previous: Address | None = None
        self.previous_time = 0.0
        self.screen: Address | None = None  # Стих, который был на экране, когда назвали ссылку.

    def accept(self, heads, active=None, now=None) -> Decision:
        now = monotonic() if now is None else now
        previous = self.previous if now - self.previous_time <= CONTEXT_TTL else None
        if previous and active and active != self.screen:
            previous = active  # После названного места оператор показал другое.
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
        # Остаётся только что услышанный «семнадцатый стих»: следом могут назвать книгу.
        self.pending = {key: item for key, item in self.pending.items() if result.intent == "relative" and item[1] == now}
        # «Двадцать девятый стих» предложен в двух главах, первой идёт названная последней.
        self.previous = result.addresses[0 if result.intent == "relative" else -1]
        self.previous_time, self.screen = now, active
        if len(valid) == 1 and len(decisions) > 1 and (result.evidence == "exact" or result.counted):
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
        if pending and parsed.expected_action != "dismiss" and hanging_title(pending):
            # «Первое послание апостола» — пауза — «Иоанна, четвертая глава, восьмой стих».
            joined = interpret(pending + " " + fragment, active, previous)
            if joined.addresses and joined.addresses != parsed.addresses:
                found = tuple(dict.fromkeys((*joined.addresses, *parsed.addresses)))
                return Decision(found, joined.intent, "suggest", "context")
            if not joined.addresses and any(address.book_id == "JOH" for address in parsed.addresses):
                # «Послание» — пауза — «Иоанна 1:8»: писем три, Евангелие показывать рано.
                return Decision(parsed.addresses, parsed.intent, "suggest", "context")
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
        elif hanging_title(fragment):
            self.pending[key] = (fragment, now)
        elif pending and len(words(value)) <= 12:
            self.pending[key] = (pending, last)
        found = another_verse(tokens, previous, active)
        if found and {"book", "chapter"}.isdisjoint(token.kind for token in lex(pending)):
            self.pending[key] = (fragment, now)
            return Decision(found, "relative", "suggest", "context")
        return parsed
