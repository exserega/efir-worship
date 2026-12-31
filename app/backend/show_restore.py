"""«Вернуть как было». Кадр до последней смены показа хранится в памяти до перезапуска сервера."""
from dataclasses import dataclass
from typing import TYPE_CHECKING, Any

from backend.domain import Output, State
from backend.slide_playback import cancel_advance
from backend.stage_control import InvalidCommand, all_outputs

if TYPE_CHECKING:
    from backend.library_repository import Library

# Включение экранов и правка сцены меняют состав выходов. Прежний кадр к ним уже не относится.
STRUCTURE = {"arm", "screen", "stage_edit"}
CONTENT = ("base", "overlay", "base_next", "base_id", "base_item_id", "base_presentation_id",
           "language_following", "language_take", "live_pair")


@dataclass(frozen=True)
class ShowPoint:
    """Прежнее состояние не изменяется: каждая команда работает со своей копией."""
    state: State
    at_ms: int
    # Место в плане, которое открыла команда показа. Переход оператора не отменяем.
    moved_to: tuple | None


def place(state: State):
    active = state.library
    return active and (active.plan_id, active.presentation_id, active.item_id)


def routes(state: State):
    return state.armed, *(output.enabled for output in all_outputs(state)), *(s.id for s in state.stages)


def picture(output: Output) -> list[Any]:
    """Видимое содержимое без счётчиков, паузы ролика и служебных отметок показа."""
    base, media, layers = output.base, output.media, output.layers
    ticker = layers.slide_ticker
    return [
        output.base_id, output.base_item_id, base and base.model_copy(update={"take_id": None}), output.overlay,
        media and (media.asset.id, media.clip, media.fit), layers.message, layers.stage_note, layers.hidden,
        layers.stage_mode, layers.stage_next, layers.prop, {k: t.id for k, t in layers.timers.items()},
        [(cue.prop, cue.ends_ms) for cue in layers.props], ticker and (ticker.source_id, ticker.text),
    ]


def pictures(state: State):
    return [picture(output) for output in (state.program, *all_outputs(state))]


def describe(output: Output) -> str:
    material = output.overlay or output.base
    if material:
        words = material.reference if material.kind == "scripture" else ""
        words = words or next((line.strip() for line in material.text.splitlines() if line.strip()), "")
        return (words or material.title)[:80]
    if output.media:
        return output.media.asset.name[:80]
    return "Пустой экран"


def next_point(point: ShowPoint | None, before: State, after: State, action: str, now_ms: int) -> ShowPoint | None:
    changed = pictures(before) != pictures(after)
    if routes(before) != routes(after) or (action in STRUCTURE and changed):
        return None
    if not changed:
        return point
    moved = place(after) if place(before) != place(after) else None
    return ShowPoint(before, now_ms, moved)


def bring_back(output: Output, saved: Output, state: State, at_ms: int, now_ms: int):
    for name in CONTENT:
        setattr(output, name, getattr(saved, name))
    current, media = output.media, saved.media
    same = current and media and (current.asset.id, current.clip) == (media.asset.id, media.clip)
    if same:
        # Ролик не прерывался. Возвращаем только масштаб, чтобы изображение не перескочило.
        output.media = current.model_copy(update={"fit": media.fit})
    elif media:
        output.media = media.model_copy(deep=True, update={"start_ms": media.start_ms + now_ms - at_ms})
        if media.paused_ms is not None:
            output.media.paused_ms = media.paused_ms + now_ms - at_ms
    else:
        output.media = None
    template = output.layers.template
    output.layers = saved.layers.model_copy(deep=True)
    output.layers.template = template
    output.layers.props = [cue for cue in output.layers.props if cue.ends_ms is None or cue.ends_ms > now_ms]
    timers = {timer.id: timer for timer in state.timers}
    output.layers.timers = {surface: timers[timer.id].model_copy() for surface, timer in saved.layers.timers.items()
                            if timer.id in timers}


def restore_show(library: "Library", state: State, point: ShowPoint | None, now_ms: int):
    if point is None:
        raise InvalidCommand("Возвращать нечего. Показ не менялся.")
    saved = point.state
    bring_back(state.program, saved.program, state, point.at_ms, now_ms)
    for surface, output in state.outputs.items():
        bring_back(output, saved.outputs[surface], state, point.at_ms, now_ms)
    stages = {stage.id: stage.output for stage in saved.stages}
    for stage in state.stages:
        bring_back(stage.output, stages[stage.id], state, point.at_ms, now_ms)
    cancel_advance(state)
    state.slide_warning = ""
    if point.moved_to and point.moved_to == place(state):
        try:
            library.activate(state, *place(saved))
        except InvalidCommand:
            # Прежнюю позицию удалили из плана. Кадр возвращаем, открытое место оставляем.
            pass
