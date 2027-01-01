"""Один прогретый процесс. Звуковой вход остаётся у сеанса пульта."""

import asyncio
from contextlib import suppress
from importlib.util import find_spec
import json
import os
from pathlib import Path
import subprocess
import sys

from fastapi import APIRouter, HTTPException, Request

from asr.models import MODELS
from backend.origin import permitted_origin


APP = Path(__file__).resolve().parents[1]
LOCAL = APP.parent / ".local"
router = APIRouter()


def paths(env=os.environ, language="ru"):
    if language == "en":
        speech = MODELS["en"]
        model = Path(env.get("EFIR_ASR_EN_MODEL_DIR", LOCAL / "models" / speech.folder)).resolve()
        if find_spec("sherpa_onnx") is None or not all((model / file.name).is_file() for file in speech.files):
            raise FileNotFoundError("Для English запустите app/asr/setup-english.ps1 из папки проекта.")
        return Path(sys.executable), model
    if language != "ru":
        raise ValueError("Unsupported speech language")
    python = Path(env.get("EFIR_ASR_PYTHON", LOCAL / "asr" / "venv" /
                          ("Scripts/python.exe" if os.name == "nt" else "bin/python"))).resolve()
    model = Path(env.get("EFIR_ASR_MODEL_DIR", LOCAL / "models" / "gigaam")).resolve()
    if not python.is_file() or not model.is_dir():
        raise FileNotFoundError("Подготовьте локальный GigaAM по инструкции стенда.")
    return python, model


async def launch(python, model, *, framed=True, language="ru"):
    return await asyncio.create_subprocess_exec(
        str(python), "-m", "asr.listen", "--model-dir", str(model), "--language", language,
        *(["--framed"] if framed else []),
        cwd=APP, stdin=asyncio.subprocess.PIPE, stdout=asyncio.subprocess.PIPE,
        creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
    )


async def stop_process(process):
    if process.stdin is not None:
        process.stdin.close()
    if process.returncode is None:
        with suppress(ProcessLookupError):
            process.kill()
    await process.communicate()


class VoiceEngine:
    def __init__(self):
        self.lock = asyncio.Lock()
        self.standby = None
        self.language = None

    async def reuse(self, language):
        if self.standby is not None:
            if self.language == language and self.standby.returncode is None:
                return True
            await stop_process(self.standby)
            self.standby = None
        return False

    async def warm(self, active, language="ru"):
        async with self.lock:
            if active.locked() or await self.reuse(language):
                return
            worker = await launch(*paths(language=language), language=language)
            try:
                async with asyncio.timeout(90):
                    while line := await worker.stdout.readline():
                        if json.loads(line)["type"] == "ready":
                            self.language = language
                            self.standby = worker
                            return
                    raise RuntimeError("Процесс распознавания остановился при запуске")
            finally:
                if self.standby is not worker:
                    await stop_process(worker)

    async def take(self, language="ru"):
        async with self.lock:
            if await self.reuse(language):
                worker, self.standby = self.standby, None
                return worker, True
            return await launch(*paths(language=language), language=language), False

    async def close(self):
        async with self.lock:
            if self.standby:
                await stop_process(self.standby)
                self.standby = None


@router.post("/api/voice/warmup")
async def warmup(request: Request, language: str = "ru"):
    if not permitted_origin(request.headers):
        raise HTTPException(403, "Запуск доступен из локального пульта")
    if language not in ("ru", "en"):
        raise HTTPException(400, "Неизвестный язык речи")
    state = request.app.state
    try:
        await state.engine.warm(state.voice, language)
    except (OSError, RuntimeError, TimeoutError, ValueError) as error:
        raise HTTPException(503, "Не удалось прогреть модель речи. Проверьте локальную установку.") from error
    return {"ready": True}
