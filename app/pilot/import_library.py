"""Import editable song arrangements and the ordered library playlists from a local export."""

import argparse
import json
import os
import sqlite3
from collections import Counter
from contextlib import closing
from pathlib import Path

from backend.database_lease import DatabaseLease
from backend.domain import Slide, SlideStyle
from backend.library_repository import SLIDES
from backend.song_layout import SongLayout
from backend.store import SCHEMA_VERSION
from pilot.import_song import source_id


def playlists(node):
    yield node
    for child in node.get("playlists", {}).get("playlists", []):
        yield from playlists(child)


def rgb(color, default):
    if not color:
        return default
    return "#" + "".join(f"{round(color.get(ch, 0) * 255):02x}" for ch in ("red", "green", "blue"))


def text_box(layer):
    bounds = layer["bounds"]
    font = layer.get("font") or {}
    paragraph = layer.get("paragraph") or {}
    return dict(x=bounds.get("origin", {}).get("x", 0), y=bounds.get("origin", {}).get("y", 0),
                **bounds["size"], font=font.get("family") or font.get("name") or "Arial", size=font.get("size", 50),
                color=rgb(layer.get("color"), "#ffffff"), bold=bool(font.get("bold")),
                caps=layer.get("caps") == "CAPITALIZATION_ALL_CAPS", tracking=layer.get("kerning") or 0,
                align={"ALIGNMENT_RIGHT": "right", "ALIGNMENT_CENTER": "center"}.get(paragraph.get("alignment"), "left"),
                vertical={"VERTICAL_ALIGNMENT_BOTTOM": "bottom", "VERTICAL_ALIGNMENT_MIDDLE": "center"}.get(layer.get("vertical"), "top"),
                line_height=(paragraph.get("lineHeightMultiple") or 1) * 1.15)


def arrangement(doc, wanted):
    groups = {g["group"]["uuid"]["string"]: g for g in doc.get("groups") or []}
    versions = {a["uuid"]["string"]: a for a in doc.get("arrangements") or []}
    cues = {c["id"]: c for c in doc["cues"]}
    seq = []
    if wanted in versions:
        ids = [item["string"] for item in versions[wanted].get("groupIdentifiers", [])]
        seq = [groups[key] for key in ids]
    elif not versions:
        seq = list(groups.values())
        if [i["string"] for g in seq for i in g.get("cueIdentifiers", [])] != list(cues):
            raise ValueError("Порядок групп требует сверки")
    else:
        raise ValueError("Выбранная аранжировка отсутствует")
    return [(g["group"], cues[i["string"]]) for g in seq for i in g.get("cueIdentifiers", [])]


def prepare_slides(doc, version, pid):
    result = []
    for index, (group, cue) in enumerate(arrangement(doc, version)):
        if not cue["enabled"]:
            continue
        if cue["actions"] != ["ACTION_TYPE_PRESENTATION_SLIDE"]:
            raise ValueError("Есть дополнительные действия или медиа")
        layers = sorted(cue["layers"], key=lambda layer: -(layer.get("font") or {}).get("size", 0))
        if not layers:
            if cue.get("graphic", True) or not cue.get("size"):
                raise ValueError("Графический слайд требует сверки")
            layers = [dict(text="", bounds={"size": cue["size"]}, font={"family": "Arial", "size": 60})]
        first, *rest = layers
        composition = SongLayout(**cue["size"], primary=text_box(first),
                                 additional=[dict(text_box(layer), text=layer["text"]) for layer in rest])
        section = group.get("name") or "Текст"
        style = SlideStyle(theme="black", composition=composition, section_color=rgb(group.get("color"), "#4a657a"))
        result.append(Slide(id=source_id("slide", pid, index, cue["id"]), kind="song", title=section,
                            section=section, text=first["text"], style=style))
    if not 1 <= len(result) <= 300:
        raise ValueError("Число слайдов вне диапазона 1–300")
    return result


def import_library(database, export):
    docs = [json.loads(line) for line in (export / "presentations.jsonl").read_text("utf8").splitlines()]
    by_path = {d["path"]: d for d in docs}
    uuids = Counter(d.get("id") for d in docs)
    library = json.loads((export / "Library.json").read_text("utf8"))
    issues, resolved = [], {}
    with DatabaseLease(database), closing(sqlite3.connect(database.as_uri() + "?mode=rw", uri=True)) as db, db:
        db.execute("PRAGMA foreign_keys=ON")
        if db.execute("PRAGMA user_version").fetchone()[0] != SCHEMA_VERSION:
            raise ValueError("Сначала откройте репетиционную копию текущей версией «Эфира».")
        db.execute("BEGIN IMMEDIATE")

        def presentation(path, requested=None):
            doc = by_path[path]
            if "error" in doc:
                raise ValueError(doc["error"])
            version = requested or doc.get("selected") or "base"
            key = (path, version if doc.get("arrangements") else "base")
            if key in resolved:
                return resolved[key]
            source = doc["id"] if uuids[doc["id"]] == 1 else path
            pid = source_id("arrangement", source, key[1])
            slides = prepare_slides(doc, version, pid)
            title = doc["title"].strip()
            if not 1 <= len(title) <= 100:
                raise ValueError("Название требует сокращения")
            if db.execute("SELECT 1 FROM presentation_trash WHERE presentation_id=?", (pid,)).fetchone():
                raise ValueError("Материал в корзине. Сначала восстановите его в библиотеке.")
            existing = db.execute("SELECT title,slides FROM presentations WHERE id=?", (pid,)).fetchone()
            if existing:
                original = SLIDES.validate_json(existing[1])
                if existing[0] != title or [(s.section, s.text) for s in original] != [(s.section, s.text) for s in slides]:
                    raise ValueError("Существующая версия расходится с исходником")
                # Preserve an operator's existing appearance and secondary fields on a retry.
            else:
                db.execute("INSERT INTO presentations VALUES (?,?,?)", (pid, title, SLIDES.dump_json(slides).decode()))
            folder = Path(path).parent.name
            db.execute("INSERT OR IGNORE INTO presentation_folders VALUES (?,?,?)",
                       (source_id("folder", folder), folder, folder.casefold()))
            db.execute("INSERT OR IGNORE INTO presentation_locations SELECT ?,id FROM presentation_folders WHERE title_key=?",
                       (pid, folder.casefold()))
            resolved[key] = pid
            return pid

        for playlist in playlists(library["rootNode"]):
            if "items" not in playlist:
                continue
            plan = source_id("show-playlist", playlist["uuid"]["string"])
            db.execute("INSERT OR IGNORE INTO service_plans VALUES (?,?)", (plan, playlist["name"]))
            for pos, item in enumerate(playlist["items"]["items"]):
                try:
                    ref = item["presentation"]
                    pid = presentation(ref["documentPath"]["local"]["path"], ref.get("arrangement", {}).get("string"))
                    item_id = source_id("playlist-entry", plan, item["uuid"]["string"])
                    db.execute("INSERT OR IGNORE INTO service_items VALUES (?,?,?,?)", (item_id, plan, pid, pos))
                except (KeyError, TypeError, ValueError) as error:
                    issues.append(dict(playlist=playlist["name"], position=pos + 1, item=item.get("name"), reason=str(error)))
        for doc in docs:
            try:
                presentation(doc["path"])
            except (KeyError, TypeError, ValueError) as error:
                issues.append(dict(path=doc["path"], reason=str(error)))
    return {"files": len(docs), "imported_files": len({key[0] for key in resolved}), "issues": issues}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("export", type=Path)
    parser.add_argument("--report", type=Path, required=True)
    args = parser.parse_args()
    report = import_library(Path(os.environ["EFIR_DB_PATH"]).resolve(strict=True), args.export)
    args.report.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf8")
    print(report["imported_files"], "/", report["files"])
