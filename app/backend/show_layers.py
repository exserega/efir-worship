"""Слои программы и настройки сценического монитора в сохранённом снимке."""

from typing import Annotated, Literal
from uuid import UUID

from pydantic import BaseModel, Field, StringConstraints

from backend.prop_models import ActiveProp
from backend.media import MediaAsset
from backend.song_layout import SongLayout
from backend.stage_models import StageMode, StageTemplate

Surface = Literal["audience", "stage", "obs"]
ShortText = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=100)]
Layer = Literal["slide", "scripture", "media", "message", "stage_note", "prop"]


class TimerOffset(BaseModel):
    """Процент свободного места между краями кадра и блоком цифр."""

    x: float = Field(ge=0, le=100, strict=True)
    y: float = Field(ge=0, le=100, strict=True)


class TimerStyle(BaseModel):
    position: Literal["top-left", "top-center", "top-right", "middle-left", "middle-center",
                      "middle-right", "bottom-left", "bottom-center", "bottom-right"] = "top-right"
    size: Annotated[int, Field(strict=True)] | Annotated[float, Field(strict=True)] = Field(default=4, ge=3, le=10)
    background: bool = False
    offset: TimerOffset | None = Field(default=None, exclude_if=lambda value: value is None)


class ShowTimer(BaseModel):
    style: TimerStyle = Field(default_factory=TimerStyle)
    paused_deadline_ms: int | None = None
    id: UUID
    name: ShortText
    seconds: int = Field(ge=1, le=86400)
    time_of_day: int | None = Field(default=None, ge=0, lt=86400)
    remaining_ms: int = Field(ge=0)
    ends_at_ms: int | None = None


class SlideTicker(BaseModel):
    direction: Literal["left", "right"] = "left"
    speed: int = Field(default=150, ge=40, le=400)
    backdrop: bool = True
    keep: bool = True


class RunningTicker(SlideTicker):
    layout: SongLayout | None = Field(default=None, exclude_if=lambda value: value is None)
    block_index: int | None = Field(default=None, exclude_if=lambda value: value is None)
    source_id: str | None
    presentation_id: str | None
    text: str = Field(min_length=1, max_length=1600)
    started_ms: int
    destination: Surface | Literal["all"]
    audience: bool
    font: str
    bold: bool
    color: str


class ShowLayers(BaseModel):
    slide_ticker: RunningTicker | None = Field(default=None, exclude_if=lambda value: value is None)
    timers: dict[Surface, ShowTimer] = Field(default_factory=dict)
    message: str = ""
    stage_note: str = ""
    stage_next: bool = True
    template: StageTemplate | None = None
    hidden: bool = False
    clock_ms: int | None = None
    stage_mode: StageMode = "standard"
    follow_audience_timer: bool = False
    props: list[ActiveProp] = Field(default_factory=list)
    prop: MediaAsset | None = None

    def cleared(self) -> "ShowLayers":
        return ShowLayers(stage_next=self.stage_next, stage_mode=self.stage_mode, template=self.template, hidden=True)

    def for_screen(self, surface: Surface) -> "ShowLayers":
        if surface == "stage":
            layers = self.cleared()
            layers.hidden = self.hidden
            layers.clock_ms = self.clock_ms
            layers.stage_note = self.stage_note
            layers.follow_audience_timer = self.follow_audience_timer
        else:
            layers = ShowLayers(message=self.message, prop=self.prop, clock_ms=self.clock_ms,
                                props=[cue for cue in self.props if surface in cue.prop.targets])
            ticker = self.slide_ticker
            if ticker and ticker.destination in ("all", surface) and (surface != "audience" or ticker.audience):
                layers.slide_ticker = ticker
        if surface in self.timers:
            layers.timers[surface] = self.timers[surface]
        return layers


class ShowMacro(BaseModel):
    id: UUID
    name: ShortText
    layers: Annotated[list[Layer], Field(min_length=1, max_length=6)]
