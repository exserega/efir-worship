"""Import one inspected text arrangement into an offline rehearsal copy."""

import argparse
import json
import os
import sqlite3
from contextlib import closing
from pathlib import Path
from uuid import NAMESPACE_URL, UUID, uuid5

from backend.database_lease import DatabaseLease
from backend.domain import ShortText, Slide, SlideStyle
from backend.library_repository import SLIDES
from backend.store import SCHEMA_VERSION
from pydantic import TypeAdapter


def source_id(role, *parts):
    key = "/".join(str(part) for part in parts)
    return uuid5(NAMESPACE_URL, f"propresenter/{role}/{key}").hex


def import_song(path: Path, song: dict):
    plan = source_id("playlist", UUID(song["playlist_id"]))
    presentation = source_id("arrangement", UUID(song["presentation_id"]), UUID(song["arrangement"]))
    item = source_id("item", plan, UUID(song["item_id"]))
    title = TypeAdapter(ShortText).validate_python(song["title"])
    plan_title = TypeAdapter(ShortText).validate_python(f'Проба · {song["playlist"]}')
    style = SlideStyle(theme="black", layout=song.get("layout"), font="arial", vertical="top", text_size=60)
    slides = [
        Slide(id=source_id("slide", presentation, index, UUID(row["cue"])),
              kind="song", title=row["section"], section=row["section"], text=row["text"], style=style)
        for index, row in enumerate(song["slides"])
    ]
    if not slides or any(slide.text != row["text"] for slide, row in zip(slides, song["slides"])):
        raise ValueError("Текст нельзя перенести без изменений. Сверьте границы строк.")
    with DatabaseLease(path), closing(sqlite3.connect(path.resolve().as_uri() + "?mode=rw", uri=True)) as db:
        db.row_factory = sqlite3.Row
        db.execute("PRAGMA foreign_keys=ON")
        if db.execute("PRAGMA user_version").fetchone()[0] != SCHEMA_VERSION:
            raise ValueError("Сначала откройте репетиционную копию текущей версией «Эфира».")
        with db:
            db.execute("BEGIN IMMEDIATE")
            if db.execute("SELECT 1 FROM presentation_trash WHERE presentation_id=?", (presentation,)).fetchone():
                raise ValueError("Песня в корзине. Сначала восстановите её в библиотеке.")
            existing = db.execute("SELECT title, slides FROM presentations WHERE id=?", (presentation,)).fetchone()
            if existing:
                if existing["title"] != title or SLIDES.validate_json(existing["slides"]) != slides:
                    raise ValueError("Песня уже есть с другим текстом или оформлением. Сверьте правки вручную.")
            else:
                db.execute("INSERT INTO presentations (id,title,slides) VALUES (?,?,?)",
                           (presentation, title, SLIDES.dump_json(slides).decode()))
            db.execute("INSERT INTO service_plans (id,title) VALUES (?,?) ON CONFLICT(id) DO NOTHING",
                       (plan, plan_title))
            previous = db.execute("SELECT plan_id,presentation_id FROM service_items WHERE id=?", (item,)).fetchone()
            if previous and tuple(previous) != (plan, presentation):
                raise ValueError("Позиция плейлиста уже связана с другой аранжировкой.")
            if not previous:
                db.execute("INSERT INTO service_items (id,plan_id,presentation_id,position) "
                           "SELECT ?,?,?,COALESCE(MAX(position),-1)+1 FROM service_items WHERE plan_id=?",
                           (item, plan, presentation, plan))
    return plan, len(slides)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("manifest", type=Path)
    args = parser.parse_args()
    database = Path(os.environ["EFIR_DB_PATH"]).resolve(strict=True)
    plan_id, count = import_song(database, json.loads(args.manifest.read_text(encoding="utf-8-sig")))
    print(f"План {plan_id}, слайдов {count}.")
