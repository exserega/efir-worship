"""Поиск конца фразы по независимым текстовым дорожкам презентации."""

from collections import defaultdict
from dataclasses import dataclass
from functools import lru_cache
import json
from pathlib import Path
import re
import unicodedata

from backend.materials import Slide


# В некоторых импортированных песнях набраны латинские двойники кириллических букв.
# Сопоставляем их только в кириллическом контексте. Текст слайда не меняется.
LOOKALIKES = str.maketrans("acekopxythbm", "асекорхутнвм")
CYRILLIC = re.compile(r"[\u0400-\u04ff]")


# Same spelling inventory as the live desk. Preserve original text for display.
VOCABULARY = json.loads(Path(__file__).with_name("english_lyrics.json").read_text("utf-8"))
CONTRACTIONS = VOCABULARY["contractions"]
SPLITS = frozenset(VOCABULARY["splitWords"])
APOSTROPHES = str.maketrans("’ʼ‘", "'" * 3)
LYRIC_WORD = re.compile(r"[^\W\d_]+(?:'[^\W\d_]+)*")
STRETCH = re.compile(r"([aeiouy])\1{2,}")


def english_vowels(word: str, known) -> str:
    """Resolve long vowels against actual spellings, including mixed single/double runs."""
    if not word.isascii() or not STRETCH.search(word) or known(word):
        return word
    options = [""]
    offset = 0
    for run in STRETCH.finditer(word):
        if len(options) >= 8:
            return word
        prefix = word[offset:run.start()] + run[1]
        options = [start + prefix + suffix for start in options for suffix in ("", run[1])]
        offset = run.end()
    matches = [value for start in options if known(value := start + word[offset:])]
    return matches[0] if len(matches) == 1 else word


def words(text: str) -> list[str]:
    text = unicodedata.normalize("NFC", text).casefold().replace("ё", "е").translate(APOSTROPHES)
    tokens = []
    raw = LYRIC_WORD.findall(text)
    i = 0
    while i < len(raw):
        token = raw[i]
        i += 1
        if i < len(raw) and token + " " + raw[i] in SPLITS:
            token += raw[i]
            i += 1
        expansion = CONTRACTIONS.get(token)
        if expansion:
            tokens.extend(expansion.split())
        elif "'" in token:
            tokens.extend(token.split("'"))
        else:
            tokens.append(token)
    if not CYRILLIC.search(text):
        return tokens
    # Если есть полноценные латинские слова, сохраняем и соседние «he», «me» и т. п.
    latin = any(token.isascii() and not re.fullmatch("[acekopxythbm]+", token) for token in tokens)
    return [token.translate(LOOKALIKES) if CYRILLIC.search(token) or not latin else token for token in tokens]


def tracks(slide: Slide):
    if slide.kind != "song" or slide.disabled:
        return
    layout = slide.style.composition if slide.style else None
    if not layout or (not layout.primary.hidden and layout.primary.opacity):
        yield 0, slide.text
    if layout:
        for i, block in enumerate(layout.additional, 1):
            if not block.hidden and block.opacity and block.field is None:
                yield i, block.text


@dataclass(frozen=True)
class Position:
    number: int
    slide_id: str
    section: str
    track: int
    text: str


@lru_cache(maxsize=4096)
def difference(a: str, b: str) -> int:
    """Одна буква в длинном слове стоит половину замены слова."""
    if a == b:
        return 0
    if min(len(a), len(b)) < 4 or abs(len(a) - len(b)) > 1:
        return 2
    if len(a) < len(b):
        a, b = b, a
    i = next((i for i, c in enumerate(b) if c != a[i]), len(b))
    return 1 if a[i+1:] == b[i + int(len(a) == len(b)):] else 2


def refrain_key(a: str, b: str, word: str) -> tuple[str, str] | None:
    """Два коротких повтора перед созвучным полным словом внутри одной строки поиска."""
    if len(word) < 5 or len(a) < 2 or len(b) < 2 or a[:2] != word[:2]:
        return None

    if re.fullmatch("[a-z]+", word):
        def fold(part):
            return re.sub(r"ow$", "o", re.sub(r"([aeiouy])\1+", r"\1", part))

        prefix = fold(a)
        if re.fullmatch("[a-z]{2,4}", prefix) and prefix == fold(b) and fold(word).startswith(prefix):
            return prefix, word
        return None

    def sound(token):
        token = re.sub(r"([а-я])\1+", r"\1", token)
        return re.sub("й(?=[яюе])", "", token).replace("е", "и")

    syllable = sound(a)
    if 2 <= len(syllable) <= 4 and syllable == sound(b) and re.fullmatch("[а-я]+", syllable):
        return syllable, sound(word)
    return None


class SongIndex:
    def __init__(self, slides: list[Slide]):
        self.numbers = {slide.id: i for i, slide in enumerate(slides, 1)}
        self.following: dict[tuple[str, int], Position] = {}
        self.lines: list[list[tuple[str, Position]]] = []
        self.postings: dict[str, list[tuple[int, int]]] = defaultdict(list)
        self.refrains: set[tuple[str, str, str]] = set()
        previous = {}
        for number, slide in enumerate(slides, 1):
            current = {}
            for track, text in tracks(slide):
                tokens = words(text)
                if not tokens:
                    continue
                for a, b, word in zip(tokens, tokens[1:], tokens[2:]):
                    if a == b and refrain_key(a, b, word):
                        self.refrains.add((a, b, word))
                key = (slide.song_id, track)
                line_id = previous.get(key)
                if line_id is None:
                    line_id = len(self.lines)
                    self.lines.append([])
                current[key] = line_id
                line = self.lines[line_id]
                pos = Position(number, slide.id, slide.reference or slide.section, track, " ".join(text.split()))
                if line:
                    prior = line[-1][1]
                    self.following[prior.slide_id, track] = pos
                for token in tokens:
                    self.postings[token].append((line_id, len(line)))
                    line.append((token, pos))
            previous = current

    def windows(self, query: list[str], errors: int):
        # Среди errors + 1 самых редких слов хотя бы одно должно совпасть буквально.
        anchors = sorted(enumerate(query), key=lambda pair: len(self.postings.get(pair[1], ())))
        windows = defaultdict(list)
        for i, word in anchors[:errors + 1]:
            for line, index in self.postings.get(word, ()):
                start = index - i
                windows[line].append((max(0, start - errors), start + len(query) + errors))
        for line, ranges in windows.items():
            left, right = -1, -1
            for start, end in sorted(ranges):
                if start > right:
                    if left >= 0:
                        yield self.lines[line][left:right]
                    left = start
                right = max(right, end)
            yield self.lines[line][left:right]

    def match(self, query: list[str], heard: list[str] | None = None):
        """Расстояние до подстроки. Слайд определяет последнее совпавшее слово."""
        size = len(query)
        errors = size // 3
        best: dict[str, tuple[int, int, Position, int]] = {}
        for window in self.windows(query, errors):
            # Стоимость, число правок, несовпадения в запросе, конец совпадения.
            # Пропущенное певцом слово не уменьшает число точных слов самого запроса.
            prev = [(2*i, i, i, -1) for i in range(size + 1)]
            for end, (token, _) in enumerate(window):
                row = [(0, 0, 0, -1)]
                for i, word in enumerate(query):
                    penalty = difference(token, word)
                    cost, edits, missed, last = prev[i]
                    changed = int(penalty != 0)
                    inexact = changed or (heard is not None and heard[i] != word)
                    change = (cost + penalty, edits + changed, missed + inexact, end if penalty < 2 else last)
                    cost, edits, missed, last = prev[i+1]
                    skip = (cost + 2, edits + 1, missed, last)
                    cost, edits, missed, last = row[i]
                    extra = (cost + 2, edits + 1, missed + 1, last)
                    row.append(min(change, skip, extra))
                prev = row
                cost, edits, missed, last = row[-1]
                if last < 0 or edits > errors:
                    continue
                pos = window[last][1]
                old = best.get(pos.slide_id)
                if not old or (cost, edits, missed, pos.track) < (old[0], old[1], old[3], old[2].track):
                    best[pos.slide_id] = cost, edits, pos, missed
        return best.values()
