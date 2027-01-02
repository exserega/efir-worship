"""Проверка и восстановление базы, когда сервер не запускается.

python -m backend.database_repair check — 0: цела или создана более новой версией, 4: повреждена и есть копия,
5: повреждена, копий нет.
python -m backend.database_repair restore — вернуть последнюю исправную копию.
"""

from contextlib import closing
from datetime import datetime
import json
import os
from pathlib import Path
import shutil
import sqlite3
import sys

from pydantic import ValidationError

from backend.database_backup import backup, backups_of, intact, readonly
from backend.database_lease import DatabaseLease
from backend.domain import State
from backend.store import SCHEMA_VERSION

HEALTHY, REPAIRABLE, LOST = 0, 4, 5


def saved_state(database: Path) -> State | None:
    try:
        with readonly(database) as db:
            row = db.execute("SELECT document FROM state WHERE id = 1").fetchone()
        return State.model_validate_json(row[0]) if row else None
    except (sqlite3.Error, ValidationError):
        return None


def newer(database: Path) -> bool:
    """Незнакомое состояние из будущей версии — не повреждение, восстанавливать старую копию нельзя."""
    try:
        with readonly(database) as db:
            return db.execute("PRAGMA user_version").fetchone()[0] > SCHEMA_VERSION
    except sqlite3.Error:
        return False


def healthy(database: Path) -> bool:
    return database.is_file() and intact(database) and saved_state(database) is not None


def newest_copy(database: Path) -> Path | None:
    copies = sorted(backups_of(database).glob("*.sqlite3"), key=lambda path: path.stat().st_mtime, reverse=True)
    return next((path for path in copies if not newer(path) and healthy(path)), None)


def made(copy: Path) -> str:
    return datetime.fromtimestamp(copy.stat().st_mtime).strftime("%d.%m.%Y %H:%M")


def restore(database: Path, now: datetime | None = None) -> Path:
    if newer(database):
        raise RuntimeError("База создана более новой версией «Эфира». Установите последнюю версию")
    copy = newest_copy(database)
    if copy is None:
        raise RuntimeError("Исправной копии базы нет")
    now = now or datetime.now()
    note = f"База восстановлена из копии от {made(copy)}. Проверьте план и песни."
    with DatabaseLease(database):
        aside = backups_of(database) / "damaged" / f"{now:%Y%m%d-%H%M%S}"
        aside.mkdir(parents=True)
        only_state = intact(database)
        if only_state:
            backup(database, aside, now)
        for suffix in ("", "-wal", "-shm"):
            part = database.with_name(database.name + suffix)
            if part.exists() and not only_state:
                shutil.move(part, aside / part.name)
        state = saved_state(copy)
        if only_state:
            # Песни и планы целы. Из копии берём только состояние пульта и не теряем новые материалы.
            with closing(sqlite3.connect(database)) as db, db:
                plans = [row[0] for row in db.execute("SELECT id FROM service_plans ORDER BY rowid")]
                view = state.library
                view.plan_id = view.plan_id if view.plan_id in plans else plans[-1]
                view.presentation_id = view.item_id = None
                state.slide_warning = note.replace("База восстановлена", "Состояние пульта восстановлено")
                db.execute("INSERT OR REPLACE INTO state VALUES (1, ?)", (state.model_dump_json(),))
        else:
            shutil.copyfile(copy, database)
            state.slide_warning = note
            with closing(sqlite3.connect(database)) as db, db:
                db.execute("UPDATE state SET document = ? WHERE id = 1", (state.model_dump_json(),))
    return copy


def main(arguments: list[str]) -> int:
    root = Path(__file__).resolve().parents[1]
    database = Path(os.environ.get("EFIR_DB_PATH", root / ".data" / "efir.sqlite3")).resolve()
    if arguments == ["check"]:
        # Базы ещё нет — сервер создаст её сам.
        if not database.exists() or newer(database) or healthy(database):
            return HEALTHY
        copy = newest_copy(database)
        print(json.dumps({"backup": made(copy) if copy else ""}, ensure_ascii=False))
        return REPAIRABLE if copy else LOST
    if arguments == ["restore"]:
        try:
            print(json.dumps({"backup": made(restore(database))}, ensure_ascii=False))
            return 0
        except (OSError, RuntimeError, sqlite3.Error) as error:
            print(error, file=sys.stderr)
            return 1
    print(__doc__, file=sys.stderr)
    return 2


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
