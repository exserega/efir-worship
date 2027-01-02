"""Spoken English numbers: "twenty eighth", "one hundred and five", "psalm one nineteen", "one oh five"."""
from .grammar import Token

SMALL = {word: value for value, word in enumerate(
    "one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen "
    "sixteen seventeen eighteen nineteen".split(), 1)}
TENS = {word: value * 10 for value, word in enumerate("twenty thirty forty fifty sixty seventy eighty ninety".split(), 2)}
ORDINALS = {word: value for value, word in enumerate(
    "first second third fourth fifth sixth seventh eighth ninth tenth eleventh twelfth thirteenth fourteenth fifteenth "
    "sixteenth seventeenth eighteenth nineteenth".split(), 1)}
ORDINAL_TENS = {word[:-1] + "ieth": value for word, value in TENS.items()}
PSALMS = frozenset({"PSA"})
LONGEST_CHAPTER = 89  # Numbers 7. Only Psalm 119 is longer.


def below_hundred(words, position):
    word = words[position] if position < len(words) else ""
    if word in TENS:
        unit = words[position + 1] if position + 1 < len(words) else ""
        for values, ordinal in ((SMALL, False), (ORDINALS, True)):
            if 0 < values.get(unit, 0) < 10:
                return TENS[word] + values[unit], ordinal, position + 2
        return TENS[word], False, position + 1
    for values, ordinal in ((SMALL, False), (ORDINALS, True), (ORDINAL_TENS, True)):
        if word in values:
            return values[word], ordinal, position + 1
    return None


def number(words, position):
    """Value, whether it is an ordinal, and the next position. Too long a number has the value 0."""
    word = words[position]
    digits = word.rstrip("stndrh")
    if digits.isdecimal():
        return int(digits) if len(digits) <= 3 else 0, digits != word, position + 1
    if word in {"a", "one"} and words[position + 1:position + 2] in (["hundred"], ["hundredth"]):
        if words[position + 1] == "hundredth":
            return 100, True, position + 2
        position += 2
        link = words[position:position + 1] == ["and"]
        if rest := below_hundred(words, position + link):
            return 100 + rest[0], rest[1], rest[2]
        return 100, False, position
    return below_hundred(words, position)


def joined(words, position):
    """"John three hundred sixteen" is how the recognizer writes "three sixteen". Returns where the verse starts."""
    if SMALL.get(words[position], 10) < 10 and words[position + 1:position + 2] == ["hundred"]:
        verse = position + 2 + (words[position + 2:position + 3] == ["and"])
        found = below_hundred(words, verse)
        return verse if found and found[0] <= LONGEST_CHAPTER else None
    return None


def with_hundreds(clause):
    """"Psalm one nineteen verse one oh five" is 119:105, while "John three oh five" is 3:5."""
    psalm = any(token.value == PSALMS for token in clause)
    result, position = [], 0
    while position < len(clause):
        token, kinds = clause[position], [following.kind for following in clause[position + 1:position + 3]]
        numbers = [item.value for item in result if item.kind == "num"]
        if token.kind == "num" and kinds == ["oh", "num"] and clause[position + 2].value < 10:
            unit = clause[position + 2]
            whole = token.value == 100 or token.value == 1 and (psalm or result and result[-1].kind == "verse")
            result += [Token("num", 100 + unit.value)] if whole else [token, unit]
            position += 3
        # Psalm 1 has six verses, and only Psalm 119 has more than a hundred.
        elif (psalm and token.kind == "num" and token.value == 1 and kinds[:1] == ["num"]
              and 10 <= clause[position + 1].value < 100 and numbers in ([], [119])):
            result.append(Token("num", 100 + clause[position + 1].value))
            position += 2
        else:
            result.append(token)
            position += 1
    return result
