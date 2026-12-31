"""Привязки исполняются при показе программы, один раз на все выходы."""

from backend.domain import SlideAudio, TimerControl
from backend.materials import SlideView
from backend.media_playback import start_media
from backend.prop_control import edit_props
from backend.prop_models import TriggerProp
from backend.show_layers import RunningTicker
from backend.song_layout import SongLayout, TextBox
from backend.stage_control import InvalidCommand
from backend.timer_control import edit_timer


def play_slide_ticker(output, now_ms):
    """Берём слова из опубликованного языкового варианта, не читаем план при смене кадра."""
    material = output.base
    view = material and material.view
    active = output.layers.slide_ticker
    layout = material and material.style and material.style.composition
    if layout and material.kind != "scripture":
        for i, box in enumerate([layout.primary, *layout.additional]):
            if box.hidden or box.entrance not in ("ticker_left", "ticker_right") or not box.motion_keep:
                continue
            text = material.text if i == 0 else box.text
            if not text.strip():
                continue
            # Снимок включает только выбранную рамку, остальные остаются на своём слайде.
            single = SongLayout(width=layout.width, height=layout.height,
                                primary=TextBox.model_validate(box.model_dump()), additional=[])
            output.layers.slide_ticker = RunningTicker(
                source_id=output.base_id, presentation_id=output.base_presentation_id, block_index=i,
                layout=single, text=text, started_ms=now_ms, direction=box.entrance.removeprefix("ticker_"),
                destination=view.destination if view else "all", audience=not view or view.audience != "media",
                font=box.font, bold=box.bold, color=box.color, backdrop=False,
            )
            return
    if not view or not view.ticker or not material.text.strip() or material.kind == "scripture":
        if active and (not active.keep or (active.source_id == output.base_id
                                           and active.presentation_id == output.base_presentation_id)):
            output.layers.slide_ticker = None
        return
    box = layout.primary if layout else None
    output.layers.slide_ticker = RunningTicker(
        source_id=output.base_id, presentation_id=output.base_presentation_id,
        **view.ticker.model_dump(), text=material.text, started_ms=now_ms,
        destination=view.destination, audience=view.audience != "media",
        font=box.font if box else "Montserrat", bold=box.bold if box else True,
        color=box.color if box else "#ffffff",
    )


def start_current_ticker(state, command, now_ms):
    """Меняем только эффект текущего снимка, без повтора звука, таймеров и действий."""
    slide = next((s for s in state.plan if s.id == command.slide_id), None)
    if (not slide or slide.disabled or not slide.view or not slide.view.ticker or
            not state.library or state.library.presentation_id != command.presentation_id):
        raise InvalidCommand("Проверьте слайд и сохраните эффект.")

    def matches(output):
        return (output.base and output.base_id == slide.id and not output.overlay
                and output.base_presentation_id == command.presentation_id
                and output.base_item_id == state.library.item_id)

    if not matches(state.program):
        raise InvalidCommand("В программе уже другой слайд.")
    for output in (state.program, state.outputs["audience"], state.outputs["obs"]):
        if output is not state.program and not (state.armed and output.enabled and matches(output)):
            continue
        view = (output.base.view or SlideView()).model_copy(update={"ticker": slide.view.ticker})
        output.base = output.base.model_copy(update={"view": view})
        play_slide_ticker(output, now_ms)


def clear_layers(output, layers):
    for layer in layers:
        if layer == "slide":
            output.layers.slide_ticker = None
            output.base_presentation_id = output.base_item_id = None
            output.base, output.base_id = None, None
        elif layer == "scripture":
            output.overlay = None
        elif layer == "media":
            output.media = None
        elif layer == "prop":
            output.layers.prop = None
            output.layers.props = []
        else:
            setattr(output.layers, layer, "")


def cancel_advance(state):
    state.advance_ms = state.advance_owner = None
    state.autoplay = None


def publish_actions(state, command, slide, outputs, now_ms, media, pending, missing=()):
    cue = slide.actions
    cancel_advance(state)
    state.slide_audio = None
    delay = command.autoplay.seconds if command.autoplay else cue and cue.delay
    if delay and state.program.base_next:
        state.advance_ms = now_ms + delay * 1000
        state.advance_owner = command.owner
        state.autoplay = command.autoplay
    if not cue:
        return
    # Текст важнее действия. Пропавшее пропускаем и сообщаем оператору.
    skipped = list(missing)
    macro = next((m for m in state.macros if m.id == cue.macro), None)
    if cue.macro and not macro:
        skipped.append("макрос")
    for output in outputs:
        # Очистка относится к предыдущему кадру. Новый текст остаётся на экране.
        clear_layers(output, [k for k in [*cue.clear, *(macro.layers if macro else [])] if k != "slide"])
        if media:
            start_media(output, media, now_ms, False, (media.options and media.options.fit) or "blur", pending)
        if cue.message:
            output.layers.message = cue.message
        if cue.stage_note:
            output.layers.stage_note = cue.stage_note
        if cue.stage and (output is state.program or output is state.outputs["stage"]):
            output.layers.template = None
            output.layers.stage_mode = cue.stage
            output.layers.stage_next = True
    if cue.timer and not any(t.id == cue.timer for t in state.timers):
        skipped.append("таймер")
    elif cue.timer:
        for operation in (["reset", "start"] if cue.operation == "restart" else [cue.operation]):
            edit_timer(state, TimerControl(id=command.id, epoch=state.epoch, revision=state.revision,
                       action="timer_control", operation=operation, timer_id=cue.timer), now_ms)
    if cue.prop and "оверлей" not in skipped:
        item = next((p for p in state.props if p.id == cue.prop and not p.qr), None)
        if item:
            edit_props(state, TriggerProp(kind="show", id=item.id, collection=item.collections[0]), now_ms)
        else:
            skipped.append("оверлей")
    if skipped:
        state.slide_warning = f"Слайд показан, но не найдено: {', '.join(skipped)}. Проверьте действия слайда."
    if cue.audio and command.owner:
        state.slide_audio = SlideAudio(owner=command.owner, take=command.id, source=cue.audio)
