"""Жизненный цикл перевода независим от программы и её журнала команд."""

import asyncio
from collections import OrderedDict
import logging
import time

from backend.audio_hub import AudioHub, AudioInputError
from .bridge import AgentError, Bridge
from .models import Control, Input, Start, Status, Stop, Usage
from .profile import Profile

logger = logging.getLogger(__name__)
DISCONNECT_GRACE = 20


class TranslationConflict(ValueError):
    pass


class TranslationService:
    def __init__(self, audio: AudioHub, profile: Profile):
        self.audio, self.profile = audio, profile
        self.generation = self.revision = self.clients = 0
        self._previous = None
        self._orphan = None
        self._history = OrderedDict()
        self._probe = self._task = None
        self.run: Bridge | None = None
        self.started = None
        self.input_error = self.message = ""
        self.failed = False

    def connect(self):
        self.clients += 1
        if self._orphan:
            self._orphan.cancel()
            self._orphan = None

    def disconnect(self):
        self.clients -= 1
        if not self.clients and self.run:
            self._orphan = asyncio.get_running_loop().call_later(DISCONNECT_GRACE, self._abandon)

    def _abandon(self):
        if not self.clients and self.run:
            self.message = "Перевод остановлен после потери связи с пультом."
            self.run.stop.set()

    def _phase(self):
        if not self.run:
            return "error" if self.failed else "off"
        if self.run.stop.is_set():
            return "stopping"
        if not self.run.ready:
            return "connecting"
        if not (self.run.usage.pending or self.run.usage.active or self.run.usage.direct):
            return "waiting"
        if self.run.sending and self.run.usage.receiving:
            return "running"
        return "opening"

    def snapshot(self) -> Status:
        profile, run = self.profile, self.run
        named, channel = self.audio.source or ((run.start.named, run.start.channel) if run else (None, None))
        usage = run.usage if run else Usage()
        status = Status(
            epoch=profile.id, revision=self.revision, generation=self.generation,
            run_id=run.start.id if run else None, phase=self._phase(), started=self.started,
            source=run.start.source if run else profile.source, langs=run.start.langs if run else profile.langs,
            url=profile.url, api=profile.api, project=profile.project, location=profile.location,
            model=profile.model, insecure=profile.insecure, issue=profile.issue,
            named=named, channel=channel, level=self.audio.level,
            probing=self._probe is not None, input_error=self.input_error, message=self.message,
            **usage.model_dump(),
        )
        if run and run.silent and not status.warning:
            status.warning = "Нет сигнала Dante. Проверьте канал и подписку."
        if self._previous != status:
            self.revision += 1
            status.revision = self.revision
            self._previous = status
        return status

    def apply(self, request: Control):
        if str(request.epoch) != self.profile.id:
            raise TranslationConflict("Сервер перезапущен. Обновите панель перевода.")
        if request.id in self._history:
            if self._history[request.id] != request:
                raise TranslationConflict("Идентификатор команды уже использован.")
            return self.snapshot()
        if isinstance(request, Start):
            if request.generation != self.generation or self.run:
                raise TranslationConflict("Состояние перевода изменилось.")
            if not self.clients:
                raise TranslationConflict("Восстановите связь с пультом перед запуском.")
            if self.profile.issue:
                raise TranslationConflict(self.profile.issue)
            if self.profile.insecure and not request.allow_insecure:
                raise TranslationConflict("Подтвердите использование HTTP в профиле Agape.")
            if self.audio.source and self.audio.source != (request.named, request.channel):
                raise TranslationConflict("Выберите работающий вход и канал Dante.")
            self.generation += 1
            self.failed = False
            self.message = self.input_error = ""
            self.started = int(time.time())
            self.run = Bridge(self.profile, self.audio, request)
            self._task = asyncio.create_task(self._run(self.run))
        elif isinstance(request, Stop):
            if not self.run or self.run.start.id != request.run_id:
                raise TranslationConflict("Этот сеанс уже завершён.")
            self.run.stop.set()
        elif isinstance(request, Input):
            if self._probe:
                raise TranslationConflict("Уже идёт проверка входа.")
            self.input_error = ""
            self._probe = asyncio.create_task(self._measure(request))
        self._history[request.id] = request
        if len(self._history) > 256:
            self._history.popitem(last=False)
        return self.snapshot()

    async def _run(self, bridge: Bridge):
        try:
            await bridge.run()
        except (AgentError, AudioInputError) as exc:
            self.failed = True
            self.message = str(exc)
        except Exception as exc:
            logger.warning("Ошибка процесса перевода (%s)", type(exc).__name__)
            self.failed = True
            self.message = "Сбой агента перевода. Проверьте установку и подключение."
        finally:
            if bridge.warning:
                self.message = " ".join(filter(None, [self.message, bridge.warning]))
            self.run = self._task = self.started = None

    async def _measure(self, request: Input):
        try:
            async with self.audio.subscribe(named=request.named, channel=request.channel) as sub:
                end = time.monotonic() + 10
                while time.monotonic() < end:
                    await sub.read()
        except AudioInputError as exc:
            self.input_error = str(exc)
        finally:
            self._probe = None

    async def close(self):
        if self._orphan:
            self._orphan.cancel()
        if self._probe:
            self._probe.cancel()
            await asyncio.gather(self._probe, return_exceptions=True)
        if self.run:
            self.run.stop.set()
            await self._task
