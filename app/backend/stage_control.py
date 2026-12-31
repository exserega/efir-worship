"""У сохранённого шаблона и опубликованного на экран снимка разный срок жизни."""

from backend.domain import Output, StageScreen, State
from backend.show_layers import ShowLayers, ShowTimer
from backend.stage_models import AssignTemplate, StageOperation


class InvalidCommand(Exception):
    pass


def all_outputs(state: State):
    return [*state.outputs.values(), *(stage.output for stage in state.stages)]


def set_timer(layers: ShowLayers, timer: ShowTimer | None, follow: bool):
    layers.follow_audience_timer = follow
    if timer is None:
        layers.timers.pop("stage", None)
    else:
        layers.hidden = False
        layers.timers["stage"] = timer.model_copy()


def switch_stage(state: State, screen: StageScreen, enabled: bool):
    if not state.armed:
        for output in all_outputs(state):
            output.enabled = False
    layers = screen.output.layers
    screen.output = state.program.model_copy(deep=True) if enabled else Output(enabled=False)
    layers.stage_note = state.program.layers.stage_note if enabled else ""
    screen.output.layers = layers
    state.armed = any(out.enabled for out in all_outputs(state))


def edit_stage(state: State, op: StageOperation):
    templates = state.stage_templates
    if op.kind == "save":
        current = next((t for t in templates if t.id == op.template.id), None)
        if current != op.previous:
            raise InvalidCommand("Макет уже изменён. Откройте его снова или сохраните копию.")
        if any(t.id != op.template.id and t.name.casefold() == op.template.name.casefold() for t in templates):
            raise InvalidCommand("Название макета уже используется")
        if current:
            templates[templates.index(current)] = op.template
        else:
            templates.append(op.template)
        if op.apply:
            edit_stage(state, AssignTemplate(kind="assign", screen=op.screen, template_id=op.template.id))
        return
    if op.kind in ("delete", "assign"):
        template = next((t for t in templates if t.id == op.template_id), None)
        if not template:
            raise InvalidCommand("Макет отсутствует")
        if op.kind == "delete":
            layers = [state.program.layers, *(s.output.layers for s in state.stages)]
            if any(layer.template and layer.template.id == template.id for layer in layers):
                raise InvalidCommand("Выберите другой макет на всех назначенных экранах перед удалением")
            templates.remove(template)
            return
    screen = next((s for s in state.stages if s.id == op.screen), None)
    if op.kind in ("create", "rename"):
        if op.name.casefold() == "основная сцена" or any(s.id != op.screen and s.name.casefold() == op.name.casefold() for s in state.stages):
            raise InvalidCommand("Название экрана уже используется")
        if op.kind == "create":
            if screen:
                raise InvalidCommand("Экран уже существует")
            state.stages.append(StageScreen(id=op.screen, name=op.name))
            return
    if op.kind == "assign":
        if op.screen and not screen:
            raise InvalidCommand("Экран отсутствует")
        for output in [screen.output] if screen else [state.program, state.outputs["stage"]]:
            output.layers.template = template.model_copy(deep=True)
            output.layers.stage_next = True
            output.layers.stage_mode = "standard"
            output.layers.hidden = False
        return
    if not screen:
        raise InvalidCommand("Экран отсутствует")
    layers = screen.output.layers
    if op.kind == "rename":
        screen.name = op.name
    elif op.kind == "remove":
        if screen.output.enabled and state.armed:
            raise InvalidCommand("Перед удалением выключите экран")
        state.stages.remove(screen)
    elif op.kind == "switch":
        switch_stage(state, screen, op.value)
    elif op.kind == "preset":
        layers.stage_mode, layers.stage_next = op.mode, op.next_slide
        layers.template, layers.hidden = None, False
    elif op.kind == "timer":
        timer = next((t for t in state.timers if t.id == op.timer_id), None)
        if op.timer_id and (not timer or op.follow_audience):
            raise InvalidCommand("Проверьте выбор таймера")
        set_timer(layers, state.program.layers.timers.get("audience") if op.follow_audience else timer, op.follow_audience)
