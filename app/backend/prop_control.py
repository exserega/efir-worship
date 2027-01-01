"""Показ оверлеев, независимый от публикации слайда и смены открытой презентации."""

from backend.domain import State
from backend.prop_models import ActiveProp, DEFAULT_COLLECTION, PropOperation
from backend.stage_control import InvalidCommand


def sync_props(state: State):
    for surface in ("audience", "obs"):
        output = state.outputs[surface]
        if state.armed and output.enabled:
            output.layers.props = [
                cue.model_copy(deep=True) for cue in state.program.layers.props if surface in cue.prop.targets
            ]


def edit_props(state: State, op: PropOperation, now: int):
    collections = {item.id: item for item in state.prop_collections}
    items = {item.id: item for item in state.props}
    active = {cue.prop.id: cue for cue in state.program.layers.props}
    if op.kind == "collection":
        group = op.collection
        if any(c.id != group.id and c.name.casefold() == group.name.casefold() for c in collections.values()):
            raise InvalidCommand("Коллекция с таким названием уже есть")
        collections[group.id] = group
        if len(collections) > 100:
            raise InvalidCommand("Можно создать до 100 коллекций")
        state.prop_collections = list(collections.values())
        return
    if op.kind == "delete_collection":
        if op.id == DEFAULT_COLLECTION or op.id not in collections:
            raise InvalidCommand("Эту коллекцию нельзя удалить")
        state.prop_collections.remove(collections[op.id])
        for item in state.props:
            if op.id in item.collections:
                item.collections.remove(op.id)
                if not item.collections:
                    item.collections.append(DEFAULT_COLLECTION)
        return
    if op.kind == "save":
        if items.get(op.prop.id) != op.previous:
            raise InvalidCommand("Оверлей изменился. Откройте его заново.")
        if not set(op.prop.collections) <= collections.keys():
            raise InvalidCommand("Коллекция отсутствует")
        items[op.prop.id] = op.prop
        if len(items) > 500:
            raise InvalidCommand("Можно сохранить до 500 оверлеев")
        state.props = list(items.values())
        return
    if op.id not in items:
        raise InvalidCommand("Оверлей отсутствует")
    item = items[op.id]
    if op.kind == "delete":
        if op.id in active:
            raise InvalidCommand("Сначала снимите оверлей с показа")
        state.props.remove(item)
        return
    if op.kind == "show":
        if op.collection not in item.collections:
            raise InvalidCommand("Оверлей отсутствует в этой коллекции")
        if not item.blocks:
            raise InvalidCommand("Добавьте объект в редакторе оверлея")
        if collections[op.collection].single:
            active.clear()
        active.pop(item.id, None)
        active[item.id] = ActiveProp(prop=item.model_copy(deep=True), started_ms=now,
                                     ends_ms=now + item.seconds * 1000 if item.seconds else None)
    elif op.kind == "hide":
        active.pop(op.id, None)
    else:
        cue = active.get(op.id)
        if not cue or not cue.prop.seconds:
            raise InvalidCommand("Автоочистка не запущена")
        if op.kind == "pause" and cue.ends_ms is not None:
            cue.paused_ms, cue.ends_ms = max(0, cue.ends_ms - now), None
        elif op.kind == "resume" and cue.paused_ms is not None:
            cue.ends_ms, cue.paused_ms = now + cue.paused_ms, None
    state.program.layers.props = list(active.values())
    sync_props(state)
