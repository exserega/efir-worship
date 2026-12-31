"""Настройки окна пульта рядом с базой, чтобы их не терял новый профиль и второй ПК."""

from typing import Annotated

from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel, Field, StringConstraints, model_validator

from backend.origin import permitted_origin

SCHEMA = "CREATE TABLE IF NOT EXISTS desk_settings (key TEXT PRIMARY KEY, value TEXT NOT NULL)"
router = APIRouter(prefix="/api/desk-settings")

Key = Annotated[str, StringConstraints(min_length=1, max_length=200)]
Value = Annotated[str, StringConstraints(max_length=200_000)]


class DeskSettings(BaseModel, extra="forbid"):
    values: dict[Key, Value] = Field(max_length=500)

    @model_validator(mode="after")
    def limited(self):
        if sum(map(len, self.values.values())) > 2_000_000:
            raise ValueError("Настройки занимают слишком много места")
        return self


@router.get("")
async def read(request: Request) -> DeskSettings:
    rows = request.app.state.store.db.execute("SELECT key, value FROM desk_settings ORDER BY key")
    return DeskSettings(values={row[0]: row[1] for row in rows})


@router.put("")
async def write(settings: DeskSettings, request: Request) -> DeskSettings:
    if not permitted_origin(request.headers):
        raise HTTPException(403, "Настройки доступны из локальной консоли")
    db = request.app.state.store.db
    with db:
        db.execute("DELETE FROM desk_settings")
        db.executemany("INSERT INTO desk_settings VALUES (?, ?)", settings.values.items())
    return settings
