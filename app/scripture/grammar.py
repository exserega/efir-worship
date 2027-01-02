from dataclasses import dataclass
from itertools import permutations
import re

from .books import ALIASES, DISPLAY, KINGDOM_ALIASES, match_book, unread_letter, words
from .numbers import VALUES, match_number
from .english import ENGLISH, ORDER
from .soundalike import WRITTEN_ONLY, heard_book

ENGLISH_NAMES = dict(zip(ORDER, ENGLISH, strict=True))
ONE_CHAPTER = {"OBA", "PHM", "2JO", "3JO", "JUD"}
LETTERS_OF_JOHN = {"1JO", "2JO", "3JO"}
# Книга названа по автору, а говорить он может в другой своей книге.
ALSO_WROTE = {"JOH": {"REV", *LETTERS_OF_JOHN}, "LUK": {"ACT"}, "JER": {"LAM"}, "EZR": {"NEH"}}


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
    unsure: bool = False  # Слово может значить и другое, ссылку подтверждает оператор.
    labeled: bool = False  # «Третья глава»: число относится к слову, которое стоит после него.


CHAPTER = "глава главы главе главу главой главою гл".split()
VERSE = "стих стиха стихе стиху стихом стихи стихов стихах ст".split()
FILLERS = set((
    "в во из с со к ко у от по книге евангелие евангелия да так значит ну вот ага а аа э эм "
    "где же это было вроде тут здесь наверное наверно кажется моему пожалуйста таак ааа нуу "
    "сейчас смотрим ищем одну минутку дальше тогда прочитаем читаем смотреть возьмем "
    "начнем начнемте начиная откроем смотрите посмотрите ища найдено "
    "святое святого святом благовествование благовествования благовествовании номер"
).split())
SYMBOLS = {":": "colon", ",": "comma", "и": "and", "или": "and",
           "-": "range", "–": "range", "—": "range", "по": "range", "до": "range",
           "нет": "correct", "точнее": "correct", "извините": "correct",
           "вернее": "correct", "поправка": "correct", "простите": "correct"}
# «Марк в десять тридцать» — это время встречи.
BEFORE_TIME = {"в", "к", "до", "после", "около", "на"}
HYMN = {"номер"}  # «Псалом номер двенадцать» может быть и песней из сборника.
# «Первое, что мы видим», «одно тело», «две мысли»: глава и стих так не называются.
NEUTER = re.compile(r"(?:ое|тье|^одно|^две)$")
# «Ис» и «пет» бывают только в записи, на слух это обрывки других слов.
WRITTEN = {alias[-1] for alias in ALIASES if len(alias[-1]) <= 3 and alias[-1] != "иов"} | WRITTEN_ONLY
CORRECTING = {"ой", *(word for word, kind in SYMBOLS.items() if kind == "correct")}
# «Во-первых, Иоанна три шестнадцать», «пункт второй».
POINT = re.compile(r"\bво?[- ]+(?:первых|вторых|третьих|четв[её]ртых|пятых)\b|\bпункт \w+")
ORDINARY = {*CHAPTER, *VERSE, *FILLERS, *SYMBOLS, *VALUES}
GRAMMAR_KINDS = {"book", "num", "chapter", "verse", "colon", "comma", "and", "range", "correct"}


def correction(raw, position):
    """Слово исправляет ссылку, только если дальше названа её часть. «Нет ныне осуждения» — уже текст стиха."""
    size = 2 if raw[position:position + 2] == ["то", "есть"] else int(raw[position] in CORRECTING)
    if not size:
        return 0
    following = [i for i in range(position + size, len(raw)) if raw[i] not in {",", *CORRECTING, *FILLERS}]
    if not following:
        # «Иоанна три шестнадцать, нет…», но не «Иоанна 3:16. Другого пути нет».
        before = next((i for i in range(position - 1, -1, -1) if raw[i] != ","), len(raw))
        return size if raw[position] in SYMBOLS and number_or_verse(raw, before) else 0
    # «Простите, я ошибся, Иоанна четыре шестнадцать».
    near = following[:1 if raw[position] in {"нет", "ой", "то"} else 3]
    return size if any(raw[i] in CHAPTER or number_or_verse(raw, i) or match_book(raw, i)[1] for i in near) else 0


def number_or_verse(raw, position):
    return position < len(raw) and (raw[position] in VERSE or bool(match_number(raw, position)[1]))


def names_chapter(raw, position):
    """«Третья глава, третий стих», но не «Марка один, глава первая»."""
    if position + 1 >= len(raw) or raw[position] not in CHAPTER:
        return False
    return not raw[position + match_number(raw, position + 1)[1]].endswith(("ая", "ья"))


def lex(text: str) -> list[Token]:
    raw = words(POINT.sub(";", text.lower()))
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
            psalter = [token.kind for token in result[-3:] if token.kind != "comma"] == ["book", "num"]
            if books == {"PSA"} and psalter and raw[position].startswith("псал"):
                # «Псалтирь, двадцать второй псалом»: книга названа дважды.
                del result[next(i for i in range(len(result) - 1, -1, -1) if result[i].kind == "book")]
            result.append(Token("book", books, unsure=books == {"JOH"} and unread_letter(raw, position)))
            position += size
            continue
        if books := KINGDOM_ALIASES.get(tuple(raw[position:position + 2])):
            result.append(Token("book", books, requires_explicit_address=True))
            position += 2
            continue
        number, size = match_number(raw, position)
        if number is not None and NEUTER.search(raw[position + size - 1]):
            result.append(Token("break", value))
            position += size
            continue
        if number is not None:
            named = result[-1:] and result[-1].kind == "book"
            date = named and result[-1].value == {"NUM"} and value.endswith(("ого", "его"))
            guess = named and raw[position - 1] in BEFORE_TIME | WRITTEN | HYMN
            position += size
            result.append(Token("num", number, unsure=bool(guess or date), labeled=names_chapter(raw, position)))
            continue
        if size := correction(raw, position):
            result.append(Token("correct"))
            position += size
            continue
        if value in CHAPTER:
            several = value == "главах" or value == "главы" and raw[position + 1:] and match_number(raw, position + 1)[1]
            result.append(Token("chapter", "several" if several else None))
        elif value in VERSE:
            # «Двадцать пять стихов» — счёт.
            result.append(Token("verse", unsure=value == "стихов"))
        elif value in CORRECTING:
            result.append(Token("break", value))
        elif value in {"по", "до"} and not number_or_verse(raw, position + 1):
            pass  # «Матфея 7:16. По плодам их узнаете их».
        elif value in SYMBOLS:
            # «Две или три мысли» — приблизительный счёт.
            result.append(Token(SYMBOLS[value], unsure=value == "или" and number_or_verse(raw, position + 1)))
        elif (value not in FILLERS or value == "из" and [token.kind for token in result[-1:]] == ["num"]
              and [token.kind for token in result[-2:-1]] not in (["verse"], ["chapter"])):
            # «Иуда, один из двенадцати» — не глава и стих.
            result.append(Token("break", value))
        position += 1
    return result


def spoken_blocks(tokens: list[Token]):
    """Непрерывные части ссылок и слово, которое прозвучало сразу после каждой."""
    start = 0
    for index, token in enumerate([*tokens, Token("break", "")]):
        if token.kind not in GRAMMAR_KINDS:
            if start < index:
                yield tokens[start:index], token.value
            start = index + 1


def blocks(tokens: list[Token]):
    for block, _ in spoken_blocks(tokens):
        yield block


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


def only_chapter(tokens):
    """В Послании Иуды одна глава, поэтому «Иуды, стихи 24 и 25» называет стихи."""
    kinds = [token.kind for token in tokens]
    if not {"book", "num"} <= {*kinds} or {"chapter", "colon"} & {*kinds}:
        return tokens
    book, first = kinds.index("book"), kinds.index("num")
    if not tokens[book].value <= ONE_CHAPTER:
        return tokens
    if tokens[first].value == 1:
        following = skip(tokens, first + 1, ("comma", "verse"))
        # «Иуды один, три» называет главу и стих, а «Иуды один» может быть и главой.
        if kind_at(tokens, following) == "num" or "verse" not in kinds and following == len(tokens):
            return tokens
    return [*tokens[:book + 1], Token("chapter"), Token("num", 1), *tokens[book + 1:]]


def author_speaks(found, named):
    """«В Откровении Иоанн говорит в первой главе» — это не Евангелие от Иоанна."""
    return any(not ALSO_WROTE.get(address.book_id, set()).isdisjoint(named) for address in found)


def neighbours(tokens):
    """«Римлянам двенадцать, один, два» называет два соседних стиха одной главы."""
    for index in range(len(tokens) - 1, 1, -1):
        first, second = tokens[index - 1:index + 1]
        before = tokens[index - 2].kind
        inside = before == "verse" or before != "range" and any(token.kind == "num" for token in tokens[:index - 1])
        if first.kind == second.kind == "num" and second.value == first.value + 1 and inside:
            tokens = [*tokens[:index], Token("and"), *tokens[index:]]
    return tokens


def addresses(tokens) -> tuple[Address, ...]:
    tokens = neighbours(only_chapter(tokens))
    compact = [token for token in tokens if token.kind not in {"comma", "and"}]
    requires_explicit_address = any(token.requires_explicit_address for token in compact)
    if ([token.kind for token in compact] == ["book", "num", "chapter", "num", "verse", "num"]
        and compact[1].value == compact[3].value):
        if compact[1].labeled:
            # «Третья глава, третий стих. Первое, что говорит Иисус».
            tokens = compact[:5]
        else:
            # «Марка один, глава первая»: оставить явно обозначенную главу.
            redundant = tokens.index(compact[1])
            tokens = [*tokens[:redundant], *tokens[redundant + 1:]]
    for end in range(len(tokens) - 1, 2, -1):
        pair = tokens[end - 1:end + 1]
        if pair == tokens[end - 3:end - 1] and {tok.kind for tok in pair} == {"num", "verse"}:
            tokens = [*tokens[:end - 1], *tokens[end + 1:]]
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
