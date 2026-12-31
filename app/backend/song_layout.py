from typing import Annotated, Literal

from pydantic import BaseModel, Field, StringConstraints, model_validator

from backend.plain_text import Visible

Color = Annotated[str, StringConstraints(pattern=r"^#[0-9a-fA-F]{6}$")]


class TextEffect(BaseModel):
    enabled: bool
    color: Color
    amount: int = Field(ge=1, le=100)


class Shadow(TextEffect):
    blur: int | None = Field(default=None, ge=0, le=100, exclude_if=lambda value: value is None)
    angle: int | None = Field(default=None, ge=-180, le=180, exclude_if=lambda value: value is None)


class Backdrop(TextEffect):
    radius: int | None = Field(default=None, ge=0, le=100, exclude_if=lambda value: value is None)
    spread: int | None = Field(default=None, ge=0, le=100, exclude_if=lambda value: value is None)


class Accent(BaseModel):
    kind: Literal["glow", "echo", "hollow", "offset", "neon", "split"]
    color: Color
    amount: int = Field(ge=1, le=100)


class TextEffects(BaseModel):
    outline: TextEffect
    shadow: Shadow
    background: Backdrop
    accent: Accent | None = Field(default=None, exclude_if=lambda value: value is None)
    curve: int = Field(default=0, ge=-100, le=100, exclude_if=lambda value: not value)


Entrance = Literal["fade", "rise", "slide", "zoom", "pop", "blur", "wipe", "type", "turn",
                   "ticker_left", "ticker_right", "crawl", "messages", "words", "credits"]


class TextRun(BaseModel):
    # Смещения в единицах UTF-16, как в DOM. Основной текст остаётся обычной строкой.
    start: int = Field(ge=0, lt=3200)
    end: int = Field(gt=0, le=3200)
    font: str | None = Field(default=None, min_length=1, max_length=150, exclude_if=lambda v: v is None)
    size: float | None = Field(default=None, gt=0, le=1024, exclude_if=lambda v: v is None)
    color: Color | None = Field(default=None, exclude_if=lambda v: v is None)
    bold: bool | None = Field(default=None, exclude_if=lambda v: v is None)
    italic: bool | None = Field(default=None, exclude_if=lambda v: v is None)
    underline: bool | None = Field(default=None, exclude_if=lambda v: v is None)
    strike: bool | None = Field(default=None, exclude_if=lambda v: v is None)


class LineAccent(BaseModel):
    target: Literal["first", "last", "even", "word"]
    font: str = Field(min_length=1, max_length=150)
    color: Color
    bold: bool
    italic: bool
    scale: int = Field(ge=50, le=180)


class TextBox(BaseModel):
    rotation: float = Field(default=0, ge=-180, le=180, exclude_if=lambda v: v == 0)
    motion_seconds: float | None = Field(default=None, ge=0.5, le=180, exclude_if=lambda v: v is None)
    motion_bottom: bool = Field(default=False, exclude_if=lambda v: not v)
    motion_keep: bool = Field(default=False, exclude_if=lambda v: not v)
    motion_loop: bool = Field(default=False, exclude_if=lambda v: not v)
    perspective_angle: int = Field(default=52, ge=10, le=75, exclude_if=lambda v: v == 52)
    line_accent: LineAccent | None = Field(default=None, exclude_if=lambda v: v is None)
    runs: list[TextRun] = Field(default_factory=list, max_length=1600, exclude_if=lambda v: not v)

    @model_validator(mode="after")
    def ordered_runs(self):
        end = 0
        for run in self.runs:
            if run.start < end or run.end <= run.start:
                raise ValueError("Проверьте границы оформления текста")
            end = run.end
        return self

    layer: int | None = Field(default=None, ge=0, le=20, exclude_if=lambda value: value is None)
    pinned: bool = Field(default=False, exclude_if=lambda value: not value)
    hidden: bool = Field(default=False, exclude_if=lambda value: not value)
    italic: bool = Field(default=False, exclude_if=lambda value: not value)
    underline: bool = Field(default=False, exclude_if=lambda value: not value)
    strike: bool = Field(default=False, exclude_if=lambda value: not value)
    opacity: int = Field(default=100, ge=0, le=100, exclude_if=lambda value: value == 100)
    entrance: Entrance | None = Field(default=None, exclude_if=lambda value: value is None)
    balanced: bool = Field(default=False, exclude_if=lambda value: not value)
    sizing: Literal["auto", "wrap"] | None = Field(default=None, exclude_if=lambda value: value is None)
    effects: TextEffects | None = Field(default=None, exclude_if=lambda value: value is None)
    x: float = Field(allow_inf_nan=False)
    y: float = Field(allow_inf_nan=False)
    width: float = Field(gt=0, le=32768)
    height: float = Field(gt=0, le=32768)
    font: str = Field(min_length=1, max_length=150)
    size: float = Field(gt=0, le=1024)
    color: Color
    bold: bool = False
    caps: bool = False
    align: Literal["left", "center", "right"] = "center"
    vertical: Literal["top", "center", "bottom"] = "top"
    line_height: float = Field(gt=0, le=8, default=1.15)
    tracking: float = Field(default=0, allow_inf_nan=False)


class AdditionalText(TextBox):
    field: Literal["title", "reference"] | None = Field(default=None, exclude_if=lambda v: v is None)
    text: Annotated[str, Visible] = Field(max_length=1600)


class SongLayout(BaseModel):
    width: float = Field(gt=0, le=32768)
    height: float = Field(gt=0, le=32768)
    primary: TextBox
    additional: list[AdditionalText] = Field(default_factory=list, max_length=20)
