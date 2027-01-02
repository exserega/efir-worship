"""Выбор текста на снимке. Не запускает повторно действия слайда."""
from backend.stage_control import InvalidCommand


def render(material, pair):
    if not material or not material.languages or not pair:
        return material
    data = material.languages
    codes = pair.split("-")
    key = next((lang for lang in codes if lang in data.phrase.texts), data.phrase.original)
    if len(codes) == 2 and all(c in data.phrase.texts for c in codes):
        key = pair
    option = data.variants.get(key)
    if not option or not material.style:
        raise InvalidCommand("Для этой фразы нет готовой разбивки. Проверьте переводы.")
    style = material.style.model_copy(update={"composition": option.composition})
    return material.model_copy(update={"text": option.text, "style": style})


def stage_output(state, output):
    return output is state.outputs["stage"] or any(s.output is output for s in state.stages)


def stage_copy(program):
    output = program.model_copy(deep=True)
    if output.base and output.base.languages:
        primary = (output.live_pair or output.base.languages.pair).split("-")[0]
        output.base = render(output.base, primary)
        if output.language_following:
            output.base_next = render(output.base_next, primary)
    return output


def forget_lost_languages(db, presentation, slides):
    """Позиция плана могла выбрать язык, которого в песне больше нет. Тогда показ снова берёт пару самой песни."""
    codes = {code for slide in slides if slide.languages for code in slide.languages.phrase.texts}
    if not codes:
        return
    chosen = db.execute("""
        SELECT lang.item_id, lang.pair FROM item_languages lang
        JOIN service_items item ON item.id=lang.item_id WHERE item.presentation_id=?
    """, (presentation,)).fetchall()
    for item, pair in chosen:
        if not codes.issuperset(pair.split("-")):
            db.execute("DELETE FROM item_languages WHERE item_id=?", (item,))


def publish_language(state, output, command, material, following):
    library = state.library
    item = library.item_id if library else None
    pid = library.presentation_id if library else None
    same = (output.base_id and output.base_item_id == item and output.base_presentation_id == pid)
    pair = output.live_pair if same else None
    output.language_following = bool(material.languages and following and following.languages)
    if material.languages:
        preset = next((i.song_pair for i in library.items if i.id == item), None) if library else None
        order = pair or preset or material.languages.pair
        if stage_output(state, output):
            order = order.split("-")[0]
        chosen = material.languages.model_copy(update={"pair": order})
        output.base = render(material.model_copy(update={"languages": chosen}), order)
        output.base_next = render(following, order)
        output.language_take = command.id.hex
    else:
        output.base, output.base_next = material, following
        output.language_take = None
    output.live_pair = pair
    output.base_id, output.base_item_id, output.base_presentation_id = command.slide_id, item, pid


def select_languages(state, command):
    output = state.program if command.surface == "program" else state.outputs["obs"]
    if (not output.enabled or not output.base or not output.base.languages or not output.language_take
            or output.base_item_id != command.item_id or output.base_id != command.slide_id
            or output.base_presentation_id != command.presentation_id):
        raise InvalidCommand("В программе уже другой кадр. Проверьте текущую фразу.")
    if len(set(command.pair.split("-"))) != len(command.pair.split("-")):
        raise InvalidCommand("Выберите два разных языка.")
    targets = [output]
    if output is state.program and state.armed:
        linked = [state.outputs["audience"], state.outputs["stage"], *(s.output for s in state.stages)]
        targets.extend(o for o in linked if o.enabled and o.language_take == output.language_take
                       and o.base_id == output.base_id and o.base and o.base.languages)
    for target in targets:
        order = command.pair.split("-")[0] if stage_output(state, target) else command.pair
        target.live_pair = order
        target.base = render(target.base, order)
        if target.layers.slide_ticker and target.base.view and target.base.view.ticker and target.base.text:
            target.layers.slide_ticker = target.layers.slide_ticker.model_copy(update={"text": target.base.text})
        # В конце песни следующий кадр принадлежит другой позиции и имеет собственную пару.
        if target.language_following and target.base_next and target.base_next.languages:
            target.base_next = render(target.base_next, order)
