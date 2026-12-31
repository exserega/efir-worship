"""Сценические шаблоны используют координаты холста 1920 × 1080."""

from typing import Annotated, Literal
from uuid import UUID

from pydantic import BaseModel, Field, StringConstraints, model_validator

from backend.song_layout import Color

StageName = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=80)]
StageMode = Literal["standard", "slides", "lyrics", "timer"]


class StageBlock(BaseModel):
    id: UUID
    source: Literal["current", "next", "clock", "timer", "note", "text", "slide", "next_slide", "title", "reference"]
    x: int = Field(ge=0, le=1920)
    y: int = Field(ge=0, le=1080)
    width: int = Field(ge=48, le=1920)
    height: int = Field(ge=32, le=1080)
    size: int = Field(ge=12, le=600)
    font: StageName
    color: Color
    bold: bool
    align: Literal["left", "center", "right"]
    text: str = Field(default="", max_length=500)

    @model_validator(mode="after")
    def inside_canvas(self):
        if self.x + self.width > 1920 or self.y + self.height > 1080:
            raise ValueError("Блок выходит за границы экрана")
        return self


class StageTemplate(BaseModel):
    id: UUID
    name: StageName
    background: Color
    blocks: list[StageBlock] = Field(min_length=1, max_length=40)

    @model_validator(mode="after")
    def distinct(self):
        if len({block.id for block in self.blocks}) != len(self.blocks):
            raise ValueError("Идентификаторы блоков должны различаться")
        return self


class SaveTemplate(BaseModel):
    kind: Literal["save"]
    template: StageTemplate
    previous: StageTemplate | None = None
    apply: bool = False
    screen: UUID | None = None


class DeleteTemplate(BaseModel):
    kind: Literal["delete"]
    template_id: UUID


class NewScreen(BaseModel):
    kind: Literal["create", "rename"]
    screen: UUID
    name: StageName


class RemoveScreen(BaseModel):
    kind: Literal["remove"]
    screen: UUID


class SwitchScreen(BaseModel):
    kind: Literal["switch"]
    screen: UUID
    value: bool


class AssignTemplate(BaseModel):
    kind: Literal["assign"]
    screen: UUID | None = None
    template_id: UUID


class ChoosePreset(BaseModel):
    kind: Literal["preset"]
    screen: UUID
    mode: StageMode
    next_slide: bool


class ChooseTimer(BaseModel):
    kind: Literal["timer"]
    screen: UUID
    timer_id: UUID | None
    follow_audience: bool = False


StageOperation = Annotated[
    SaveTemplate | DeleteTemplate | NewScreen | RemoveScreen | SwitchScreen | AssignTemplate | ChoosePreset | ChooseTimer,
    Field(discriminator="kind"),
]
