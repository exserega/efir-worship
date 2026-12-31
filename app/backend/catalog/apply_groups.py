"""Установка проверенных связей при остановленном сервере. Никаких изменений презентаций."""
import argparse
from contextlib import closing
import json
from pathlib import Path
import sqlite3

from backend.database_lease import DatabaseLease
from .families import SCHEMA, install


def apply(path, manifest, *, undo=False):
    path = path.resolve(strict=True)
    with DatabaseLease(path), closing(sqlite3.connect(path.as_uri() + "?mode=rw", uri=True)) as db, db:
        db.execute("BEGIN IMMEDIATE")
        version = db.execute("PRAGMA user_version").fetchone()[0]
        if version not in (12, 13, 14, 15):
            raise ValueError("Требуется база версии от 12 до 15")
        if undo:
            library = json.loads(db.execute("SELECT document FROM state WHERE id=1").fetchone()[0])
            if version < 13 or library["library_id"] != manifest["library"]:
                raise ValueError("Другая библиотека или версия")
            expected = {(g[0]["key"], m["key"], i, m["label"], m["fingerprint"])
                        for g in manifest["groups"] for i, m in enumerate(g)}
            scope = manifest["scope"]
            current = set(db.execute("""SELECT leader,member,position,label,fingerprint
                                        FROM song_family_members WHERE scope=?""", (scope,)))
            if current != expected or not expected:
                raise ValueError("Список изменился. Проверьте его перед отменой.")
            if version >= 14:
                db.execute("DELETE FROM song_bindings WHERE scope=? AND origin='family'", (scope,))
            db.execute("DELETE FROM song_family_members WHERE scope=?", (scope,))
        else:
            if version == 12:
                db.execute(SCHEMA)
                db.execute("PRAGMA user_version=13")
            install(db, manifest)
            if version >= 14:
                from .bindings import bind_families
                bind_families(db, scope)
        if db.execute("PRAGMA quick_check").fetchone()[0] != "ok":
            raise ValueError("Не удалось проверить базу")
        print("Группы и записи", db.execute(
            "SELECT count(DISTINCT leader),count(*) FROM song_family_members WHERE scope=?",
            (manifest["scope"],)).fetchone())


if __name__ == "__main__":
    args = argparse.ArgumentParser(description=__doc__)
    args.add_argument("database", type=Path)
    args.add_argument("manifest", type=Path)
    args.add_argument("--undo", action="store_true")
    options = args.parse_args()
    apply(options.database, json.loads(options.manifest.read_text(encoding="utf-8")), undo=options.undo)
