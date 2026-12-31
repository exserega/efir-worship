"""Список песен и фоновое обновление локальной копии, без команд показа."""
import asyncio
from contextlib import closing
from hashlib import sha256
import json
import os
from pathlib import Path
import sqlite3
from typing import Literal

from fastapi import APIRouter, HTTPException, Request

from backend.origin import permitted_origin
from backend.phrases import PhrasesV1
from . import phrase_exchange
from .agape import fetch
from .families import fingerprint, read_groups
from .cache import latest_scope, read_cache, save_snapshot, source_index
from .contents import read_contents

router = APIRouter(prefix="/api/catalog")


def local_songs(path):
    rows = []
    with closing(sqlite3.connect(path.resolve().as_uri() + "?mode=ro", uri=True)) as db:
        for pid, title, raw, external in db.execute("""
            SELECT p.id,p.title,p.slides,s.external_id FROM active_presentations p
            LEFT JOIN song_links s ON s.presentation_id=p.id"""):
            text, display = [], []
            translated = []
            tracks = {}
            frames = json.loads(raw)
            section = None
            for slide in frames:
                if slide["kind"] != "song":
                    continue
                if slide.get("languages"):
                    words = slide["languages"]["phrase"]["texts"]
                    translated.append(set(words))
                    for code, value in words.items():
                        tracks.setdefault(code, []).append(value)
                layout = (slide.get("style") or {}).get("composition") or {}
                extra = [b["text"] for b in layout.get("additional", []) if b.get("text", "").strip()
                         and not b.get("field") and not b.get("hidden") and b.get("opacity") != 0]
                if not slide.get("languages"):
                    for pos, value in enumerate([slide["text"], *extra]):
                        if value.strip():
                            tracks.setdefault(f"box{pos}", []).append(value)
                if not slide["text"].strip() and not extra:
                    continue
                if section != slide["section"]:
                    section = slide["section"]
                    text.append("[" + section + "]")
                    display.append(text[-1])
                text.append(slide["text"])
                display.extend(dict.fromkeys([slide["text"], *extra]))
            if text:
                row = dict(id=pid, title=title, text="\n".join(text), imported=external is not None,
                           fingerprint=fingerprint(title, raw))
                shape = [{k:v for k,v in s.items() if k not in {"id","song_id","reprise"}} for s in frames]
                row["layout_key"] = sha256(json.dumps(shape, sort_keys=True).encode()).hexdigest()
                if translated:
                    codes = set.union(*translated)
                    row.update(languages=sorted(codes), incomplete=any(item != codes for item in translated))
                if translated or display != text:
                    row["search_texts"] = {code: "\n".join(lines) for code, lines in tracks.items()}
                if display != text:
                    row["slide_text"] = "\n".join(display)
                rows.append(row)
    return rows


class Catalog:
    def __init__(self, store, path):
        self.db = store.db
        self.library = store.library
        self.path = path
        self.version = -1
        self.local = []
        self.lock = asyncio.Lock()
        self.branch = os.getenv("EFIR_AGAPE_BRANCH", "").strip()
        self.project = os.getenv("EFIR_AGAPE_PROJECT", "").strip()
        self.profile = os.getenv("EFIR_AGAPE_CREDENTIALS")
        self.file = os.getenv("EFIR_AGAPE_FILE")
        self.configured = bool(self.branch and self.project and (self.file or self.profile))
        self.scope = (json.dumps([self.project, self.branch]) if self.project or self.branch
                      else latest_scope(self.db))
        self.library.agape_scope = self.scope
        self.error = False
        self.syncing = False
        self.worker = None
        self.changed = asyncio.Event()

    def start(self):
        if self.configured:
            self.worker = asyncio.create_task(self.poll())

    async def poll(self):
        while True:
            self.changed.clear()
            await self.sync()
            try:
                await asyncio.wait_for(self.changed.wait(), timeout=120 if self.error else 1800)
            except TimeoutError:
                pass

    async def sync(self):
        self.syncing = True
        try:
            index = {} if self.file else source_index(self.db, self.scope)
            snapshot = await asyncio.to_thread(fetch, Path(self.profile or ""), self.branch,
                                               self.project, Path(self.file) if self.file else None, index)
            save_snapshot(self.db, self.scope, self.branch, snapshot, index)
            self.error = False
        except Exception:
            # Ошибки SDK могут включать пути, идентификаторы и данные документов.
            self.error = True
        finally:
            self.syncing = False

    async def close(self):
        if self.worker:
            self.worker.cancel()
            await asyncio.gather(self.worker, return_exceptions=True)

    def last_sync(self) -> str | None:
        row = self.db.execute("SELECT synced_at FROM agape_sync WHERE scope=?", (self.scope,)).fetchone()
        return row[0] if row else None

    async def view(self):
        async with self.lock:
            version = self.library.content_version
            if version != self.version:
                self.local = await asyncio.to_thread(local_songs, self.path)
                self.version = version
            cache = read_cache(self.db, self.scope)
            groups = read_groups(self.db, self.scope, self.local, cache["songs"])
            return dict(local=self.local, **cache, groups=groups,
                        configured=self.configured, failed=self.error, syncing=self.syncing, generation=version)


@router.get("")
async def catalog(request: Request, since: str = "", generation: int = -1):
    source = request.app.state.catalog
    if since and generation == source.library.content_version and since == source.last_sync():
        return dict(unchanged=True, syncing=source.syncing, failed=source.error, configured=source.configured)
    return await source.view()


@router.get("/translations/{pid}")
async def translation_source(request: Request, pid: str):
    catalog = request.app.state.catalog
    song = phrase_exchange.source_for(catalog, pid)
    if not song:
        return {"writable": False}
    return dict(writable=phrase_exchange.enabled(catalog), songId=song.id, text=song.text,
                sourceHash=sha256(song.text.encode()).hexdigest(), stale=song.stale_phrases,
                revision=song.phrasesV1.revision if song.phrasesV1 else 0,
                phrases=song.phrasesV1.phrases if song.phrasesV1 and not song.stale_phrases else [])


@router.post("/translations/{pid}")
async def send_translation(request: Request, pid: str, body: PhrasesV1):
    if not permitted_origin(request.headers):
        raise HTTPException(403, "Отправка доступна с локального пульта")
    catalog = request.app.state.catalog
    song = phrase_exchange.source_for(catalog, pid)
    if not song or not phrase_exchange.enabled(catalog):
        raise HTTPException(403, "Нужны прямая связь с песней и отдельный тестовый профиль.")
    try:
        result = await asyncio.to_thread(phrase_exchange.send, catalog, song, body)
    except Exception:
        raise HTTPException(409, "Отправка не подтверждена. Проверьте версию, права и подключение.") from None
    catalog.changed.set()
    return result


@router.get("/contents")
async def catalog_contents(request: Request, kind: Literal["plans", "presentations"]) -> dict[str, list[str]]:
    return await asyncio.to_thread(read_contents, request.app.state.catalog.path, kind)


@router.get("/status")
async def catalog_status(request: Request):
    source = request.app.state.catalog
    return dict(configured=source.configured, syncing=source.syncing, failed=source.error,
                synced_at=source.last_sync())


@router.post("/refresh")
async def refresh(request: Request):
    if not permitted_origin(request.headers):
        raise HTTPException(403, "Обновление доступно из локальной консоли")
    catalog = request.app.state.catalog
    if not catalog.configured:
        raise HTTPException(409, "Для обновления подключите профиль Agape.")
    if not catalog.syncing:
        catalog.changed.set()
    return {"requested": True}
