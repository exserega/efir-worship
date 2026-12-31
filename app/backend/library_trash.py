"""Корзина скрывает оригинал, сохраняя его ID, расположение и версии."""
from sqlite3 import Connection
from time import time_ns
from uuid import uuid4

from pydantic import BaseModel

from backend.stage_control import InvalidCommand


SCHEMA = (
    """CREATE TABLE IF NOT EXISTS presentation_trash (
        presentation_id TEXT PRIMARY KEY REFERENCES presentations(id),
        entry TEXT NOT NULL UNIQUE, deleted_ms INTEGER NOT NULL,
        scope TEXT, external_id TEXT, version TEXT
    )""",
    """CREATE VIEW IF NOT EXISTS active_presentations AS
        SELECT p.rowid AS position, p.id, p.title, p.slides FROM presentations p
        WHERE NOT EXISTS (SELECT 1 FROM presentation_trash t WHERE t.presentation_id=p.id)""",
)


class TrashItem(BaseModel):
    entry: str
    title: str
    deleted_ms: int
    folder: str | None
    preview: str
    slides: int
    versions: int


def contents(db: Connection) -> list[TrashItem]:
    rows = db.execute("""
        SELECT t.entry, p.title, t.deleted_ms, f.title AS folder,
            COALESCE(substr(json_extract(p.slides,'$[0].text'),1,160),'') AS preview,
            json_array_length(p.slides) AS slides,
            (SELECT count(*) FROM presentation_versions v WHERE v.presentation=p.id) AS versions
        FROM presentation_trash t JOIN presentations p ON p.id=t.presentation_id
        LEFT JOIN presentation_locations l ON l.presentation_id=p.id
        LEFT JOIN presentation_folders f ON f.id=l.folder_id
        ORDER BY t.deleted_ms DESC, t.rowid DESC
    """)
    return [TrashItem(**dict(row)) for row in rows]


def move_to_trash(db: Connection, pid: str):
    if db.execute("SELECT 1 FROM service_items WHERE presentation_id=?", (pid,)).fetchone():
        raise InvalidCommand("Материал используется в планах. Сначала уберите его из всех планов.")
    # Ссылка Agape должна освободиться для повторного добавления из каталога.
    db.execute("""INSERT INTO presentation_trash
        SELECT p.id, ?, ?, s.scope, s.external_id, s.version
        FROM active_presentations p LEFT JOIN song_links s ON s.presentation_id=p.id
        WHERE p.id=?""", (uuid4().hex, time_ns() // 1_000_000, pid))
    db.execute("DELETE FROM song_links WHERE presentation_id=?", (pid,))


def restore(db: Connection, entry: str):
    # Новое удаление того же оригинала получает другой ключ.
    row = db.execute("SELECT * FROM presentation_trash WHERE entry=?", (entry,)).fetchone()
    if row is None:
        raise InvalidCommand("Содержимое корзины изменилось. Обновите список.")
    if row["external_id"]:
        # Если оператор уже подготовил новую копию, она остаётся связанной с источником.
        db.execute("""INSERT INTO song_links VALUES (?,?,?,?)
            ON CONFLICT(scope, external_id, version) DO NOTHING""",
            (row["scope"], row["external_id"], row["version"], row["presentation_id"]))
    db.execute("DELETE FROM presentation_trash WHERE entry=?", (entry,))
