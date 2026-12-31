"""Выборочное оформление. Размеры рамок, содержание и команды показа в запрос не входят."""
from typing import Literal

from pydantic import BaseModel, Field, model_validator

from backend.song_layout import Color, TextEffects


def optional(**limits):
    return Field(default=None, exclude_if=lambda value: value is None, **limits)


class TextFormat(BaseModel, extra="forbid"):
    font: str | None = optional(min_length=1, max_length=150)
    size: float | None = optional(gt=0, le=1024)
    color: Color | None = optional()
    bold: bool | None = optional()
    italic: bool | None = optional()
    caps: bool | None = optional()
    underline: bool | None = optional()
    strike: bool | None = optional()
    opacity: int | None = optional(ge=0, le=100)
    line_height: float | None = optional(gt=0, le=8)
    tracking: float | None = optional(allow_inf_nan=False)
    align: Literal["left", "center", "right"] | None = optional()
    vertical: Literal["top", "center", "bottom"] | None = optional()


class LabelFormat(TextFormat):
    effects: TextEffects | None = optional()


class EffectChange(BaseModel, extra="forbid"):
    enabled: bool | None = optional()
    color: Color | None = optional()
    amount: int | None = optional(ge=1, le=100)


class ShadowChange(EffectChange):
    blur: int | None = optional(ge=0, le=100)
    angle: int | None = optional(ge=-180, le=180)


class FormatText(BaseModel, extra="forbid"):
    kind: Literal["format_text"]
    scope: Literal["slide", "deck", "playlist"]
    library_id: str
    catalog_version: int = Field(ge=0)
    plan_id: str
    presentation_id: str
    slide_id: str
    expected: list[str]
    target: int = Field(ge=-1, le=20)
    properties: TextFormat
    outline: EffectChange | None = optional()
    shadow: ShadowChange | None = optional()
    background: EffectChange | None = optional()

    @model_validator(mode="after")
    def nonempty(self):
        if not self.properties.model_dump() and not self.effects():
            raise ValueError("Выберите свойство текста")
        return self

    def effects(self):
        return {key: value.model_dump() for key in ("outline", "shadow", "background")
                if (value := getattr(self, key)) and value.model_dump()}
