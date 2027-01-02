"""Проекция опубликованного снимка на конкретный выход."""

from typing import TYPE_CHECKING, Literal
from uuid import UUID

from pydantic import BaseModel, Field

from backend.materials import Material, Slide
from backend.media import MediaCue
from backend.preferences import AudienceShape
from backend.show_layers import ShowLayers

if TYPE_CHECKING:
    from backend.domain import State

Display = Literal["audience", "stage", "obs", "scripture"]


class Frame(BaseModel):
    audience_shape: AudienceShape | None = Field(default=None, exclude_if=lambda value: value is None)
    layers: ShowLayers = Field(default_factory=ShowLayers)
    epoch: str
    revision: int
    surface: Display
    mode: Literal["offline", "black", "frozen", "live"]
    material: Material | None
    next_slide: Slide | None = None
    media: MediaCue | None = None


def output_frame(state: "State", surface: Display, stage_id: UUID | None = None) -> Frame:
    if surface == "scripture":
        return Frame(
            epoch=state.epoch, revision=state.revision, surface=surface,
            mode="live" if state.scripture else "offline", material=state.scripture,
        )
    output = state.outputs[surface]
    if stage_id is not None:
        output = next((screen.output for screen in state.stages if screen.id == stage_id), None)
        if not output or surface != "stage":
            return Frame(epoch=state.epoch, revision=state.revision, surface=surface, mode="offline", material=None)
    mode, material = "live", output.overlay or output.base
    upcoming = output.base_next if surface == "stage" else None
    media = output.media
    if not state.armed or not output.enabled:
        mode, material, upcoming, media = "offline", None, None, None
    elif output.black:
        mode, material, upcoming, media = "black", None, None, None
    elif output.frozen:
        mode, material = "frozen", output.held
        upcoming = output.held_next if surface == "stage" else None
        media = output.held_media
    if surface == "obs" and media and not media.clip and not state.preferences.obs_background:
        # В OBS слова ложатся на камеру, фон закрыл бы её. Кадр переднего плана показываем.
        media = None
    layers = ShowLayers()
    if mode in ("live", "frozen"):
        view = material.view if material else None
        if view:
            if view.destination not in ("all", surface) or surface == "audience" and view.audience == "media":
                material = None
            if surface == "audience" and view.audience == "slide":
                media = None
        selected = output.held_layers if output.frozen else output.layers
        layers = selected.for_screen(surface)
        if layers.template:
            media = None
        elif surface == "stage" and layers.stage_mode in ("timer", "lyrics"):
            media = None
            if layers.stage_mode == "timer":
                material = None
        if not layers.template and (not layers.stage_next or layers.stage_mode in ("slides", "timer")):
            upcoming = None
    if material and material.languages:
        material = material.model_copy(update={"languages": None})
    if upcoming:
        # Подсказка сцены не передаёт команды, сообщения и идентификаторы медиа.
        upcoming = upcoming.model_copy(update={"languages": None, "actions": None, "hotkey": "", "label": "", "label_color": None})
    return Frame(
        audience_shape=state.preferences.audience_shape if surface == "audience" else None,
        epoch=state.epoch, revision=state.revision, surface=surface, layers=layers,
        mode=mode, material=material, next_slide=upcoming, media=media,
    )
