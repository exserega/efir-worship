"""Предварительная проверка списка мест без изменения плана."""
import asyncio
from contextlib import closing
import sqlite3

from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel, Field

from backend.bible_shelf import book_names
from backend.library_models import Name
from backend.origin import permitted_origin
from backend.verse_navigation import chapter_verses
from scripture.listing import parse_list


router = APIRouter()


class ReferenceQuery(BaseModel, extra="forbid"):
    text: str = Field(max_length=6000)
    translation: Name
    parallel: Name | None = None


def preview(db, place, query, books, pairs):
    item = dict(source=place.source, reference=place.source, book=None, chapter=place.chapter,
                first=place.first, last=place.last, text="", problem="Не распознано")
    if not place.book:
        return item

    book = books.get(place.book, place.book)
    rows = chapter_verses(db, query.translation, book, place.chapter)
    first = place.first or 1
    last = place.last or max(rows, default=None)
    reference = f"{book} {place.chapter}"
    if last is not None:
        reference += f":{first}"
        if last != first:
            reference += f"–{last}"
    item.update(reference=reference, book=book, first=first, last=last,
                text=rows.get(first, {}).get("text", ""), problem="Нет в переводе")
    if last is None or any(n not in rows for n in range(first, last + 1)):
        return item
    if last - first >= 200:
        item["problem"] = "Больше 200 стихов"
        return item
    if query.parallel:
        other = chapter_verses(db, query.parallel, pairs.get(place.book, book), place.chapter)
        if any(n not in other for n in range(first, last + 1)):
            item["problem"] = "Нет пары во втором переводе"
            return item
    item["problem"] = None
    return item


def from_archive(path, query):
    places = parse_list(query.text)
    if not places:
        return []
    with closing(sqlite3.connect(path.as_uri() + "?mode=ro", uri=True, timeout=2)) as db:
        db.row_factory = sqlite3.Row
        db.execute("BEGIN")
        books = book_names(db, query.translation)
        pairs = book_names(db, query.parallel) if query.parallel else {}
        return [preview(db, place, query, books, pairs) for place in places]


@router.post("/api/bible/references")
async def references(query: ReferenceQuery, request: Request):
    if not permitted_origin(request.headers):
        raise HTTPException(403, "Поиск доступен из локальной консоли")
    return {"items": await asyncio.to_thread(from_archive, request.app.state.store.path, query)}
