"""Один приёмник Dante Via для независимых потребителей локального звука."""

import asyncio
from contextlib import asynccontextmanager
import logging
import math
from pathlib import Path

from asr.utterance import PACKET_BYTES
from backend.dante_audio import open_dante_audio


logger = logging.getLogger(__name__)


class AudioInputError(RuntimeError):
    """Сообщение оператору без подробностей запуска процесса."""


class AudioSubscription:
    def __init__(self):
        self._queue: asyncio.Queue[bytes | None] = asyncio.Queue(maxsize=4)
        self._started = asyncio.Event()
        self._error = ""
        self.dropped = 0

    def push(self, packet: bytes):
        if self._queue.full():
            # Чужой медленный приёмник не должен задерживать чтение Dante.
            self._queue.get_nowait()
            self.dropped += 1
        self._queue.put_nowait(packet)
        self._started.set()

    def finish(self, reason: str):
        if self._error:
            return
        self._error = reason
        while not self._queue.empty():
            self._queue.get_nowait()
        self._queue.put_nowait(None)
        self._started.set()

    async def wait_started(self):
        await self._started.wait()
        if self._error:
            raise AudioInputError(self._error)

    async def read(self) -> bytes:
        if self._error:
            raise AudioInputError(self._error)
        packet = await self._queue.get()
        if packet is None:
            raise AudioInputError(self._error)
        return packet


def dbfs(packet: bytes) -> int:
    samples = memoryview(packet).cast("h")
    power = sum(s * s for s in samples) / len(samples) / 32768**2
    return round(10 * math.log10(max(1e-9, power)))


class AudioHub:
    def __init__(self, app: Path):
        self._app = app
        self._lock = asyncio.Lock()
        self._closed = False
        self._subscribers: set[AudioSubscription] = set()
        self._task: asyncio.Task | None = None
        self.source: tuple[bool, int] | None = None
        self.level: int | None = None

    @asynccontextmanager
    async def subscribe(self, *, named: bool, channel: int):
        if channel not in (0, 1):
            raise AudioInputError("Выберите левый или правый канал Dante.")
        consumer = AudioSubscription()
        async with self._lock:
            if self._closed:
                raise AudioInputError("Захват звука завершён.")
            if self.source and self.source != (named, channel):
                endpoint = "Efir.Audio" if self.source[0] else "Python"
                side = "правый" if self.source[1] else "левый"
                raise AudioInputError(f"Dante уже используется. Выберите {endpoint}, {side} канал.")
            self._subscribers.add(consumer)
            if self._task is None:
                self.source = (named, channel)
                self._task = asyncio.create_task(self._capture(named, channel))
        try:
            # Отмена одной заявки на старте оставляет остальным их захват.
            await consumer.wait_started()
            yield consumer
        finally:
            async with self._lock:
                self._subscribers.discard(consumer)
                consumer.finish("Чтение Dante остановлено.")
                if not self._subscribers:
                    await self._stop()

    async def _capture(self, named: bool, channel: int):
        reason = "Захват Dante остановлен."
        try:
            async with open_dante_audio(self._app, named=named, channel=channel) as reader:
                timeout = 8
                while True:
                    async with asyncio.timeout(timeout):
                        packet = await reader.readexactly(PACKET_BYTES)
                    timeout = 5
                    self.level = dbfs(packet)
                    for consumer in self._subscribers:
                        consumer.push(packet)
        except Exception as error:
            logger.warning("Сбой входа Dante Via Receive (%s)", type(error).__name__)
            if self.level is None:
                reason = "Не удалось открыть Dante Via Receive в Windows. Проверьте вход и повторите запуск."
            else:
                reason = "Потеряна связь с Dante Via Receive. Проверьте устройство и повторите запуск."
        finally:
            self._finish(reason)

    def _finish(self, reason: str):
        for consumer in self._subscribers:
            consumer.finish(reason)
        self._subscribers.clear()
        self.source = None
        self.level = None
        self._task = None

    async def _stop(self):
        if self._task is not None:
            self._task.cancel()
            await asyncio.gather(self._task, return_exceptions=True)
            # При отмене ещё не начатой задачи её finally не выполняется.
            if self._task is not None:
                self._finish("Захват Dante остановлен.")

    async def close(self):
        async with self._lock:
            self._closed = True
            await self._stop()
