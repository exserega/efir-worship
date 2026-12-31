"""Настройки Писания в процентах кадра и пикселях при ширине 1920."""

from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, StringConstraints, model_validator

from backend.show_layers import Surface
from backend.song_layout import Color, SongLayout


class VerseBlock(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True, frozen=True)

    x: int = Field(ge=0, le=80)
    y: int = Field(ge=0, le=94)
    width: int = Field(ge=20, le=100)
    height: int = Field(ge=6, le=100)
    font: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=150)]
    size: int = Field(ge=14, le=112)
    bold: bool
    align: Literal["left", "center", "right"]
    vertical: Literal["top", "center", "bottom"]
    color: Color
    background: Color
    opacity: int = Field(ge=0, le=100)
    background_enabled: bool = Field(default=True, exclude_if=lambda enabled: enabled)

    @model_validator(mode="after")
    def inside_frame(self):
        if self.x + self.width > 100 or self.y + self.height > 100:
            raise ValueError("Область стиха выходит за границы экрана")
        return self


class VerseTemplate(VerseBlock):
    composition: SongLayout | None = Field(default=None, exclude_if=lambda value: value is None)
    min_size: int = Field(default=36, ge=12, le=160, exclude_if=lambda value: value == 36)
    max_lines: int = Field(default=0, ge=0, le=30, exclude_if=lambda value: value == 0)
    y: int = Field(ge=0, le=85)
    height: int = Field(ge=15, le=100)
    size: int = Field(ge=18, le=160)
    reference: Literal["above", "below", "hidden"]
    reference_size: int = Field(ge=14, le=112)
    reference_color: Color
    show_translation: bool
    # Без отдельной рамки сохраняется вёрстка ранее опубликованных стихов.
    reference_box: VerseBlock | None = Field(default=None, exclude_if=lambda value: value is None)


VerseTemplates = dict[Surface, VerseTemplate]
