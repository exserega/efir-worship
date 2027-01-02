from array import array
from collections import deque
from math import sqrt
import sys


SAMPLE_RATE = 16_000
PACKET_MS = 160
PACKET_BYTES = SAMPLE_RATE * PACKET_MS // 1000 * 2
PAUSE_PACKETS = 4
MAX_PACKETS = 125
VOICE_FLOOR = 180  # PCM int16 RMS, пилотный профиль для чистого входа.
# Вентиляция или проектор бывают громче этого порога. Их уровень — самый тихий пакет за последние восемь секунд.
NOISE_PACKETS = 50
NOISE_KNOWN = 19  # За первые три секунды о шуме судить рано.
ABOVE_NOISE = 1.5  # Во столько раз громче шума должна быть речь.


def loudness(pcm: bytes) -> float:
    samples = array("h", pcm)
    if sys.byteorder == "big":
        samples.byteswap()
    return sqrt(sum(s * s for s in samples) / len(samples))


def is_voiced(pcm: bytes) -> bool:
    return loudness(pcm) >= VOICE_FLOOR


class Utterance:
    """Завершает декодирование по паузе, сохраняя открытым аудиоканал."""

    def __init__(self, adapter):
        self.adapter = adapter
        self.partial = None
        self.before = deque(maxlen=2)  # Тихое начало слова, которое звучит до порога.
        self.levels = deque(maxlen=NOISE_PACKETS)
        self.packets = self.voiced = self.quiet = 0
        self.loudest = 0.0

    def feed(self, pcm: bytes) -> dict[str, str] | None:
        if len(pcm) != PACKET_BYTES:
            raise ValueError("Неверный размер аудиопакета")
        level = loudness(pcm)
        self.levels.append(level)
        noise = min(self.levels) if len(self.levels) >= NOISE_KNOWN else 0.0
        if self.packets and self.loudest < ABOVE_NOISE * noise:
            self.close()  # Всё это время шумела только вентиляция.
        if not self.packets:
            if level < max(VOICE_FLOOR, ABOVE_NOISE * noise):
                self.before.append(pcm)
                return None
            while self.before:
                self.adapter.feed(self.before.popleft())

        self.partial = self.adapter.feed(pcm)
        self.packets += 1
        self.voiced += level >= VOICE_FLOOR
        self.loudest = max(self.loudest, level)
        # Пауза в шумном зале близка к шуму и заметно тише голоса. Ровная музыка паузой не считается.
        pause = level < VOICE_FLOOR or level < 2 * noise and level < self.loudest / 3
        self.quiet = self.quiet + 1 if pause else 0
        if self.packets >= MAX_PACKETS or self.quiet >= PAUSE_PACKETS:
            return self.finish()
        return None

    def finish(self) -> dict[str, str] | None:
        if not self.packets:
            return None
        result = self.adapter.finish() if self.voiced >= 2 else None
        self.close()
        return result

    def close(self):
        self.partial = None
        self.adapter.reset()
        self.packets = self.voiced = self.quiet = 0
        self.loudest = 0.0
