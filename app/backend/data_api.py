"""Сведения о локальной базе, разовая копия и показ в Проводнике."""

import asyncio
from datetime import datetime
import os
from pathlib import Path
import sqlite3
import subprocess
from typing import Literal

from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel

from backend.database_backup import backup as save_copy, backups_of
from backend.origin import permitted_origin
from backend.store import Store

router = APIRouter(prefix="/api/data")


class Place(BaseModel):
    path: str
    bytes: int


class DataInfo(BaseModel):
    database: Place
    media: Place
    backups: str
    last_backup: datetime | None = None


def backup_folder(store: Store) -> Path:
    return backups_of(store.path)


def folder_size(path: Path) -> int:
    total = 0
    for root, _, files in os.walk(path):
        for name in files:
            try:
                total += (Path(root) / name).stat().st_size
            except OSError:
                pass
    return total


def last_backup(folder: Path) -> datetime | None:
    """Время самой новой копии базы или None, если копий ещё нет."""
    try:
        times = [item.stat().st_mtime for item in folder.glob("*.sqlite3") if item.is_file()]
    except OSError:
        return None
    return datetime.fromtimestamp(max(times)).astimezone() if times else None


def describe(store: Store) -> DataInfo:
    database = store.path
    size = database.stat().st_size
    try:
        size += Path(f"{database}-wal").stat().st_size
    except FileNotFoundError:
        pass
    media = store.media.directory
    return DataInfo(database=Place(path=str(database), bytes=size),
                    media=Place(path=str(media), bytes=folder_size(media)),
                    backups=str(backup_folder(store)),
                    last_backup=last_backup(backup_folder(store)))


def backup(database: Path, folder: Path, now: datetime) -> Place:
    target = save_copy(database, folder, now)
    return Place(path=str(target), bytes=target.stat().st_size)


def require_local_origin(request: Request):
    if not request.headers.get("origin") or not permitted_origin(request.headers):
        raise HTTPException(403, "Доступно из локального пульта")


@router.get("")
async def info(request: Request) -> DataInfo:
    return await asyncio.to_thread(describe, request.app.state.store)


@router.post("/backup")
async def make_backup(request: Request) -> Place:
    require_local_origin(request)
    store = request.app.state.store
    try:
        return await asyncio.to_thread(backup, store.path, backup_folder(store), datetime.now())
    except (OSError, sqlite3.Error) as error:
        raise HTTPException(507, "Не удалось создать копию. Проверьте место на диске.") from error


@router.post("/reveal")
async def reveal(request: Request, target: Literal["database", "media", "backups"]) -> bool:
    require_local_origin(request)
    if os.name != "nt":
        raise HTTPException(400, "Проводник доступен в Windows.")
    store = request.app.state.store
    if target == "database":
        if not store.path.is_file():
            raise HTTPException(404, "Файл базы отсутствует.")
        arguments = ["/select,", str(store.path)]
    else:
        folder = store.media.directory if target == "media" else backup_folder(store)
        if not folder.is_dir():
            raise HTTPException(404, "Папка ещё не создана.")
        arguments = [str(folder)]
    try:
        explorer = os.path.join(os.environ["SystemRoot"], "explorer.exe")
        subprocess.Popen([explorer, *arguments])
    except (KeyError, OSError) as error:
        raise HTTPException(500, "Не удалось открыть Проводник.") from error
    return True


@router.post("/settle")
async def settle(request: Request) -> bool:
    require_local_origin(request)
    store = request.app.state.store
    # Окно ждёт две секунды. Оставляем время на запись после освобождения блокировки.
    timeout = store.db.execute("PRAGMA busy_timeout").fetchone()[0]
    try:
        store.db.execute("PRAGMA busy_timeout=1000")
        busy, _, _ = store.db.execute("PRAGMA wal_checkpoint(TRUNCATE)").fetchone()
        store.path.touch()
    finally:
        store.db.execute(f"PRAGMA busy_timeout={timeout}")
    return not busy
