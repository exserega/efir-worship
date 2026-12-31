"""«Дальше» и «Назад» от показанного слайда. Адрес следующего кадра определяет сервер."""
from typing import TYPE_CHECKING

from backend.domain import Publish, ShowPlace, State, StepShow
from backend.presentation_versions import SLIDES
from backend.stage_control import InvalidCommand

if TYPE_CHECKING:
    from backend.library_repository import Library


def neighbor(slides, direction):
    return next((s for s in slides[::direction] if not s.disabled), None)


def remember_place(before: State, after: State, action: str):
    """Слайд сняли, но песня продолжается. «Дальше» пойдёт от этого места."""
    shown = before.program
    if after.program.base_id or action in ("clear", "clear_to_logo"):
        after.step_from = None
    elif shown.base_id:
        after.step_from = ShowPlace(slide_id=shown.base_id, item_id=shown.base_item_id,
                                    presentation_id=shown.base_presentation_id)


def step_publish(library: "Library", state: State, command: StepShow) -> Publish:
    """Соседний слайд песни, а на её краю — слайд соседней презентации плана."""
    program, active = state.program, state.library
    place = ShowPlace(slide_id=program.base_id, item_id=program.base_item_id,
                      presentation_id=program.base_presentation_id) if program.base_id else state.step_from
    if not place:
        raise InvalidCommand("На экране нет слайда. Выберите, с какого продолжить.")
    if (place.item_id and active.item_id != place.item_id
            and any(i.id == place.item_id for i in active.items)):
        library.prepare_item(state, place.item_id)
        active = state.library
    index = next((i for i, s in enumerate(state.plan) if s.id == place.slide_id), None)
    if index is None or place.presentation_id not in (None, active.presentation_id):
        raise InvalidCommand("Показанного слайда нет в открытой презентации. Выберите, с какого продолжить.")
    fields = dict(action="publish", targets="program", id=command.id, epoch=command.epoch,
                  revision=command.revision, owner=command.owner)
    rest = state.plan[index + 1:] if command.direction == 1 else state.plan[:index]
    if slide := neighbor(rest, command.direction):
        return Publish(slide_id=slide.id, **fields)

    position = next((i for i, item in enumerate(active.items) if item.id == active.item_id), None)
    if position is not None:
        around = active.items[position + 1:] if command.direction == 1 else active.items[:position][::-1]
        for item in around:
            if not item.presentation_id:
                continue
            slides = SLIDES.validate_json(library.presentation(item.presentation_id)["slides"])
            if slide := neighbor(slides, command.direction):
                return Publish(slide_id=slide.id, item_id=item.id, **fields)
    raise InvalidCommand("Это последний слайд плана." if command.direction == 1 else "Это первый слайд плана.")
