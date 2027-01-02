"""Управляет одним лениво загружаемым локальным поисковым процессом."""

import asyncio
from contextlib import suppress
import json
import os
from pathlib import Path
import subprocess

from backend.voice_suggestions import VoiceSuggestions
from scripture.resolve import interpret


APP = Path(__file__).resolve().parents[1]
LOCAL = APP.parent / ".local"


class SearchUnavailable(Exception):
    pass


class SemanticSearch:
    def __init__(self, database: Path):
        self.database = database.resolve()
        root = Path(os.environ["LOCALAPPDATA"]) / "Efir" if os.getenv("LOCALAPPDATA") else LOCAL
        executable = root / "semantic-cpu" / ("Scripts/python.exe" if os.name == "nt" else "bin/python")
        self.python = Path(os.getenv("EFIR_SEMANTIC_PYTHON", executable)).resolve()
        self.models = Path(os.getenv("EFIR_SEMANTIC_MODELS", LOCAL / "models")).resolve()
        self.lock = asyncio.Lock()
        self.worker = None
        self.generation = 0

    def installed(self) -> bool:
        return self.python.is_file() and (self.models / "USER2-small").is_dir()

    async def _start(self):
        if not self.installed():
            raise SearchUnavailable("Установите локальный поиск USER2. Поиск по словам доступен.")
        env = dict(os.environ, HF_HUB_OFFLINE="1", HF_HUB_DISABLE_TELEMETRY="1",
                   TOKENIZERS_PARALLELISM="false", OMP_NUM_THREADS="4", OPENBLAS_NUM_THREADS="2")
        return await asyncio.create_subprocess_exec(
            str(self.python), "-m", "semantic.worker", str(self.database), str(self.models),
            cwd=APP, env=env, creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
            stdin=asyncio.subprocess.PIPE, stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.DEVNULL,
        )

    async def _stop(self):
        worker, self.worker = self.worker, None
        if worker:
            worker.stdin.close()
            if worker.returncode is None:
                with suppress(ProcessLookupError):
                    worker.kill()
            await worker.wait()

    async def invalidate(self):
        self.generation += 1
        async with self.lock:
            await self._stop()

    async def references(self, text, translation):
        if self.lock.locked():
            raise SearchUnavailable("Предыдущий поиск ещё идёт. Повторите через несколько секунд.")
        generation = self.generation
        async with self.lock:
            try:
                cold = self.worker is None or self.worker.returncode is not None
                async with asyncio.timeout(60 if cold else 8):
                    if cold:
                        self.worker = await self._start()
                    message = json.dumps(dict(text=text, translation=translation))
                    self.worker.stdin.write(message.encode() + b"\n")
                    await self.worker.stdin.drain()
                    response = json.loads(await self.worker.stdout.readline())
                if generation != self.generation:
                    raise SearchUnavailable("Переводы изменились. Повторите поиск.")
                if isinstance(response, dict) and response.get("error") == "index":
                    raise SearchUnavailable("Для этих переводов нужно собрать индекс USER2.")
                refs = response.get("refs") if isinstance(response, dict) else None
                if not isinstance(refs, list) or len(refs) > 3 or not all(isinstance(r, str) for r in refs):
                    raise ValueError("Неверный ответ модели")
                return refs
            except (asyncio.CancelledError, SearchUnavailable):
                await self._stop()
                raise
            except (OSError, ValueError, RuntimeError, NotImplementedError) as error:
                await self._stop()
                raise SearchUnavailable("Поиск по смыслу недоступен. Повторите или найдите стих вручную.") from error


async def suggestions(store, search, text, translation):
    versions = store.translations()
    if not versions:
        raise SearchUnavailable("Сначала импортируйте перевод Библии.")
    if translation is not None and translation not in versions:
        raise SearchUnavailable("Выбранный перевод недоступен.")
    decision = interpret(text)
    if decision.expected_action == "dismiss":
        return []
    if decision.addresses:
        # Не заменяем отсутствующий адрес тематически близким стихом.
        voice = VoiceSuggestions(store)
        return [dict(reference=address.reference, verses=verses, evidence="exact", intent=decision.intent)
                for address in decision.addresses[:3] if (verses := voice.verses(address, translation))]
    refs = await search.references(text, translation)
    return [dict(reference=ref, verses=verses, evidence="semantic", intent="quote")
            for ref in dict.fromkeys(refs) if (verses := store.exact_verses(ref, translation))]
