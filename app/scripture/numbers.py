import re

from .books import normalize


CARDINAL = (
    (1, "один одна одно одного одной одному одним одном одну"),
    (2, "два две двух двум двумя"),
    (3, "три трех трем тремя"),
    (4, "четыре четырех четырем четырьмя"),
    (5, "пять пяти пятью"), (6, "шесть шести шестью"),
    (7, "семь семи семью"), (8, "восемь восьми восемью восьмью"), (9, "девять девяти девятью"),
    (10, "десять десяти десятью"), (11, "одиннадцать одиннадцати одиннадцатью"),
    (12, "двенадцать двенадцати двенадцатью"), (13, "тринадцать тринадцати тринадцатью"),
    (14, "четырнадцать четырнадцати четырнадцатью"), (15, "пятнадцать пятнадцати пятнадцатью"),
    (16, "шестнадцать шестнадцати шестнадцатью"), (17, "семнадцать семнадцати семнадцатью"),
    (18, "восемнадцать восемнадцати восемнадцатью"), (19, "девятнадцать девятнадцати девятнадцатью"),
    (20, "двадцать двадцати двадцатью"), (30, "тридцать тридцати тридцатью"),
    (40, "сорок сорока"), (50, "пятьдесят пятидесяти пятьюдесятью"),
    (60, "шестьдесят шестидесяти шестьюдесятью"), (70, "семьдесят семидесяти семьюдесятью"),
    (80, "восемьдесят восьмидесяти восемьюдесятью"), (90, "девяносто девяноста"),
    (100, "сто ста"), (200, "двести двухсот двумстам двумястами двухстах"),
)
ORDINAL_STEMS = (
    (1, "перв"), (2, "втор"), (4, "четверт"), (5, "пят"), (6, "шест"), (7, "седьм"),
    (8, "восьм"), (9, "девят"), (10, "десят"), (11, "одиннадцат"), (12, "двенадцат"),
    (13, "тринадцат"), (14, "четырнадцат"), (15, "пятнадцат"), (16, "шестнадцат"),
    (17, "семнадцат"), (18, "восемнадцат"), (19, "девятнадцат"), (20, "двадцат"),
    (30, "тридцат"), (40, "сороков"), (50, "пятидесят"), (60, "шестидесят"),
    (70, "семидесят"), (80, "восьмидесят"), (90, "девяност"), (100, "сот"), (200, "двухсот"),
)
ENDINGS = "ый ой ая ое ого ой ому ым ом ую ые ых ыми".split()
VALUES = {word: (value, False) for value, forms in CARDINAL for word in forms.split()}
VALUES.update({stem + end: (value, True) for value, stem in ORDINAL_STEMS for end in ENDINGS})
VALUES.update({word: (3, True) for word in
               "третий третья третье третьей третьего третьему третьем третьим третью третьи третьих".split()})

# The first form of every number, the way the Russian model turns it into digits.
SPOKEN = {value: forms.split()[0] for value, forms in CARDINAL}
SPOKEN.update({300: "триста", 400: "четыреста", 500: "пятьсот", 600: "шестьсот",
               700: "семьсот", 800: "восемьсот", 900: "девятьсот"})
DIGITS = re.compile(r"(?<!\d)(?:[1-9]\d{0,2}(?: \d{3})+|[1-9]\d*)(?!\d)")


def _below_thousand(number: int) -> list[str]:
    tail = number % 100
    parts = (number - tail, tail) if tail <= 20 else (number - tail, tail - tail % 10, tail % 10)
    return [SPOKEN[part] for part in parts if part]


def _in_words(match: re.Match) -> str:
    number = int(match[0].replace(" ", ""))
    if number >= 1_000_000:
        return match[0]
    thousands, rest = divmod(number, 1000)
    found = []
    if thousands:
        found = _below_thousand(thousands) if thousands > 1 else []
        found = [{"один": "одна", "два": "две"}.get(word, word) for word in found]
        last = 0 if 10 < thousands % 100 < 20 else thousands % 10
        found.append("тысяча" if last == 1 else "тысячи" if last in (2, 3, 4) else "тысяч")
    return " ".join(found + _below_thousand(rest))


def spelled(text: str) -> str:
    """«7 светильников» → «семь светильников». Lyrics and verses are written in words, the model prefers digits."""
    return DIGITS.sub(_in_words, text)


def match_number(tokens: list[str], start: int):
    word = tokens[start]
    if word.isascii() and word.isdecimal():
        return (int(word), 1) if 0 < len(word) <= 3 else (None, 0)
    value, ordinal = VALUES.get(normalize(word), (None, False))
    if value is None:
        return None, 0

    length = 1
    last = value
    for candidate in tokens[start + 1:start + 3]:
        next_value, next_ordinal = VALUES.get(candidate, (None, False))
        if (ordinal or next_value is None
            or not (last >= 100 and next_value < 100 or 20 <= last < 100 and next_value < 10)):
            break
        value += next_value
        length += 1
        last, ordinal = next_value, next_ordinal
    return value, length
