"""Свойства медиавставки. В эфир попадает их снимок на момент запуска."""

from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

Inset = int | float
MediaFit = Literal["contain", "cover", "blur", "fill"]

OPTIONS_SCHEMA = (
    """CREATE TABLE IF NOT EXISTS media_options (
        asset_id TEXT PRIMARY KEY REFERENCES media_assets(id),
        original TEXT REFERENCES media_assets(id), settings TEXT NOT NULL,
        archived INTEGER NOT NULL DEFAULT 0, renamed INTEGER NOT NULL DEFAULT 0)""",
    """CREATE TABLE IF NOT EXISTS media_hidden_entries (
        playlist TEXT, entry TEXT, PRIMARY KEY(playlist, entry))""",
    """CREATE TABLE IF NOT EXISTS media_follows (
        view TEXT, entry TEXT, target TEXT NOT NULL, PRIMARY KEY(view, entry))""",
    """CREATE TABLE IF NOT EXISTS media_changes (
        id TEXT PRIMARY KEY, payload TEXT NOT NULL, result TEXT NOT NULL)""",
)


class MediaMarker(BaseModel, extra="forbid", allow_inf_nan=False):
    at: float = Field(ge=0, le=604800)
    label: str = Field(max_length=60)
    color: Literal["blue", "gold", "green", "red"] = "blue"


class MediaOptions(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)
    audio_playback: Literal["once", "loop", "next"] = "once"
    sound_effect: bool = False
    foreground: bool = False
    fit: MediaFit | None = None
    align: Literal["center", "left", "right", "top", "bottom"] = "center"
    flip_x: bool = False
    flip_y: bool = False
    rotation: Literal[0, 90, 180, 270] = 0
    zoom: float = Field(default=1, ge=1, le=4)
    alpha: Literal["straight", "premultiplied", "opaque"] = "straight"
    transition: Literal["cut", "instant", "fade", "wipe", "push", "scatter", "iris", "zoom", "slide_up",
                        "curtain", "diagonal", "blur", "blinds"] = "cut"
    transition_ms: int = Field(default=500, ge=100, le=10000)
    playback: Literal["auto", "once", "loop", "count", "time"] = "auto"
    count: int = Field(default=2, ge=1, le=999)
    seconds: float = Field(default=10, ge=0.1, le=86400)
    soft: bool = False
    soft_ms: int = Field(default=450, ge=100, le=10000)
    poster_time: float | None = Field(default=None, ge=0, le=604800)
    end: Literal["hold", "clear", "black", "fade_clear", "fade_black"] = "hold"
    duration: float = Field(default=0, ge=0, le=604800)
    delay: float = Field(default=0, ge=0, le=3600)
    start: float = Field(default=0, ge=0, le=604800)
    stop: float = Field(default=0, ge=0, le=604800)
    rate: float = Field(default=1, ge=0.25, le=4)
    volume: int = Field(default=100, ge=0, le=100)
    brightness: int = Field(default=100, ge=0, le=200)
    saturation: int = Field(default=100, ge=0, le=200)
    contrast: int = Field(default=100, ge=0, le=200)

    markers: list[MediaMarker] = Field(default_factory=list, max_length=100, exclude_if=lambda v: not v)
    blur: float = Field(default=0, ge=0, le=30, exclude_if=lambda v: not v)
    hue: int = Field(default=0, ge=-180, le=180, exclude_if=lambda v: not v)
    invert: bool = Field(default=False, exclude_if=lambda v: not v)
    crop: tuple[Inset, Inset, Inset, Inset] | None = Field(default=None, exclude_if=lambda v: v is None)

    def mode(self, foreground):
        return ("once" if foreground else "loop") if self.playback == "auto" else self.playback

    def length_ms(self, kind, foreground):
        if kind == "image":
            return round(self.duration * 1000) or None
        mode = self.mode(foreground)
        if mode == "loop":
            return None
        if mode == "time":
            return round(self.seconds * 1000)
        if not self.duration:
            return None
        length = ((self.stop or self.duration) - self.start) / self.rate
        return max(1, round(length * 1000 * (self.count if mode == "count" else 1)))
