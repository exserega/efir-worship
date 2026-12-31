"""Показ оверлеев, независимый от публикации слайда и смены открытой презентации."""

from backend.domain import State
from backend.prop_models import ActiveProp, DEFAULT_COLLECTION, QR_COLLECTION, PropCollection, PropOperation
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
        if group.id == QR_COLLECTION:
            raise InvalidCommand("Слайдами перевода управляет панель перевода")
        if any(c.id != group.id and c.name.casefold() == group.name.casefold() for c in collections.values()):
            raise InvalidCommand("Коллекция с таким названием уже есть")
        collections[group.id] = group
        if len(collections.keys() - {QR_COLLECTION}) > 100:
            raise InvalidCommand("Можно создать до 100 коллекций")
        state.prop_collections = list(collections.values())
        return
    if op.kind == "delete_collection":
        if op.id in (DEFAULT_COLLECTION, QR_COLLECTION) or op.id not in collections:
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
        if op.previous and bool(op.previous.qr) != bool(op.prop.qr):
            raise InvalidCommand("Нельзя изменить назначение оверлея")
        if op.prop.qr and QR_COLLECTION not in collections:
            group = PropCollection(id=QR_COLLECTION, name="Слайды перевода")
            state.prop_collections.append(group)
            collections[group.id] = group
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
        if item.qr:
            if collections[op.collection].single:
                raise InvalidCommand("Проверьте режим коллекции слайдов перевода")
            current = next((key for key, cue in active.items() if cue.prop.qr), None)
            if op.replace_qr != current:
                raise InvalidCommand("Слайд перевода изменился. Проверьте показ в зале.")
            if current is not None:
                del active[current]
        elif op.replace_qr is not None:
            raise InvalidCommand("Для замены выберите слайд перевода")
        elif not item.blocks:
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
