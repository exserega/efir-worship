"""Копии локальной базы: по кнопке, при запуске и перед сменой схемы."""

from contextlib import closing
from datetime import datetime, timedelta
from itertools import count
import logging
from pathlib import Path
import shutil
import sqlite3

KEEP = 7
EVERY = timedelta(hours=12)
RESERVE = 512 * 1024 ** 2


def backups_of(database: Path) -> Path:
    return database.with_name(database.name + ".backups")


def readonly(database: Path):
    return closing(sqlite3.connect(database.resolve().as_uri() + "?mode=ro", uri=True))


def backup(database: Path, folder: Path, now: datetime, label: str = "") -> Path:
    folder.mkdir(exist_ok=True)
    stem = f"{database.stem}-{label}{now:%Y%m%d-%H%M%S}"
    # Одновременные запросы получают разные имена и сохраняют предыдущие копии.
    for number in count():
        suffix = f"-{number}" if number else ""
        target = folder / f"{stem}{suffix}.sqlite3"
        try:
            target.touch(exist_ok=False)
            break
        except FileExistsError:
            continue

    try:
        # Отдельное соединение читает согласованный снимок, включая записанные страницы WAL.
        with readonly(database) as source, closing(sqlite3.connect(target)) as copy:
            source.backup(copy)
            # Запуск мог прерваться между созданием и удалением запаса.
            copy.execute("DROP TABLE IF EXISTS efir_reserve")
            copy.execute("PRAGMA journal_mode=DELETE")
        return target
    except (OSError, sqlite3.Error):
        target.unlink(missing_ok=True)
        raise


def intact(database: Path) -> bool:
    try:
        with readonly(database) as db:
            return db.execute("PRAGMA quick_check(1)").fetchone()[0] == "ok"
    except sqlite3.Error:
        return False


def automatic(database: Path, now: datetime, label: str) -> Path:
    folder = backups_of(database)
    if shutil.disk_usage(database.parent).free < database.stat().st_size + RESERVE:
        raise OSError("На диске мало места для копии базы")
    target = backup(database, folder, now, label)
    if not intact(target):
        target.unlink(missing_ok=True)
        raise sqlite3.DatabaseError("Копия базы не прошла проверку")
    return target


def protect(database: Path, schema: int, now: datetime | None = None):
    """Вызывается до открытия базы. Копии, сделанные кнопкой, не удаляются."""
    now = now or datetime.now()
    if not database.is_file() or not database.stat().st_size:
        return
    try:
        with readonly(database) as db:
            version = db.execute("PRAGMA user_version").fetchone()[0]
    except sqlite3.Error:
        return
    if not 0 < version <= schema:
        return
    if version < schema:
        # Обратного пути у смены схемы нет, поэтому без копии её не начинаем.
        try:
            automatic(database, now, f"v{version}-")
        except (OSError, sqlite3.Error) as error:
            raise RuntimeError(f"Не удалось сохранить копию базы перед обновлением. {error}") from error
        return
    copies = sorted(backups_of(database).glob(f"{database.stem}-auto-*.sqlite3"))
    if copies and now - datetime.fromtimestamp(copies[-1].stat().st_mtime) < EVERY:
        return
    try:
        copies.append(automatic(database, now, "auto-"))
        for old in copies[:-KEEP]:
            old.unlink(missing_ok=True)
    except (OSError, sqlite3.Error):
        # Служба важнее копии: пульт открывается и без неё.
        logging.exception("Не удалось сделать копию базы при запуске")
