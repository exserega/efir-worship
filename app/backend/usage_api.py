"""Где используется материал. Оператор видит это до удаления."""

from typing import Literal

from fastapi import APIRouter, Query, Request
from pydantic import BaseModel

from backend.presentation_versions import SLIDES

router = APIRouter()


class Usage(BaseModel):
    presentation_id: str
    title: str
    slides: list[int]


def find_usage(db, kind: str, identifier: str) -> list[Usage]:
    wanted = identifier.replace("-", "")
    found = []
    # Предварительный отбор по тексту не разбирает всю библиотеку на каждое удаление.
    rows = db.execute("SELECT id, title, slides FROM active_presentations WHERE instr(replace(slides, '-', ''), ?)",
                      (wanted,)).fetchall()
    for row in rows:
        numbers = [number for number, slide in enumerate(SLIDES.validate_json(row["slides"]), 1)
                   if slide.actions and str(getattr(slide.actions, kind) or "").replace("-", "") == wanted]
        if numbers:
            found.append(Usage(presentation_id=row["id"], title=row["title"], slides=numbers))
    return sorted(found, key=lambda usage: usage.title.casefold())


@router.get("/api/usage")
async def usage(request: Request, kind: Literal["media", "macro", "timer", "prop"],
                id: str = Query(min_length=1, max_length=120)) -> list[Usage]:
    return find_usage(request.app.state.store.db, kind, id)
