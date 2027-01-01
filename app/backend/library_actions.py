"""Действия левой панели. Транзакция, ревизия и снимки выходов принадлежат Store."""
from uuid import uuid4

from pydantic import TypeAdapter, ValidationError

from backend import starter_content
from backend.library_trash import move_to_trash, restore
from backend.materials import Slide
from backend.presentation_versions import revise, snapshot
from backend.song_layout import SongLayout
from backend.transitions import InvalidCommand, validate_deck
from backend.service_plan import copy_plan

SLIDES = TypeAdapter(list[Slide])


def fit_layout(layout, width, height):
    if not layout:
        raise InvalidCommand("Сначала переведите все слайды в текстовые блоки.")
    scale = min(width / layout.width, height / layout.height)
    left = (width - layout.width * scale) / 2
    top = (height - layout.height * scale) / 2

    def fit(box):
        data = box.model_dump()
        data.update(x=left + box.x * scale, y=top + box.y * scale)
        for key in ("width", "height", "size", "tracking"):
            data[key] *= scale
        for run in data.get("runs", []):
            if run.get("size"):
                run["size"] *= scale
        return data

    try:
        return SongLayout(width=width, height=height, primary=fit(layout.primary),
                          additional=[fit(box) for box in layout.additional])
    except ValidationError as exc:
        raise InvalidCommand("При таком размере текст выходит за допустимые пределы.") from exc


def duplicate(library, active, op, slides):
    # Новый оригинал получает свои ID слайдов. Связи припевов внутри копии сохраняются.
    copy = library.create_presentation(op.title, [s.model_copy(update={"id": uuid4().hex}) for s in slides])
    original = next(p for p in active.presentations if p.id == op.id)
    if original.folder_id:
        library.folders.move(copy, original.folder_id)
    if op.kind == "duplicate_presentation" and op.item_id:
        row = library.db.execute("""SELECT position FROM service_items
            WHERE id=? AND plan_id=? AND presentation_id=?""", (op.item_id, active.plan_id, op.id)).fetchone()
        if not row:
            raise InvalidCommand("Позиция уже изменилась.")
        library.db.execute("UPDATE service_items SET position=position+1 WHERE plan_id=? AND position>?",
                           (active.plan_id, row["position"]))
        library.db.execute("INSERT INTO service_items VALUES (?,?,?,?)",
                           (uuid4().hex, active.plan_id, copy, row["position"] + 1))


def presentation_action(library, state, op):
    db = library.db
    active = state.library
    record = library.presentation(op.id)
    current = active.presentation_id == op.id
    if op.kind == "restore_version":
        head = db.execute("SELECT MAX(number) FROM presentation_versions WHERE presentation=?", (op.id,)).fetchone()[0]
        if state.library_id != op.library_id or head != op.head or op.number >= op.head:
            raise InvalidCommand("История изменилась. Обновите её и проверьте выбранную версию.")
        title, slides = snapshot(db, op.id, op.number)
        validate_deck(slides)
        revise(db, op.id, title, slides, restored=op.number)
        if current:
            state.title, state.plan = title, slides
        library.content_version += 1
        return
    if op.kind == "save_draft_copy":
        validate_deck(op.slides)
        duplicate(library, active, op, op.slides)
        return
    if op.kind == "delete_presentation":
        move_to_trash(db, op.id)
        library.content_version += 1
        if current:
            library.activate(state, active.plan_id, None, None)
        return
    if op.kind == "rename_presentation":
        revise(db, op.id, op.title, SLIDES.validate_json(record["slides"]))
        if current:
            state.title = op.title
    else:
        slides = SLIDES.validate_json(record["slides"])
        if op.kind == "duplicate_presentation":
            duplicate(library, active, op, slides)
            return
        if op.kind != "resize_presentation" or not slides:
            raise InvalidCommand("Для изменения размера нужны слайды.")
        for slide in slides:
            layout = fit_layout(slide.style and slide.style.composition, op.width, op.height)
            slide.style.composition = layout
            if slide.languages:
                for option in slide.languages.variants.values():
                    option.composition = fit_layout(option.composition, op.width, op.height)
        revise(db, op.id, record["title"], slides)
        if current:
            state.plan = slides
    library.content_version += 1


def manage(library, state, op):
    active = state.library
    db = library.db
    if op.kind == "transfer_item":
        library.require_plan(op.destination)
        if op.plan_id != active.plan_id or op.destination == op.plan_id:
            raise InvalidCommand("Выберите другой план.")
        position = db.execute("SELECT COALESCE(MAX(position), -1)+1 FROM service_items WHERE plan_id=?",
                              (op.destination,)).fetchone()[0]
        updated = db.execute("UPDATE service_items SET plan_id=?, position=? WHERE id=? AND plan_id=?",
                             (op.destination, position, op.item_id, op.plan_id))
        if not updated.rowcount:
            raise InvalidCommand("Позиция отсутствует в этом плане.")
        if active.item_id == op.item_id:
            active.item_id = None
    elif op.kind == "duplicate_plan":
        library.require_plan(op.id)
        target = library.create_plan(op.title)
        copy_plan(library, op.id, target)
    elif op.kind == "delete_plan":
        library.require_plan(op.id)
        db.execute("DELETE FROM service_items WHERE plan_id=?", (op.id,))
        db.execute("DELETE FROM archived_plans WHERE plan_id=?", (op.id,))
        db.execute("DELETE FROM service_plans WHERE id=?", (op.id,))
        if active.plan_id == op.id:
            other = next((p.id for p in active.plans if p.id != op.id and not p.archived), None)
            library.open_plan(state, other or library.create_plan(starter_content.name("plan")))
            return
    elif op.kind == "restore_presentation":
        restore(db, op.entry)
        library.content_version += 1
    elif op.kind == "rename_folder":
        library.folders.create(op.title, op.id)
    elif op.kind == "delete_folder":
        db.execute("DELETE FROM folder_order WHERE folder_id=?", (op.id,))
        if not db.execute("DELETE FROM presentation_folders WHERE id=?", (op.id,)).rowcount:
            raise InvalidCommand("Папка уже удалена.")
    else:
        presentation_action(library, state, op)
    chosen = state.library
    state.library = library.view(chosen.plan_id, chosen.presentation_id, chosen.item_id)
