"""Текст для поиска и просмотра без открытия материала на пульте."""
from contextlib import closing
import json
import sqlite3


def slide_text(slide):
    style = slide.get("style") or {}
    canvas = style.get("composition") or {}
    parts = [slide.get(field) for field in ("title", "text", "reference", "translation")]
    parts.extend(box.get("text") for box in canvas.get("additional", []))
    return "\n".join(dict.fromkeys(part.strip() for part in parts if part and part.strip()))


def read_contents(path, kind):
    with closing(sqlite3.connect(path.resolve().as_uri() + "?mode=ro", uri=True)) as db:
        if kind == "plans":
            contents = {}
            for plan, title in db.execute("""
                SELECT i.plan_id, COALESCE(p.title, json_extract(e.detail, '$.title'))
                FROM service_items i
                LEFT JOIN active_presentations p ON p.id=i.presentation_id
                LEFT JOIN service_extras e ON e.item_id=i.id
                ORDER BY i.plan_id, i.position, i.rowid
            """):
                if title:
                    contents.setdefault(plan, []).append(title)
            return contents
        return {pid: [slide_text(slide) for slide in json.loads(raw)]
                for pid, raw in db.execute("SELECT id, slides FROM active_presentations")}
