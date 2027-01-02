import asyncio
from contextlib import AsyncExitStack, suppress
import json
import logging
import os

from fastapi import WebSocket, WebSocketDisconnect

from asr.models import MODELS
from asr.utterance import PACKET_BYTES
from backend.audio_hub import AudioInputError, AudioSubscription, dbfs
from backend.voice_suggestions import VoiceSuggestions
from backend.voice_engine import launch, model_folder, stop_process
from scripture.numbers import spelled


logger = logging.getLogger(__name__)
STARTUP_SECONDS = 90


class VoiceTimeout(TimeoutError):
    """Этап работы известен, можно подсказать оператору причину."""


async def write_audio(pipe, packet):
    pipe.write(packet)
    try:
        await asyncio.wait_for(pipe.drain(), timeout=5)
    except TimeoutError as exc:
        raise VoiceTimeout("Распознавание не успевает обработать звук. Проверьте нагрузку на процессор и повторите запуск.") from exc


class VoiceRoute:
    def __init__(self, mode):
        self.mode = mode if mode in ("auto", "songs") else "scripture"
        self.resets = 0

    async def switch(self, mode, pipe):
        if mode in ("auto", "songs", "scripture") and mode != self.mode:
            self.mode = mode
            self.resets += 1
            await write_audio(pipe, b"R")


async def receive_audio(socket, pipe, ready, suggestions, *, native=False, route=None):
    frames = 0
    while True:
        message = await socket.receive()
        if message["type"] == "websocket.disconnect":
            return False
        if message.get("text") == "finish":
            return True
        text = message.get("text")
        if ready.is_set() and text and len(text) <= 12000:
            settings = json.loads(text)
            if isinstance(settings, dict) and settings.get("type") == "settings":
                reference, translation = settings.get("active"), settings.get("translation")
                version, body = settings.get("activeTranslation"), settings.get("activeText")
                context = settings.get("context")
                optional = ((translation, 100), (version, 100), (body, 1600), (context, 64))
                if (isinstance(reference, str) and len(reference) <= 120 and
                        all(v is None or isinstance(v, str) and len(v) <= limit for v, limit in optional)):
                    suggestions.settings(reference, translation, active_translation=version,
                                         active_text=body, context=context)
                    if route:
                        await route.switch(settings.get("mode"), pipe)
                    continue
        pcm = message.get("bytes")
        if native or not ready.is_set() or pcm is None or len(pcm) != PACKET_BYTES:
            raise ValueError("Некорректный аудиопакет. Запустите микрофон снова.")
        if route and frames % 3 == 0:
            await socket.send_json({"type": "level", "dbfs": dbfs(pcm)})
        frames += 1
        await write_audio(pipe, b"A" + pcm if route else pcm)


async def relay_results(socket, pipe, ready, suggestions, *, native=False, route=None):
    transcript = socket.query_params.get("transcript") == "1"
    deadline = asyncio.get_running_loop().time() + STARTUP_SECONDS
    while True:
        try:
            async with asyncio.timeout_at(None if ready.is_set() else deadline):
                line = await pipe.readline()
        except TimeoutError as exc:
            raise VoiceTimeout("Модуль распознавания не запустился за 90 с. Проверьте нагрузку на процессор и повторите запуск.") from exc
        if not line:
            return
        event = json.loads(line)
        if native and event["type"] == "ack":
            continue
        if event["type"] == "reset":
            if route:
                route.resets -= 1
            continue
        if event["type"] in ("partial", "segment"):
            if route and route.resets:
                continue
            if route and route.mode != "scripture":
                heads = event["heads"]
                text = (heads.get("raw", "").strip() or heads.get("e2e", "").strip())[-1600:]
                if not suggestions.english:
                    text = spelled(text)
                await socket.send_json({"type": "lyrics", "text": text, "context": suggestions.context,
                                        "final": event["type"] == "segment"})
            if event["type"] == "partial" or route and (route.resets or route.mode == "songs"):
                continue
        if event["type"] == "segment":
            heads = event["heads"]
            matches = suggestions.segment(heads)
            context = suggestions.context
            if transcript:
                text = (heads.get("e2e", "").strip() or heads.get("raw", "").strip())[:1600]
                if text:
                    await socket.send_json({"type": "transcript", "text": text, "command": suggestions.is_command,
                                            "context": context})
            if matches is None:
                continue
            event = {"type": "suggestions", "matches": matches, "context": context,
                     "notice": suggestions.notice}
        elif event["type"] == "ready":
            ready.set()
            event["translations"] = suggestions.store.translations()
        await socket.send_json(event)


async def relay_dante_audio(reader: AudioSubscription, pipe, ready, socket, *, framed=False):
    next_meter = 0
    dropped = 0
    while True:
        packet = await reader.read()
        if not ready.is_set():
            dropped = reader.dropped
            continue
        if reader.dropped != dropped:
            # У декодера нет команды сброса посреди фразы. Не склеиваем речь через разрыв.
            raise VoiceTimeout("Распознавание не успевает за звуком. Проверьте нагрузку и запустите микрофон снова.")
        now = asyncio.get_running_loop().time()
        if now >= next_meter:
            await socket.send_json({"type": "level", "dbfs": socket.app.state.audio.level})
            next_meter = now + 0.45
        await write_audio(pipe, b"A" + packet if framed else packet)


async def session(socket, worker, capture=None, *, framed=False, warmed=False):
    ready = asyncio.Event()
    suggestions = VoiceSuggestions(socket.app.state.store, socket.query_params.get("language", "ru"))
    native = capture is not None
    route = VoiceRoute(socket.query_params.get("mode")) if framed else None
    if warmed:
        await socket.send_json({"type": "ready", "translations": suggestions.store.translations()})
        ready.set()
    receive = asyncio.create_task(receive_audio(socket, worker.stdin, ready, suggestions, native=native, route=route))
    relay = asyncio.create_task(relay_results(socket, worker.stdout, ready, suggestions, native=native, route=route))
    tasks = [receive, relay]
    dante = None
    if native:
        dante = asyncio.create_task(relay_dante_audio(capture, worker.stdin, ready, socket, framed=framed))
        tasks.append(dante)
    try:
        done, _ = await asyncio.wait(tasks, return_when=asyncio.FIRST_COMPLETED)
        if receive in done:
            if receive.result():
                if dante is not None:
                    dante.cancel()
                    await asyncio.gather(dante, return_exceptions=True)
                worker.stdin.close()
                await asyncio.wait_for(relay, timeout=8)
                if await worker.wait():
                    raise RuntimeError("Ошибка завершения процесса распознавания.")
            return
        if dante in done:
            dante.result()
        relay.result()
        raise RuntimeError("Процесс распознавания остановился.")
    finally:
        for task in tasks:
            task.cancel()
        await asyncio.gather(*tasks, return_exceptions=True)


async def subscribe_voice(socket, stack):
    channel = socket.query_params.get("channel", "0")
    if channel not in ("0", "1"):
        raise AudioInputError("Неизвестный канал Dante.")
    subscription = socket.app.state.audio.subscribe(
        named=socket.query_params.get("endpoint") == "efir", channel=int(channel))
    # Вкладка может закрыться до первого пакета, когда процесс ещё не запущен.
    opening = asyncio.create_task(stack.enter_async_context(subscription))
    receive = asyncio.create_task(socket.receive())
    try:
        await asyncio.wait((opening, receive), return_when=asyncio.FIRST_COMPLETED)
    finally:
        for task in (opening, receive):
            if not task.done():
                task.cancel()
        await asyncio.gather(opening, receive, return_exceptions=True)
    if not receive.cancelled():
        message = receive.result()
        if message["type"] == "websocket.disconnect" or message.get("text") == "finish":
            raise WebSocketDisconnect()
        raise ValueError("Вход Dante ещё не готов.")
    return opening.result()


async def monitor_input(socket, stack):
    """Check the selected receiver without loading a recognition model."""
    reader = await subscribe_voice(socket, stack)

    async def levels():
        while True:
            packet = await reader.read()
            await socket.send_json({"type": "level", "dbfs": dbfs(packet)})

    tasks = [asyncio.create_task(levels()), asyncio.create_task(socket.receive())]
    try:
        done, _ = await asyncio.wait(tasks, timeout=10, return_when=asyncio.FIRST_COMPLETED)
        for task in done:
            task.result()
    finally:
        for task in tasks:
            task.cancel()
        await asyncio.gather(*tasks, return_exceptions=True)


async def voice_socket(socket: WebSocket):
    await socket.accept()
    worker = None
    capture = None
    lock = socket.app.state.voice
    if lock.locked():
        await socket.send_json({"type": "error", "message": "Микрофон уже используется другой вкладкой «Эфира»."})
        await socket.close()
        return
    async with lock, AsyncExitStack() as capture_stack:
        try:
            if socket.query_params.get("capture") == "meter":
                await monitor_input(socket, capture_stack)
                return
            engine = getattr(socket.app.state, "engine", None)
            try:
                language = socket.query_params.get("language", "ru")
                if language not in MODELS:
                    await socket.send_json({"type": "error", "message": "Неизвестный язык речи."})
                    return
                model = model_folder(language)
            except FileNotFoundError as error:
                await socket.send_json({"type": "error", "message": str(error)})
                return
            if socket.query_params.get("capture") == "dante":
                if os.name != "nt":
                    await socket.send_json({"type": "error", "message": "Нативный вход Dante Via доступен в Windows."})
                    return
                capture = await subscribe_voice(socket, capture_stack)
            if engine:
                worker, warmed = await engine.take(language)
            else:
                worker, warmed = await launch(model, framed=False), False
            await session(socket, worker, capture, framed=bool(engine), warmed=warmed)
        except (WebSocketDisconnect, ConnectionResetError):
            pass
        except (VoiceTimeout, AudioInputError) as error:
            logger.warning("%s", error)
            with suppress(WebSocketDisconnect, OSError, RuntimeError):
                await socket.send_json({"type": "error", "message": str(error)})
        except (OSError, RuntimeError, ValueError, TimeoutError, NotImplementedError, asyncio.IncompleteReadError):
            logger.warning("Сеанс распознавания завершился с ошибкой", exc_info=True)
            with suppress(WebSocketDisconnect, OSError):
                await socket.send_json({"type": "error", "message": "Связь с распознаванием прервалась. Запустите микрофон снова."})
        finally:
            if worker is not None:
                await stop_process(worker)
            with suppress(WebSocketDisconnect, OSError, RuntimeError):
                await socket.close()
