"""Speech to text with a transducer that reads a whole phrase at once. English and Russian differ only in the model.

While a phrase is open, its sound is read again about twice a second, so words reach the desk as they are spoken.
In long singing the beginning settles into text and its sound is dropped.
"""
from contextlib import chdir
from pathlib import Path
import re
from time import perf_counter

from .utterance import PACKET_MS, SAMPLE_RATE


BYTES_PER_SECOND = SAMPLE_RATE * 2
STEP = 0.48      # seconds of new sound between two readings of an open phrase
OPEN = 9.0       # a longer open phrase settles
KEPT = 4.0       # the newest part that stays open and may still change
LEAD = 0.8       # sound before the settled border that is read again for context
ORDINAL = re.compile(r"(\d)-[а-яё]{1,3}\b")
SIGNS = str.maketrans({"%": " процентов ", "№": " номер ", "°": " градусов ", "’": "'"})
NOT_WORDS = re.compile(r"(?<!\w)'|'(?!\w)|[^\w\s']+")


def plain(text: str) -> str:
    """«27-я глава, стих 18.» → «27 глава стих 18». The address parser and the lyric search expect bare words.

    The model writes «десять тридцать» as 10:30, so a colon tells nothing about a chapter and a verse.
    """
    return " ".join(NOT_WORDS.sub(" ", ORDINAL.sub(r"\1", text.translate(SIGNS))).lower().split())


def words(tokens, times):
    """Joins word pieces into [text, start, end]. A space starts a word, punctuation stays with the word before it."""
    found, starts = [], True
    for token, time in zip(tokens, times):
        starts = starts or token.startswith(" ")
        piece = token.strip()
        if not piece:
            continue
        if starts:
            found.append([piece, time, time])
        else:
            found[-1][0] += piece
            found[-1][2] = time
        starts = False
    return found


class PhraseRecognizer:
    def __init__(self, directory: Path):
        import numpy as np
        import sherpa_onnx

        self.np = np
        # The native reader loses paths with non-English letters.
        with chdir(directory):
            self.recognizer = sherpa_onnx.OfflineRecognizer.from_transducer(
                tokens="tokens.txt", encoder="encoder.onnx", decoder="decoder.onnx", joiner="joiner.onnx",
                model_type="nemo_transducer", sample_rate=SAMPLE_RATE, feature_dim=80, num_threads=2, provider="cpu",
            )
        self.cost = 0.0  # seconds the latest reading took
        self.reset()

    def reset(self):
        self.sound = bytearray()
        self.settled = []
        self.border = 0.0  # words before this moment of the kept sound have settled
        self.fresh = 0.0
        self.heads = None

    def feed(self, pcm):
        self.sound += pcm
        self.fresh += PACKET_MS / 1000
        # A slow computer reads less often and keeps up with the sound.
        if self.fresh >= max(STEP, 2 * self.cost):
            self.fresh = 0.0
            self.heads = self.read(settle=len(self.sound) > OPEN * BYTES_PER_SECOND)
        return self.heads

    def finish(self):
        return self.read() if self.sound else None

    def read(self, settle=False):
        started = perf_counter()
        open_words = [word for word in words(*self.recognize(bytes(self.sound))) if word[1] >= self.border]
        self.cost = perf_counter() - started
        text = plain(" ".join([*self.settled, *(word[0] for word in open_words)]))
        if settle:
            self.settle(open_words)
        return {"raw": text} if text else None

    def recognize(self, pcm):
        stream = self.recognizer.create_stream()
        stream.accept_waveform(SAMPLE_RATE, self.np.frombuffer(pcm, dtype="<i2").astype(self.np.float32) / 32768)
        self.recognizer.decode_stream(stream)
        return stream.result.tokens, stream.result.timestamps

    def settle(self, open_words):
        latest = len(self.sound) / BYTES_PER_SECOND - KEPT
        done = [word for word in open_words if word[2] <= latest]
        border = latest
        if done and len(done) < len(open_words):
            border = (done[-1][2] + open_words[len(done)][1]) / 2
        self.settled += [word[0] for word in done]
        start = max(0.0, border - LEAD)
        del self.sound[:round(start * SAMPLE_RATE) * 2]
        self.border = border - start
