"""Содержимое слайда и оформление опубликованного материала."""

from uuid import UUID
from typing import Annotated, Literal

from pydantic import BaseModel, Field, StringConstraints, model_validator

from backend.text_format import LabelFormat, TextFormat
from backend.phrases import LanguageSlide
from backend.plain_text import Visible
from backend.show_layers import Layer, ShortText, SlideTicker, StageMode, Surface
from backend.song_layout import Color, SongLayout, TextBox, TextEffects
from backend.verse_templates import VerseTemplates

Kind = Literal["title", "song", "scripture", "text"]


class InputFrame(BaseModel):
    id: UUID
    source: UUID
    kind: Literal["camera", "web"]
    name: ShortText
    x: float = Field(ge=0, le=100)
    y: float = Field(ge=0, le=100)
    width: float = Field(ge=3, le=100)
    height: float = Field(ge=3, le=100)
    fit: Literal["cover", "contain"] = "cover"
    zoom: float = Field(default=1, ge=1, le=4)
    front: bool = False

    @model_validator(mode="after")
    def bounds(self):
        if self.x + self.width > 100.001 or self.y + self.height > 100.001:
            raise ValueError("Объект выходит за пределы слайда")
        return self


class SceneObject(TextBox):
    kind: Literal["caption", "rect", "ellipse", "frame", "ring", "line"]
    caption: str = Field(default="", max_length=240)
    stroke: float = Field(default=4, ge=1, le=100)
    radius: float = Field(default=0, ge=0, le=50)


class Scene(BaseModel, extra="forbid"):
    objects: list[SceneObject] = Field(max_length=32)


class OutputStyle(BaseModel):
    """Оформление выхода. Текст всегда приходит из текущего материала."""
    body_format: TextFormat | None = Field(default=None, exclude_if=lambda v: v is None)
    label_format: LabelFormat | None = Field(default=None, exclude_if=lambda v: v is None)
    scene: Scene | None = Field(default=None, exclude_if=lambda value: value is None)
    effects: TextEffects | None = Field(default=None, exclude_if=lambda value: value is None)
    composition: SongLayout | None = Field(default=None, exclude_if=lambda value: value is None)
    section_color: Color | None = Field(default=None, exclude_if=lambda value: value is None)
    layout: Literal["lyrics_1920x720"] | None = Field(default=None, exclude_if=lambda value: value is None)
    theme: Literal["original", "black", "charcoal", "pine", "ink", "sand"] = "original"
    align: Literal["left", "center", "right"] = "center"
    scale: Literal["small", "normal", "large"] = "normal"
    font: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=150)] | None = Field(
        default=None, exclude_if=lambda value: value is None,
    )
    vertical: Literal["top", "bottom"] | None = Field(default=None, exclude_if=lambda value: value is None)
    text_size: int | None = Field(default=None, ge=24, le=160, exclude_if=lambda value: value is None)
    bold: Literal[True] | None = Field(default=None, exclude_if=lambda value: value is None)


class SlideStyle(OutputStyle):
    feeds: list[InputFrame] = Field(default_factory=list, max_length=6, exclude_if=lambda items: not items)
    outputs: dict[Surface, OutputStyle] = Field(default_factory=dict, exclude_if=lambda items: not items)

    @model_validator(mode="after")
    def output_templates(self):
        for style in self.outputs.values():
            if style.composition and any(box.text for box in style.composition.additional):
                raise ValueError("Макет выхода не должен содержать отдельный текст")
        return self


class SlideView(BaseModel):
    """На выход уходит только оформление, без команд пульта."""
    transition: Literal["cut", "instant", "fade", "wipe", "push", "scatter", "iris", "zoom", "slide_up",
                        "curtain", "diagonal", "blur", "blinds"] = "cut"
    duration: int = Field(default=500, ge=100, le=10000)
    destination: Surface | Literal["all"] = "all"
    audience: Literal["normal", "slide", "media"] = "normal"
    ticker: SlideTicker | None = Field(default=None, exclude_if=lambda value: value is None)


class SlideActions(BaseModel, extra="forbid"):
    delay: int = Field(default=0, ge=0, le=86400)
    clear: list[Layer] = Field(default_factory=list, max_length=6)
    stage: StageMode | None = None
    timer: UUID | None = None
    operation: Literal["start", "pause", "reset", "restart"] = "start"
    prop: UUID | None = None
    macro: UUID | None = None
    message: str = Field(default="", max_length=240)
    stage_note: str = Field(default="", max_length=240)
    media: str = Field(default="", max_length=120)
    audio: str = Field(default="", max_length=120)


class Material(BaseModel):
    parallel_translation: ShortText | None = Field(default=None, exclude_if=lambda value: value is None)
    parallel_text: Annotated[str | None, Visible] = Field(default=None, max_length=1600, exclude_if=lambda value: value is None)
    languages: LanguageSlide | None = Field(default=None, exclude_if=lambda v: v is None)
    view: SlideView | None = Field(default=None, exclude_if=lambda value: value is None)
    take_id: str | None = Field(default=None, exclude_if=lambda value: value is None)
    verse_templates: VerseTemplates = Field(default_factory=dict, exclude_if=lambda value: not value)
    title: ShortText
    translation: ShortText | None = Field(default=None, exclude_if=lambda value: value is None)
    text: Annotated[str, Visible, StringConstraints(strip_whitespace=True, max_length=1600)]
    kind: Kind
    reference: Annotated[str, StringConstraints(max_length=120)] = ""
    style: SlideStyle | None = Field(default=None, exclude_if=lambda style: style is None)

    @model_validator(mode="after")
    def require_text_or_song_canvas(self):
        if self.style and self.style.feeds:
            if len({item.id for item in self.style.feeds}) != len(self.style.feeds):
                raise ValueError("Повторяющийся объект в слайде")
            return self
        if not self.text and not (self.kind == "song" and self.style and self.style.composition):
            raise ValueError("Введите текст материала")
        return self


class Slide(Material):
    disabled: bool = Field(default=False, exclude_if=lambda value: not value)
    label: str = Field(default="", max_length=60, exclude_if=lambda value: not value)
    label_color: Color | None = Field(default=None, exclude_if=lambda value: value is None)
    hotkey: str = Field(default="", pattern=r"^([AC-EG-Z0-9])?$", exclude_if=lambda value: not value)
    actions: SlideActions | None = Field(default=None, exclude_if=lambda value: value is None)
    song_id: ShortText | None = Field(default=None, exclude_if=lambda value: value is None)
    reprise: ShortText | None = Field(default=None, exclude_if=lambda value: value is None)
    id: str
    section: ShortText

    @model_validator(mode="after")
    def supply_song_block(self):
        # Первые копии каталога содержат группу песни, но не содержат макета.
        # Даём им тот же редактируемый блок, не переписывая базу при чтении.
        if self.kind == "song" and self.song_id and self.style is None:
            height = 89 * (1 + self.text.count("\n"))
            box = TextBox(x=96, y=(1080 - height) / 2, width=1728, height=height,
                          font="Montserrat", size=76, bold=True, color="#ffffff",
                          vertical="center", sizing="wrap", line_height=1.16)
            self.style = SlideStyle(theme="black", composition=SongLayout(width=1920, height=1080, primary=box))
        return self
