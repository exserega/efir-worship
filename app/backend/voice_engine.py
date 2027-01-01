"""Один прогретый процесс. Звуковой вход остаётся у сеанса пульта."""

import asyncio
from contextlib import suppress
import json
import os
from pathlib import Path
import subprocess

from fastapi import APIRouter, HTTPException, Request

from backend.origin import permitted_origin


APP = Path(__file__).resolve().parents[1]
LOCAL = APP.parent / ".local"
router = APIRouter()


def paths(env=os.environ, language="ru"):
    if language == "en":
        executable = "Scripts/python.exe" if os.name == "nt" else "bin/python"
        python = Path(env.get("EFIR_ASR_EN_PYTHON", LOCAL / "asr-en" / executable)).resolve()
        model = Path(env.get("EFIR_ASR_EN_MODEL_DIR", LOCAL / "models" / "zipformer-en")).resolve()
        files = ("tokens.txt", "encoder.onnx", "decoder.onnx", "joiner.onnx")
        if not python.is_file() or not all((model / name).is_file() for name in files):
            raise FileNotFoundError("Для English запустите app/asr/setup-english.ps1 из папки проекта.")
        return python, model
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
