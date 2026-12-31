from uuid import uuid4

from backend.domain import Command, EditSlide, Output, ShowLayers, Slide, State
from backend.language_control import publish_language, select_languages, stage_copy
from backend.media import MediaAsset, MediaCue
from backend.editor_take import editor_clear, editor_take
from backend.media_playback import start_media
from backend.prop_control import edit_props
from backend.slide_playback import cancel_advance, clear_layers, play_slide_ticker, publish_actions, start_current_ticker
from backend.song_layout import AdditionalText
from backend.stage_control import InvalidCommand, all_outputs, edit_stage
from backend.timer_control import edit_timer


def video_transport(media: MediaCue, operation: str, now_ms: int) -> MediaCue:
    if operation == "restart":
        update = {"finished": False, "start_ms": now_ms, "paused_ms": now_ms if media.paused_ms is not None else None}
    elif operation == "pause" and media.paused_ms is None:
        update = {"paused_ms": now_ms}
    elif operation == "resume" and media.paused_ms is not None:
        update = {"start_ms": media.start_ms + now_ms - media.paused_ms, "paused_ms": None}
    else:
        return media
    return media.model_copy(update=update)


def validate_deck(slides: list[Slide]):
    ids = {slide.id for slide in slides}
    if len(ids) != len(slides) or any(not key.strip() or len(key) > 160 for key in ids):
        raise InvalidCommand("Проверьте идентификаторы слайдов в презентации")
    keys = [s.hotkey for s in slides if s.hotkey]
    if len(set(keys)) != len(keys):
        raise InvalidCommand("Эта клавиша уже назначена другому слайду")


def apply_song_styles(plan: list[Slide], command: EditSlide):
    targets = {slide.id: i for i, slide in enumerate(plan) if slide.id != command.slide_id}
    for identifier, boxes in command.song_styles.items():
        slide = plan[targets[identifier]] if identifier in targets else None
        layout = slide.style.composition if slide and slide.kind == "song" and slide.style else None
        if not layout or len(boxes) != 1 + len(layout.additional):
            raise InvalidCommand("Состав блоков изменился. Проверьте слайды песни.")
    for identifier, boxes in command.song_styles.items():
        index = targets[identifier]
        # Опубликованный кадр может ссылаться на тот же объект. Заменяем слайд целиком.
        slide = plan[index].model_copy(deep=True)
        layout = slide.style.composition
        layout.primary = boxes[0]
        # Текст всегда берётся из текущего слайда, даже при вставке чужого оформления.
        layout.additional = [
            AdditionalText(**box.model_dump(), text=old.text)
            for old, box in zip(layout.additional, boxes[1:], strict=True)
        ]
        plan[index] = slide


def logo_layers(layers: ShowLayers) -> ShowLayers:
    cleared = layers.cleared()
    if (timer := layers.timers.get("stage")) is not None:
        cleared.timers["stage"] = timer
    return cleared


def clear_to_logo(state: State, outputs: list[Output], logo: MediaAsset | None, now_ms: int):
    chosen = state.preferences.logo_targets
    logo_outputs = [state.outputs[surface] for surface in chosen]
    if "audience" in chosen:
        # Программа отражает зал только когда он выбран, иначе включение зала командой
        # screen скопирует в него логотип, которого оператор не выбирал.
        logo_outputs.append(state.program)
    if "stage" in chosen:
        logo_outputs.extend(screen.output for screen in state.stages)
    for screen in state.stages:
        if not screen.output.enabled:
            screen.output.layers = logo_layers(screen.output.layers)
    # Логотип — статичная картинка. Параметры показа конкретного файла (задержка,
    # автопереход) относятся к слайдам и роликам и логотипа не касаются.
    still = logo.model_copy(update={"options": None}) if logo is not None else None
    for output in outputs:
        output.layers = logo_layers(output.layers)
        output.base = output.overlay = output.base_next = None
        output.base_id = output.base_item_id = output.base_presentation_id = None
        is_target = still is not None and any(output is candidate for candidate in logo_outputs)
        shown = output.media
        if is_target and shown is not None and not shown.clip and shown.fit == "contain" and shown.asset.id == still.id:
            # Логотип уже показан этим выходом — не перезапускаем переход появления.
            continue
        output.media = None
        if is_target:
            start_media(output, still, now_ms, False, "contain", ())


def apply_command(state: State, command: Command, *, now_ms: int, media: MediaAsset | None = None, pending=(),
                  missing=()):
    action = command.action
    if action == "start_slide_ticker":
        start_current_ticker(state, command, now_ms)
        return
    if action == "languages":
        select_languages(state, command)
        return
    if action in ("arm", "screen", "clear", "clear_to_logo", "clear_slide", "overlay", "save_deck", "edit", "move",
                  "remove", "place_slide", "duplicate", "add", "black", "freeze", "cancel_advance", "run_macro") or (
            action == "background" and command.clip):
        interrupted = action == "overlay" and command.targets == "program" and state.advance_ms is not None
        cancel_advance(state)
        if interrupted:
            state.slide_warning = "Автопоказ остановлен, потому что показан стих. Запустите его снова после стиха."
    if action == "cancel_advance":
        state.slide_warning = ""
        return
    if action in ("editor_clear", "editor_stop_clear"):
        if action == "editor_clear" and state.advance_ms is not None:
            raise InvalidCommand("Сначала остановите автопереход программы.")
        editor_clear(state, command)
        if action == "editor_stop_clear":
            cancel_advance(state)
        return
    if action == "editor_take":
        editor_take(state, command)
        play_slide_ticker(state.outputs[command.surface], now_ms)
        return
    if action == "prop_edit":
        edit_props(state, command.operation, now_ms)
        return
    if action == "stage_edit":
        edit_stage(state, command.operation)
        return
    if action == "stage_layout":
        for output in (state.program, state.outputs["stage"]):
            output.layers.template, output.layers.hidden = None, False
            output.layers.stage_mode = command.mode
            output.layers.stage_next = command.next_slide
        return
    if action == "clear_timers":
        # Удержанные кадры, настройки повтора зала и сами отсчёты остаются прежними.
        for output in (state.program, *all_outputs(state)):
            output.layers.timers.clear()
        return
    if action in ("route_timer", "save_timer", "timer_control", "adjust_timer", "set_timer_remaining"):
        edit_timer(state, command, now_ms)
        return
    if action == "save_macro":
        state.macros = [item for item in state.macros if item.id != command.macro.id] + [command.macro]
        return
    if action in ("run_macro", "delete_macro"):
        macro = next((item for item in state.macros if item.id == command.macro_id), None)
        if macro is None:
            raise InvalidCommand("Макрос отсутствует")
        if action == "delete_macro":
            state.macros.remove(macro)
            return
    if action == "save_verse_templates":
        state.verse_templates = command.templates.copy()
        return
    if action == "save_preferences":
        state.preferences = command.preferences.model_copy(deep=True)
        return
    if action == "scripture":
        state.scripture = command.verse.material() if command.verse else None
        if state.scripture and "obs" in state.verse_templates:
            state.scripture.verse_templates = {"obs": state.verse_templates["obs"]}
        return
    if action == "screen":
        if not state.armed:
            for target in all_outputs(state):
                target.enabled = False
        if command.value and command.surface == "stage":
            state.outputs["stage"] = stage_copy(state.program)
        else:
            state.outputs[command.surface] = state.program.model_copy(deep=True) if command.value else Output(enabled=False)
        state.armed = any(target.enabled for target in all_outputs(state))
        return
    if action == "arm":
        for target in state.outputs.values():
            target.enabled = True
        state.armed = command.value
        if not command.value:
            state.program = Output(layers=state.program.layers.cleared())
            for screen in state.stages:
                screen.output = Output(enabled=False, layers=screen.output.layers.cleared())
            for output in state.outputs.values():
                output.base_presentation_id = output.base_item_id = None
                output.base, output.base_id, output.overlay, output.base_next = None, None, None, None
                output.frozen, output.held, output.held_next, output.held_base_id = False, None, None, None
                output.held_presentation_id = output.held_item_id = None
                output.media, output.held_media = None, None
                output.layers, output.held_layers = ShowLayers(), ShowLayers()
        return
    if action == "rename":
        state.title = command.title
        return
    if action == "save_deck":
        validate_deck(command.slides)
        state.plan = [slide.model_copy(deep=True) for slide in command.slides]
        return
    if action == "add":
        if len(state.plan) >= 300:
            raise InvalidCommand("В плане может быть до 300 слайдов")
        state.plan.append(Slide(id=uuid4().hex, section=command.section, **command.material.model_dump()))
        return
    if action in ("publish", "edit", "remove", "move", "place_slide", "duplicate"):
        index = next((i for i, slide in enumerate(state.plan) if slide.id == command.slide_id), None)
        if index is None:
            raise InvalidCommand("Слайд отсутствует в плане")
        if action == "edit":
            if command.song_styles:
                apply_song_styles(state.plan, command)
            group = state.plan[index].song_id if command.material.kind == "song" else None
            state.plan[index] = state.plan[index].model_copy(update={
                **dict(command.material), "song_id": group, "section": command.section,
                "view": command.material.view or state.plan[index].view,
            })
            return
        if action == "remove":
            state.plan.pop(index)
            return
        if action == "duplicate":
            if len(state.plan) >= 300:
                raise InvalidCommand("В плане может быть до 300 слайдов")
            copy = state.plan[index].model_copy(deep=True, update={"id": uuid4().hex, "reprise": None, "hotkey": ""})
            state.plan.insert(index + 1, copy)
            return
        if action == "place_slide":
            if command.anchor == command.slide_id:
                return
            slide = state.plan.pop(index)
            anchor = next((i for i, item in enumerate(state.plan) if item.id == command.anchor), None)
            if anchor is None:
                raise InvalidCommand("Место для слайда изменилось")
            state.plan.insert(anchor + int(command.after), slide)
            return
        if action == "move":
            destination = index + command.direction
            if 0 <= destination < len(state.plan):
                state.plan[index], state.plan[destination] = state.plan[destination], state.plan[index]
            return
    program = command.targets == "program"
    if not program and not state.armed and (action in ("publish", "overlay", "media_transport", "media_seek") or action == "background" and media is not None):
        raise InvalidCommand("Сначала начните эфир")
    if action == "background" and media is not None and media.kind == "audio":
        raise InvalidCommand("Выберите изображение или видео для фона")
    if action == "background" and command.clip and not media:
        raise InvalidCommand("Выберите изображение или ролик для переднего плана")
    outputs = ([state.program] + [o for o in state.outputs.values() if state.armed and o.enabled]) if program else [
        state.outputs[target] for target in dict.fromkeys(command.targets)
    ]
    if program or (action in ("black", "freeze") and command.include_stages):
        outputs.extend(s.output for s in state.stages if state.armed and s.output.enabled)
    if not outputs:
        raise InvalidCommand("Выберите хотя бы один выход")
    if action == "clear_to_logo":
        clear_to_logo(state, outputs, media, now_ms)
        return
    if action == "clear" and program:
        for screen in state.stages:
            if not screen.output.enabled:
                screen.output.layers = screen.output.layers.cleared()
    if action == "show_prop" and media and media.kind != "image":
        raise InvalidCommand("Для графики выберите изображение")
    if action == "publish":
        slide = state.plan[index]
        if slide.disabled:
            raise InvalidCommand("Слайд отключён. Включите его через меню слайда.")
        material = slide.model_copy(update={"take_id": command.id.hex}) if slide.view else slide
        following = next((s for s in state.plan[index + 1:] if not s.disabled), None)
        if command.autoplay:
            if not program or command.item_id:
                raise InvalidCommand("Запустите автопоказ в открытой презентации.")
            if command.autoplay.loop and following is None:
                following = next((s for s in state.plan[:index] if not s.disabled), None)
    # У старого пульта в команде паузы нет ID. Сверяем остальные выходы с программой до её изменения.
    transport_id = None
    if action in ("media_transport", "media_seek"):
        if command.asset_id:
            transport_id = command.asset_id.hex
        elif program and state.program.media:
            transport_id = state.program.media.asset.id
    for output in outputs:
        if action in ("publish", "overlay") or action == "show_note" and command.layer == "stage_note" and command.text:
            output.layers.hidden = False
        if action == "publish":
            if output.media and output.media.clip:
                output.media = None
            elif output.media:
                output.media.pending = []
            if material.kind == "scripture":
                material = material.model_copy(update={"verse_templates": state.verse_templates.copy()})
            publish_language(state, output, command, material, following)
            play_slide_ticker(output, now_ms)
            output.overlay = None
        elif action == "overlay":
            # Снимок программы можно направить на другой выход уже после сохранения новой темы.
            if output.media:
                output.media.pending = []
            templates = state.verse_templates.copy() if command.material.kind == "scripture" else {}
            output.overlay = command.material.model_copy(update={"verse_templates": templates})
        elif action == "background":
            if media:
                start_media(output, media, now_ms, command.clip, command.fit or "contain", pending)
            else:
                output.media = None
        elif action == "show_note":
            setattr(output.layers, command.layer, command.text)
        elif action == "show_prop":
            output.layers.prop = media
            if media is None:
                output.layers.props = []
        elif action == "run_macro":
            clear_layers(output, macro.layers)
        elif action in ("media_transport", "media_seek"):
            if output.frozen or output.black or not output.media or output.media.asset.kind != "video":
                if program and output is not state.program:
                    continue
                raise InvalidCommand("На этом выходе сейчас нет доступного видео")
            if transport_id and output.media.asset.id != transport_id:
                if program and output is not state.program:
                    continue
                raise InvalidCommand("Ролик на выходе изменился")
            if action == "media_seek":
                output.media.finished = False
                output.media.start_ms = now_ms - command.position_ms
                if output.media.paused_ms is not None:
                    output.media.paused_ms = now_ms
            elif command.operation == "stop":
                if not command.asset_id:
                    raise InvalidCommand("Укажите ролик для остановки")
                output.media = None
            else:
                output.media = video_transport(output.media, command.operation, now_ms)
        elif action == "black":
            output.black = command.value
        elif action == "freeze":
            if command.value and not output.frozen:
                output.held_layers = output.layers.model_copy(deep=True)
                output.held_layers.clock_ms = now_ms
                for timer in output.held_layers.timers.values():
                    if timer.ends_at_ms is not None:
                        timer.remaining_ms = max(0, timer.ends_at_ms - now_ms)
                        timer.ends_at_ms = None
                        timer.time_of_day = None
                output.held = output.overlay or output.base
                output.held_next = output.base_next
                output.held_base_id = None if output.overlay else output.base_id
                output.held_item_id = output.base_item_id if output.held_base_id else None
                output.held_presentation_id = output.base_presentation_id if output.held_base_id else None
                if output.media:
                    paused = output.media.paused_ms if output.media.paused_ms is not None else now_ms
                    output.held_media = output.media.model_copy(update={"paused_ms": paused})
            elif not command.value:
                output.held, output.held_next = None, None
                output.held_base_id = None
                output.held_presentation_id = output.held_item_id = None
                output.held_media = None
            output.frozen = command.value
        elif action == "dismiss":
            output.overlay = None
        elif action == "stop_slide_ticker":
            output.layers.slide_ticker = None
        elif action == "clear_slide":
            output.layers.slide_ticker = None
            output.base_presentation_id = output.base_item_id = None
            output.base, output.base_id = None, None
            # Программа помнит, что будет дальше, и сцена продолжает видеть следующие слова.
            if not program:
                output.base_next = None
        elif action == "clear":
            output.base_presentation_id = output.base_item_id = None
            output.layers = output.layers.cleared()
            output.base, output.overlay, output.base_id, output.base_next = None, None, None, None
            output.media = None
    if action == "publish" and program:
        state.slide_warning = ""
        publish_actions(state, command, slide, outputs, now_ms, media, pending, missing)
