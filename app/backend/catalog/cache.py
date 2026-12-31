"""Последняя полная версия каждой записи Agape, отдельно от презентаций."""
from hashlib import sha256
import json
from datetime import datetime, timezone
from typing import Literal

from backend.phrases import PhrasesV1
from pydantic import BaseModel, Field, model_validator

SCHEMA = (
    """CREATE TABLE IF NOT EXISTS agape_cache (
        scope TEXT, kind TEXT, external_id TEXT, payload TEXT NOT NULL,
        PRIMARY KEY(scope, kind, external_id))""",
    """CREATE TABLE IF NOT EXISTS agape_sync (
        scope TEXT PRIMARY KEY, synced_at TEXT NOT NULL)""",
    """CREATE TABLE IF NOT EXISTS song_links (
        scope TEXT, external_id TEXT, version TEXT, presentation_id TEXT UNIQUE REFERENCES presentations(id),
        PRIMARY KEY(scope, external_id, version))""",
)


class Song(BaseModel):
    phrasesV1: PhrasesV1 | None = Field(default=None, exclude_if=lambda x: x is None)
    stale_phrases: bool = Field(default=False, exclude_if=lambda x: not x)

    @model_validator(mode="after")
    def verify_phrases(self):
        if self.phrasesV1:
            self.stale_phrases = self.phrasesV1.sourceHash != sha256(self.text.encode()).hexdigest()
        return self

    id: str = Field(min_length=1, max_length=256)
    title: str = Field(min_length=1, max_length=500)
    text: str = Field(max_length=200000)
    key: str = ""
    chords: str = ""
    variant: bool = False

    @property
    def revisions(self):
        def digest(value):
            return sha256(json.dumps(value, sort_keys=True).encode()).hexdigest()
        return dict(words=sha256(self.text.encode()).hexdigest(), metadata=digest([self.title,self.key,self.chords]),
                    translations=self.phrasesV1.revision if self.phrasesV1 else 0,
                    arrangement=digest([(p.sectionId,p.id) for p in self.phrasesV1.phrases]) if self.phrasesV1 else None)

    @property
    def version(self):
        fields = [self.title, self.text]
        if self.phrasesV1:
            fields.append(self.phrasesV1.revision)
        return sha256(json.dumps(fields).encode()).hexdigest()


class Entry(BaseModel):
    position_id: str = Field(default="", max_length=1500)
    original_song: str = ""
    blocks: list[dict] = Field(default_factory=list)
    song: str = Field(min_length=1)
    order: int | float = Field(allow_inf_nan=False)
    key: str = ""
    attachments: list[str] = Field(default_factory=list)
    unresolved: bool = False


class Setlist(BaseModel):
    id: str = Field(min_length=1)
    title: str = Field(min_length=1)
    branch: str = Field(min_length=1)
    type: Literal["shared"]
    updated: str
    archived: bool = False
    events: list[str] = Field(default_factory=list)
    items: list[Entry]

    @model_validator(mode="after")
    def ordered(self):
        if len({item.order for item in self.items}) != len(self.items):
            raise ValueError("Повтор порядка песни")
        identifiers = [i.position_id for i in self.items if i.position_id]
        if len(set(identifiers)) != len(identifiers):
            raise ValueError("Повтор идентификатора позиции")
        self.items.sort(key=lambda item: item.order)
        return self


class Snapshot(BaseModel):
    songs: list[Song]
    lists: list[Setlist]

    def validate_scope(self, branch):
        for rows in (self.songs, self.lists):
            if len({row.id for row in rows}) != len(rows):
                raise ValueError("Повтор идентификатора в источнике")
        if any(item.branch != branch for item in self.lists):
            raise ValueError("Список другого филиала")


def source_index(db, scope):
    row = db.execute("SELECT payload FROM agape_cache WHERE scope=? AND kind='index' AND external_id='v1'",
                     ("index:" + scope,)).fetchone()
    return json.loads(row[0]) if row else {}


def save_snapshot(db, scope, branch, snapshot, index=None):
    snapshot.validate_scope(branch)
    now = datetime.now(timezone.utc).isoformat()
    rows = [(scope, kind, item.id, item.model_dump_json()) for kind, items in
            (("song", snapshot.songs), ("list", snapshot.lists)) for item in items]
    if index is not None:
        # Старая версия приложения принимает любую запись в области филиала за песню или список.
        rows.append(("index:" + scope, "index", "v1", json.dumps(index, ensure_ascii=False, sort_keys=True)))
    # Отсутствие записи при следующем чтении не означает удаление.
    with db:
        db.executemany("""INSERT INTO agape_cache VALUES (?,?,?,?)
            ON CONFLICT(scope,kind,external_id) DO UPDATE SET payload=excluded.payload
            WHERE payload<>excluded.payload""", rows)
        db.execute("INSERT OR REPLACE INTO agape_sync VALUES (?,?)", (scope, now))


def latest_scope(db):
    row = db.execute("SELECT scope FROM agape_sync ORDER BY synced_at DESC LIMIT 1").fetchone()
    return row[0] if row else ""


def cached_song(db, scope, identifier):
    row = db.execute("SELECT payload FROM agape_cache WHERE scope=? AND kind='song' AND external_id=?",
                     (scope, identifier)).fetchone()
    return Song.model_validate_json(row[0]) if row else None


def read_cache(db, scope):
    songs, lists = [], []
    from .bindings import preferences

    links = preferences(db, scope)
    manual = {row[0] for row in db.execute(
        "SELECT external_id FROM song_bindings WHERE scope=? AND origin='manual'", (scope,))}
    for kind, key, raw in db.execute(
            "SELECT kind,external_id,payload FROM agape_cache WHERE scope=? AND kind IN ('song','list')", (scope,)):
        if kind == "song":
            song = Song.model_validate_json(raw)
            pid, version, payload = links.get(key, (None, None, None))
            changed = bool(pid and song.version != version)
            if changed and payload:
                old = Song.model_validate_json(payload)
                changed = (song.text, song.phrasesV1) != (old.text, old.phrasesV1)
            songs.append(dict(**song.model_dump(), version=song.version, revisions=song.revisions, presentation=pid,
                              changed=changed, manual=bool(pid and key in manual)))
        else:
            lists.append(json.loads(raw))
    stamp = db.execute("SELECT synced_at FROM agape_sync WHERE scope=?", (scope,)).fetchone()
    return dict(songs=songs, lists=sorted(lists, key=lambda item: item["updated"], reverse=True),
                synced=stamp[0] if stamp else None, scope=scope)
