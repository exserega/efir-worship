"""Снимок песен и пакетная правка в транзакции библиотеки."""
import sqlite3
from contextlib import closing
from pathlib import Path
from typing import TYPE_CHECKING

from pydantic import BaseModel

from backend.domain import Slide, State
from backend.library_models import CleanSongs
from backend.presentation_versions import SLIDES, revise
from backend.transitions import InvalidCommand, validate_deck

if TYPE_CHECKING:
    from backend.library_repository import Library


class Song(BaseModel):
    id: str
    title: str
    slides: list[Slide]


class SongArchive(BaseModel):
    library_id: str
    catalog_version: int
    songs: list[Song]


def from_archive(path: Path, library_id: str, version: int) -> SongArchive:
    with closing(sqlite3.connect(path.as_uri() + "?mode=ro", uri=True, timeout=2)) as db:
        rows = db.execute("""
            SELECT p.id, p.title, p.slides FROM active_presentations p
            WHERE EXISTS (SELECT 1 FROM json_each(p.slides)
                          WHERE json_extract(value, '$.kind') = 'song')
            ORDER BY p.position
        """)
        songs = [Song(id=pid, title=title, slides=SLIDES.validate_json(raw)) for pid, title, raw in rows]
    return SongArchive(library_id=library_id, catalog_version=version, songs=songs)


def clean_songs(library: "Library", state: State, op: CleanSongs):
    if op.library_id != state.library_id:
        raise InvalidCommand("Библиотека изменилась. Обновите проверку.")
    active = state.library
    changed = set()
    for edit in op.songs:
        pid = edit.presentation_id
        record = library.presentation(pid)
        before = SLIDES.validate_json(record["slides"])
        if before != edit.before or pid in changed:
            raise InvalidCommand(f"Песня «{record['title']}» изменилась. Обновите проверку.")
        validate_deck(edit.slides)
        if [s.id for s in before] != [s.id for s in edit.slides]:
            raise InvalidCommand("Проверка не может менять состав или порядок слайдов.")
        if not any(s.kind == "song" for s in before) or any(
            a.kind != b.kind or (a != b and (a.kind != "song" or a.languages or b.languages))
            for a, b in zip(before, edit.slides)
        ):
            raise InvalidCommand("Можно исправлять только местные слайды песни.")
        if before != edit.slides:
            revise(library.db, pid, record["title"], edit.slides)
            changed.add(pid)
    if changed:
        library.content_version += 1
        if active.presentation_id in changed:
            library.activate(state, active.plan_id, active.presentation_id, active.item_id)
        else:
            state.library = library.view(active.plan_id, active.presentation_id, active.item_id)
