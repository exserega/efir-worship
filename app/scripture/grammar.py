from dataclasses import dataclass
from itertools import permutations

from .books import DISPLAY, KINGDOM_ALIASES, match_book, words
from .numbers import VALUES, match_number
from .english import ENGLISH, ORDER
from .soundalike import heard_book

ENGLISH_NAMES = dict(zip(ORDER, ENGLISH, strict=True))


@dataclass(frozen=True)
class Address:
    book_id: str
    chapter: int
    spans: tuple[tuple[int, int], ...]
    language: str = "ru"

    @property
    def book_name(self):
        return (ENGLISH_NAMES if self.language == "en" else DISPLAY)[self.book_id]

    @property
    def reference(self):
        verses = ",".join(str(first) if first == last else f"{first}–{last}" for first, last in self.spans)
        return f"{self.book_name} {self.chapter}:{verses}"

    @property
    def verses(self):
        return tuple(dict.fromkeys(
            f"{self.book_name} {self.chapter}:{number}"
            for first, last in self.spans for number in range(first, last + 1)
        ))


@dataclass(frozen=True)
class Token:
    kind: str
    value: object = None
    requires_explicit_address: bool = False
    similar: bool = False  # Название книги узнано по звучанию.


CHAPTER = "глава главы главе главу главой главою гл".split()
VERSE = "стих стиха стихе стиху стихом стихи стихов стихах ст".split()
FILLERS = set((
    "в во из с со к ко у от по книге евангелие евангелия да так значит ну вот ага а аа э эм "
    "где же это было вроде тут здесь наверное наверно кажется моему пожалуйста таак ааа нуу "
    "сейчас смотрим ищем одну минутку дальше тогда прочитаем читаем смотреть возьмем "
    "начнем начнемте откроем смотрите посмотрите ища найдено"
).split())
SYMBOLS = {":": "colon", ",": "comma", "и": "and", "или": "and",
           "-": "range", "–": "range", "—": "range", "по": "range", "до": "range",
           "нет": "correct", "точнее": "correct", "извините": "correct",
           "вернее": "correct", "поправка": "correct", "простите": "correct"}
ORDINARY = {*CHAPTER, *VERSE, *FILLERS, *SYMBOLS, *VALUES}
GRAMMAR_KINDS = {"book", "num", "chapter", "verse", "colon", "comma", "and", "range", "correct"}


def lex(text: str) -> list[Token]:
    raw = words(text)
    explicit = ":" in raw or not {*CHAPTER}.isdisjoint(raw) and not {*VERSE}.isdisjoint(raw)
    result = []
    position = 0
    while position < len(raw):
        value = raw[position]
        if value == "по" and raw[position:position + 3] == ["по", "-", "моему"]:
            position += 3
            continue
        if (value == "." and position and result
            and (result[-1].kind == "book" and len(raw[position - 1]) <= 4 or raw[position - 1] in {"ст", "гл"})):
            position += 1
            continue
        books, size = match_book(raw, position)
        heard = heard_book(raw, position, explicit, ORDINARY)
        # «Плач еремеи» длиннее, чем «Плач».
        if heard and heard[1] > size:
            books, size, clear, same = heard
            result.append(Token("book", books, requires_explicit_address=not clear, similar=not same))
            position += size
            continue
        if books:
            result.append(Token("book", books))
            position += size
            continue
        if books := KINGDOM_ALIASES.get(tuple(raw[position:position + 2])):
            result.append(Token("book", books, requires_explicit_address=True))
            position += 2
            continue
        number, size = match_number(raw, position)
        if number is not None:
            result.append(Token("num", number))
            position += size
            continue
        if value in CHAPTER:
            result.append(Token("chapter"))
        elif value in VERSE:
            result.append(Token("verse"))
        elif value in SYMBOLS and not (value == "по" and raw[position:position + 2] == ["по", "моему"]):
            result.append(Token(SYMBOLS[value]))
        elif value not in FILLERS:
            result.append(Token("break"))
        position += 1
    return result


def blocks(tokens: list[Token]):
    start = 0
    for index, token in enumerate(tokens):
        if token.kind not in GRAMMAR_KINDS:
            if start < index:
                yield tokens[start:index]
            start = index + 1
    if start < len(tokens):
        yield tokens[start:]


def skip(tokens, position, kinds=("comma",)):
    while position < len(tokens) and tokens[position].kind in kinds:
        position += 1
    return position


def kind_at(tokens, position):
    return tokens[position].kind if position < len(tokens) else ""


def quantity(tokens, start, kind):
    position = skip(tokens, start)
    if kind_at(tokens, position) == kind:
        number = skip(tokens, position + 1, ("comma", kind))
        if kind_at(tokens, number) == "num":
            marker = skip(tokens, number + 1)
            if kind_at(tokens, marker) == kind:
                yield tokens[number].value, marker + 1, True
            yield tokens[number].value, number + 1, True
    elif kind_at(tokens, position) == "num":
        marker = skip(tokens, position + 1)
        if kind_at(tokens, marker) == kind:
            yield tokens[position].value, marker + 1, True
        yield tokens[position].value, position + 1, False


def verse_groups(tokens, start):
    for number, position, labeled in quantity(tokens, start, "verse"):
        spans = [(number, number)]
        yield tuple(spans), position, labeled
        while position < len(tokens):
            separator = skip(tokens, position)
            kind = kind_at(tokens, separator)
            if kind in {"and", "range"}:
                next_start = separator + 1
            elif separator > position and kind in {"num", "verse"}:
                kind = "comma"
                next_start = separator
            else:
                break
            group = next(quantity(tokens, next_start, "verse"), None)
            if group is None:
                break
            value, position, marker = group
            labeled |= marker
            if kind == "range":
                if spans[-1][0] != spans[-1][1] or value <= spans[-1][0]:
                    break
                spans[-1] = (spans[-1][0], value)
            else:
                spans.append((value, value))
            yield tuple(spans), position, labeled


def variants(tokens, order, start=0, parts=None, score=0, colon=False):
    parts = {} if parts is None else parts
    if not order:
        if skip(tokens, start, ("comma", "and")) == len(tokens):
            yield parts, score, colon
        return
    key, *remaining = order
    position = skip(tokens, start, ("comma", "and"))
    if key == "book":
        if kind_at(tokens, position) == "book":
            yield from variants(tokens, remaining, position + 1, {**parts, key: tokens[position].value}, score, colon)
        return
    if kind_at(tokens, position) == "colon" and key == "verse" and "chapter" in parts:
        colon = True
        position += 1
    if key == "chapter":
        options = quantity(tokens, position, key)
    else:
        options = verse_groups(tokens, position)
    for value, end, labeled in options:
        yield from variants(tokens, remaining, end, {**parts, key: value}, score + labeled, colon)


def addresses(tokens) -> tuple[Address, ...]:
    compact = [token for token in tokens if token.kind not in {"comma", "and"}]
    requires_explicit_address = any(token.requires_explicit_address for token in compact)
    if ([token.kind for token in compact] == ["book", "num", "chapter", "num", "verse", "num"]
        and compact[1].value == compact[3].value):
        # «Марка один, глава первая»: оставить явно обозначенную главу.
        redundant = tokens.index(compact[1])
        tokens = [*tokens[:redundant], *tokens[redundant + 1:]]
    for end in range(len(tokens) - 1, 2, -1):
        pair = tokens[end - 1:end + 1]
        if pair == tokens[end - 3:end - 1] and {tok.kind for tok in pair} == {"num", "verse"}:
            tokens = [*tokens[:end - 1], *tokens[end + 1:]]
    if (len(compact) == 3 and {token.kind for token in compact} == {"book", "num", "verse"}):
        books = next(token.value for token in compact if token.kind == "book")
        number = next(token.value for token in compact if token.kind == "num")
        if number > 0 and books <= {"OBA", "PHM", "2JO", "3JO", "JUD"}:
            return tuple(Address(book, 1, ((number, number),)) for book in sorted(books))
    best = -1
    found = set()
    for order in permutations(("book", "chapter", "verse")):
        for parts, labels, colon in variants(tokens, order):
            if requires_explicit_address and not colon and labels < 2:
                continue
            if not labels and not colon and order != ("book", "chapter", "verse"):
                continue
            if order.index("verse") < order.index("chapter") and labels < 2:
                continue
            score = labels * 2 + colon
            if score > best:
                found.clear()
                best = score
            if score == best and parts["chapter"] and all(first > 0 for first, _ in parts["verse"]):
                spans = tuple(dict.fromkeys(parts["verse"]))
                found.update(Address(book, parts["chapter"], spans) for book in parts["book"])
    return tuple(sorted(found, key=lambda item: (item.book_id, item.chapter, item.spans)))


def split_books(tokens):
    book_positions = [i for i, token in enumerate(tokens) if token.kind == "book"]
    if len(book_positions) <= 1:
        yield tokens
        return
    start = 0
    for position in book_positions[1:]:
        yield tokens[start:position]
        start = position
    yield tokens[start:]
