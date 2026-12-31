from array import array
import sys

from .gigaam_adapter import SAMPLE_RATE


PACKET_MS = 160
PACKET_BYTES = SAMPLE_RATE * PACKET_MS // 1000 * 2
PAUSE_PACKETS = 4
MAX_PACKETS = 125
VOICE_FLOOR = 180  # PCM int16 RMS, пилотный профиль для чистого входа.


def is_voiced(pcm: bytes) -> bool:
    samples = array("h", pcm)
    if sys.byteorder == "big":
        samples.byteswap()
    return sum(s * s for s in samples) >= len(samples) * VOICE_FLOOR ** 2


class Utterance:
    """Завершает декодирование по паузе, сохраняя открытым аудиоканал."""

    def __init__(self, adapter):
        self.adapter = adapter
        self.partial = None
        self.previous_quiet = None
        self.packets = self.voiced = self.quiet = 0

    def feed(self, pcm: bytes) -> dict[str, str] | None:
        if len(pcm) != PACKET_BYTES:
            raise ValueError("Неверный размер аудиопакета")
        voiced = is_voiced(pcm)
        if not self.packets:
            if not voiced:
                self.previous_quiet = pcm
                return None
            if self.previous_quiet is not None:
                self.adapter.feed(self.previous_quiet)
                self.previous_quiet = None

        self.partial = self.adapter.feed(pcm)
        self.packets += 1
        self.voiced += voiced
        self.quiet = 0 if voiced else self.quiet + 1
        if self.packets >= MAX_PACKETS or self.quiet >= PAUSE_PACKETS:
            return self.finish()
        return None

    def finish(self) -> dict[str, str] | None:
        if not self.packets:
            return None
        result = self.adapter.finish() if self.voiced >= 2 else None
        self.partial = None
        self.adapter.reset()
        self.packets = self.voiced = self.quiet = 0
        return result
