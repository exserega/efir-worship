"""Локальный обмен с агентом. Один читатель статуса, отдельная от ASR очередь звука."""

import asyncio
from base64 import b64encode
from contextlib import suppress
import json
import os
import subprocess
import time

from backend.audio_hub import AudioHub
from .models import Start, Usage
from .profile import APP, Profile


class AgentError(RuntimeError):
    pass


async def launch(profile: Profile):
    env = os.environ.copy()
    for key, value in profile.credentials.items():
        env.setdefault(key, value)
    for key in ("GOOGLE_API_KEY", "GEMINI_API_KEY"):
        env.pop(key, None)
    return await asyncio.create_subprocess_exec(
        str(profile.python), "-X", "utf8", "-u", "-m", "translator", cwd=APP, env=env,
        stdin=asyncio.subprocess.PIPE, stdout=asyncio.subprocess.PIPE,
        stderr=asyncio.subprocess.DEVNULL, limit=16384,
        creationflags=subprocess.CREATE_NO_WINDOW if os.name == "nt" else 0,
    )


class Bridge:
    def __init__(self, profile: Profile, audio: AudioHub, start: Start):
        self.profile, self.audio, self.start = profile, audio, start
        self.stop = asyncio.Event()
        self.ready = False
        self.usage = Usage()
        self.sending = False
        self.silent = False
        self._process = None
        self._pump = None
        self._finished = False
        self.warning = ""

    async def _write(self, data):
        writer = self._process.stdin
        writer.write(json.dumps(data, ensure_ascii=False).encode("utf8") + b"\n")
        async with asyncio.timeout(2):
            await writer.drain()

    async def _read(self):
        line = await self._process.stdout.readline()
        if not line:
            raise AgentError("Агент перевода отключился. Проверьте установку и повторите запуск.")
        event = json.loads(line)
        if not isinstance(event, dict):
            raise AgentError("Агент вернул неверный ответ.")
        return event

    async def _send_audio(self):
        async with self.audio.subscribe(named=self.start.named, channel=self.start.channel) as sub:
            self.sending = True
            last_signal = time.monotonic()
            while not self.stop.is_set():
                packet = await sub.read()
                if self.stop.is_set():
                    break
                if sub.dropped:
                    raise AgentError("Перевод не успевает за звуком. Проверьте нагрузку.")
                if self.audio.level is not None and self.audio.level > -72:
                    last_signal = time.monotonic()
                self.silent = time.monotonic() - last_signal > 5
                await self._write({"pcm": b64encode(packet).decode("ascii")})

    async def _release_audio(self):
        if self._pump:
            pump, self._pump = self._pump, None
            pump.cancel()
            await asyncio.gather(pump, return_exceptions=True)
        self.sending = self.silent = False

    async def _update(self, event):
        kind = event.get("type")
        if kind == "error":
            raise AgentError(event["message"])
        if kind == "ready" and not self.ready:
            if event["url"].rstrip("/") != self.profile.url.rstrip("/"):
                raise AgentError("Адрес слушателей не совпал с профилем Agape.")
            self.ready = True
        elif kind == "status" and self.ready:
            usage = Usage.model_validate(event)
            if not set(usage.active + ([usage.direct] if usage.direct else [])) <= set(self.start.langs):
                raise AgentError("Сервер запросил язык вне списка.")
            self.usage = usage
            if usage.active or usage.direct:
                if self._pump is None:
                    self._pump = asyncio.create_task(self._send_audio())
            else:
                await self._release_audio()
        elif kind == "stopped":
            self._finished = True
            raise AgentError(event.get("warning") or "Сеанс перевода завершён агентом.")
        else:
            raise AgentError("Несовместимый ответ агента перевода.")

    async def _stream(self):
        cfg = self.profile
        await self._write({
            "api_base_url": cfg.api, "listen_url": cfg.url, "admin_key": cfg.admin_key,
            "project": cfg.project, "location": cfg.location, "model": cfg.model,
            "source": self.start.source, "langs": self.start.langs, "title": "Эфир",
            "allow_insecure": self.start.allow_insecure,
        })
        stopped = asyncio.create_task(self.stop.wait())
        pending = None
        try:
            while not self.stop.is_set():
                pending = asyncio.create_task(self._read())
                tasks = [pending, stopped] + ([self._pump] if self._pump else [])
                done, _ = await asyncio.wait(
                    tasks, timeout=12 if self.ready else 45, return_when=asyncio.FIRST_COMPLETED)
                if stopped in done:
                    return
                if self._pump in done:
                    self._pump.result()
                if pending not in done:
                    raise AgentError("Нет ответа агента перевода. Передача остановлена.")
                await self._update(pending.result())
        finally:
            for task in (stopped, pending):
                if task:
                    task.cancel()
                    await asyncio.gather(task, return_exceptions=True)
            await self._release_audio()

    async def _shutdown(self):
        process = self._process
        try:
            async with asyncio.timeout(10):
                if not self._finished:
                    with suppress(OSError):
                        await self._write({"stop": True})
                    process.stdin.close()
                    while True:
                        event = await self._read()
                        if event.get("type") == "stopped":
                            self.warning = event.get("warning", "")
                            break
                await process.wait()
        except (AgentError, ValueError, OSError, TimeoutError):
            self.warning = "Локально остановлено. Завершение на сервере не подтверждено."
        finally:
            if process.returncode is None:
                with suppress(ProcessLookupError):
                    process.kill()
                await process.wait()

    async def run(self):
        # Проверка устройства до создания удалённой сессии. После неё вход открывается по спросу.
        async def check():
            async with self.audio.subscribe(named=self.start.named, channel=self.start.channel) as sub:
                await sub.read()

        probe, cancel = asyncio.create_task(check()), asyncio.create_task(self.stop.wait())
        try:
            await asyncio.wait([probe, cancel], return_when=asyncio.FIRST_COMPLETED)
            if self.stop.is_set():
                return
            probe.result()
        finally:
            probe.cancel()
            cancel.cancel()
            await asyncio.gather(probe, cancel, return_exceptions=True)
        self._process = await launch(self.profile)
        try:
            if not self.stop.is_set():
                await self._stream()
        finally:
            self.stop.set()
            await self._shutdown()
