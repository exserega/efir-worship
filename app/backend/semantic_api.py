from typing import Literal

from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel, ConfigDict, Field

from backend.origin import permitted_origin
from backend.semantic_search import SearchUnavailable, suggestions


router = APIRouter()


class SemanticQuery(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    text: str = Field(min_length=1, max_length=1600)
    translation: str | None = Field(default=None, min_length=1, max_length=100)


class VerseResult(BaseModel):
    reference: str
    translation: str
    text: str


class SearchMatch(BaseModel):
    reference: str
    evidence: Literal["semantic", "exact"]
    intent: str
    verses: list[VerseResult]


@router.post("/api/bible/semantic")
async def search(query: SemanticQuery, request: Request) -> list[SearchMatch]:
    if not permitted_origin(request.headers):
        raise HTTPException(403, "Поиск доступен из локальной консоли")
    state = request.app.state
    try:
        return await suggestions(state.store, state.semantic, query.text, query.translation)
    except SearchUnavailable as error:
        raise HTTPException(503, str(error)) from error
