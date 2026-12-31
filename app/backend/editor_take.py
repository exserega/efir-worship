"""Адресный показ снимка редактора без записи черновика в библиотеку."""

from backend.domain import EditorClear, EditorTake, State, output_frame
from backend.materials import Material
from backend.stage_control import InvalidCommand, all_outputs


def check_snapshot(state: State, surface: str, presentation_id: str, slide_id: str):
    output = state.outputs[surface]
    if (not state.armed or not output.enabled or output.black or output.frozen or not output.base or
            output.base_id != slide_id or output.base_presentation_id != presentation_id or output.overlay or
            output.layers.hidden or (output.media and output.media.clip) or not output_frame(state, surface).material):
        raise InvalidCommand("На выходе уже другой кадр. Проверьте показ.")


def editor_clear(state: State, command: EditorClear):
    # Отдельная команда не может стать показом черновика на старом сервере.
    if not state.library or command.presentation_id != state.library.presentation_id:
        raise InvalidCommand("Открыта другая презентация. Проверьте выбранный слайд.")
    check_snapshot(state, "audience", command.presentation_id, command.slide_id)
    output = state.outputs["audience"]
    output.layers.slide_ticker = None
    output.base = output.base_next = None
    output.base_id = output.base_item_id = output.base_presentation_id = None


def editor_take(state: State, command: EditorTake):
    slide, surface = command.slide, command.surface
    if not state.library or command.presentation_id != state.library.presentation_id:
        raise InvalidCommand("Открыта другая презентация. Проверьте выбранный слайд.")
    index = next((i for i, s in enumerate(state.plan) if s.id == slide.id), None)
    if slide.disabled or (index is not None and state.plan[index].disabled):
        raise InvalidCommand("Слайд отключён")
    if not slide.id.strip() or len(slide.id) > 160:
        raise InvalidCommand("Проверьте идентификатор слайда")
    if slide.view and (slide.view.destination not in ("all", surface) or
                       surface == "audience" and slide.view.audience == "media"):
        raise InvalidCommand("В свойствах слайда выбрано другое назначение")
    output = state.outputs[surface]
    active = state.armed and output.enabled
    if command.refresh:
        check_snapshot(state, surface, command.presentation_id, slide.id)
    if not active:
        # Подключаем только запрошенный выход. Не публикуем промежуточный кадр программы.
        output = state.program.model_copy(deep=True)
    if output.black or output.frozen:
        raise InvalidCommand("Сначала снимите затемнение или удержание на пульте")
    if surface == "stage" and not output.layers.template and output.layers.stage_mode == "timer":
        raise InvalidCommand("На сцене выбран таймер. Выберите макет со слайдами.")
    if not active:
        if not state.armed:
            for other in all_outputs(state):
                other.enabled = False
        output.enabled = True
        state.outputs[surface] = output
        state.armed = True
    if not command.refresh:
        output.base_next = next((s for s in state.plan[index + 1:] if not s.disabled), None) if index is not None else None
        output.layers.hidden = False
        output.overlay = None
        if output.media and output.media.clip:
            output.media = None
        elif output.media:
            output.media.pending = []
    output.base_id = slide.id
    output.base_presentation_id = command.presentation_id
    output.base_item_id = state.library.item_id
    output.base = Material.model_validate(slide.model_dump()).model_copy(
        update={"take_id": command.id.hex if slide.view else None}
    )
