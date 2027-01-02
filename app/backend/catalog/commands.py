"""Запись подготовленного материала. Обновление внешнего каталога сюда не попадает."""
from uuid import uuid4

from backend.materials import Slide, SlideStyle
from backend.song_layout import SongLayout
from backend.transitions import InvalidCommand
from backend.service_plan import place_items
from .plan_sources import apply_update, bind_source
from .bindings import preferred, remember
from .cache import cached_song


def materialize(library, entry, scope):
    if entry.presentation:
        library.presentation(entry.presentation)
        return entry.presentation
    title = entry.title
    source = None
    if entry.external:
        source = cached_song(library.db, scope, entry.external)
        if scope != library.agape_scope or not source or source.version != entry.version:
            raise InvalidCommand("Песня Agape изменилась. Обновите список и проверьте текст.")
        linked = preferred(library.db, scope, source)
        if linked:
            return linked
        title = title or source.title
    placeholder = source and not source.text.strip() and not entry.slides and not entry.frames
    if not title or len(title) > 100 or not (entry.frames or entry.slides or placeholder):
        raise InvalidCommand("Проверьте название и разбивку песни.")
    song = uuid4().hex
    repeats = {}
    slides = list(entry.slides)
    if slides:
        from backend.transitions import validate_deck
        validate_deck(slides)
        if (entry.frames or not source or not source.phrasesV1 or source.stale_phrases
                or any(not s.languages or s.kind != "song" or s.actions for s in slides)
                or [s.languages.phrase for s in slides] != source.phrasesV1.phrases):
            raise InvalidCommand("Сверьте переводы с Agape.")
    for frame in entry.frames:
        group = repeats.setdefault((frame.repeat, frame.text), uuid4().hex) if frame.repeat else None
        style = None
        if frame.primary:
            layout = SongLayout(width=1920, height=1080, primary=frame.primary)
            style = SlideStyle(theme="black", composition=layout)
        slides.append(Slide(id=uuid4().hex, kind="song", title=title, text=frame.text,
                            section=frame.section, disabled=frame.disabled, song_id=song, reprise=group, style=style))
    pid = library.create_presentation(title, slides)
    if entry.external:
        library.db.execute("INSERT INTO song_links VALUES (?,?,?,?)", (scope, entry.external, entry.version, pid))
        remember(library.db, scope, source, pid)
    return pid


def add_catalog(library, state, operation):
    active = state.library
    if active.plan_id != operation.plan_id:
        raise InvalidCommand("Сменился план. Проверьте назначение.")
    if operation.update_setlist:
        return apply_update(library, state, operation, materialize)
    if operation.mode != "append" and len(operation.entries) != 1:
        raise InvalidCommand("Выберите одну песню.")
    if operation.mode == "open" and state.advance_ms:
        raise InvalidCommand("Сначала остановите автопереход.")
    if (operation.new_plan and operation.destination) or (
            operation.mode != "append" and (operation.destination or operation.new_plan)):
        raise InvalidCommand("Проверьте назначение песен.")
    target = library.create_plan(operation.new_plan) if operation.new_plan else operation.destination or active.plan_id
    if operation.setlist_id and not operation.new_plan:
        raise InvalidCommand("Выберите новый план для сет-листа.")
    inserted = []
    positioned = operation.before or operation.replace
    if positioned and (operation.mode != "append" or target != active.plan_id):
        raise InvalidCommand("Выберите место в текущем плане.")
    for entry in operation.entries:
        pid = materialize(library, entry, operation.scope)
        if operation.mode == "append":
            inserted.append(library.append(target, pid))
    if operation.new_plan:
        if operation.setlist_id:
            bind_source(library, target, operation, inserted)
        library.open_plan(state, target)
    elif positioned:
        place_items(library, state, target, inserted, operation.before, operation.replace)
    elif operation.mode == "open":
        item = active.item_id if active.presentation_id == pid else None
        library.activate(state, active.plan_id, pid, item)
    else:
        state.library = library.view(active.plan_id, active.presentation_id, active.item_id)


def fork_song(library, state, operation):
    active = state.library
    if (active.item_id != operation.item_id or active.presentation_id != operation.presentation_id
            or not any(slide.kind == "song" for slide in state.plan) or state.advance_ms):
        raise InvalidCommand("Проверьте выбранную песню и остановите автопереход.")
    # Копируем оформление, связи повторов и действия. Новый ID слайда не указывает на прежний кадр.
    copy = [slide.model_copy(update={"id": uuid4().hex}) for slide in state.plan]
    pid = library.create_presentation(operation.title, copy)
    library.db.execute("UPDATE service_items SET presentation_id=? WHERE id=? AND plan_id=?",
                       (pid, active.item_id, active.plan_id))
    library.activate(state, active.plan_id, pid, active.item_id)
