"""Правка оригиналов внутри общей транзакции команды библиотеки."""
from typing import TYPE_CHECKING

from backend.domain import State
from backend.materials import Slide, SlideStyle
from backend.presentation_versions import SLIDES, revise
from backend.song_layout import SongLayout, TextBox, TextEffects, TextRun
from backend.text_format import FormatText, LabelFormat, TextFormat
from backend.transitions import InvalidCommand

if TYPE_CHECKING:
    from backend.library_repository import Library


# Значения совпадают с Effects.tsx и нужны только при первом включении.
DEFAULTS = TextEffects.model_validate({
    "outline": {"enabled": False, "color": "#151821", "amount": 35},
    "shadow": {"enabled": False, "color": "#000000", "amount": 60},
    "background": {"enabled": False, "color": "#111827", "amount": 65},
})


def merge_effects(previous: TextEffects | None, edits: dict) -> TextEffects:
    data = (previous or DEFAULTS).model_dump()
    for key, change in edits.items():
        data[key].update(change)
    return TextEffects.model_validate(data)


def format_box(box: TextBox, properties: dict, effects: dict):
    for key, value in properties.items():
        setattr(box, key, value)
    # Локальный цвет слова остаётся при смене шрифта, и наоборот.
    if box.runs and properties.keys() & TextRun.model_fields.keys():
        runs = []
        for run in box.runs:
            data = run.model_dump(exclude=set(properties))
            if data.keys() - {"start", "end"}:
                runs.append(TextRun.model_validate(data))
        box.runs = runs
    if effects:
        box.effects = merge_effects(box.effects, effects)


def format_layout(layout: SongLayout, target: int, properties: dict, effects: dict):
    for i, box in enumerate([layout.primary, *layout.additional]):
        if not box.hidden and target in (-1, i):
            format_box(box, properties, effects)


def format_slide(slide: Slide, op: FormatText):
    if slide.kind == "scripture":
        return
    properties, effects = op.properties.model_dump(), op.effects()
    style = slide.style or SlideStyle()
    if style.composition:
        format_layout(style.composition, op.target, properties, effects)
    else:
        if op.target in (-1, 0) and slide.text:
            if properties:
                style.body_format = (style.body_format or TextFormat()).model_copy(update=properties)
            if effects:
                style.effects = merge_effects(style.effects, effects)
        label = slide.kind != "song" and (slide.kind == "title" or slide.reference or style.theme != "black")
        if op.target in (-1, 1) and label and not (style.feeds and not slide.text):
            caption = (style.label_format or LabelFormat()).model_copy(update=properties)
            if effects:
                caption.effects = merge_effects(caption.effects, effects)
            style.label_format = caption
        if style.body_format or style.label_format or style.effects:
            slide.style = style
    if slide.languages:
        for variant in slide.languages.variants.values():
            format_layout(variant.composition, op.target, properties, effects)


def format_presentations(library: "Library", state: State, op: FormatText):
    active = state.library
    ids = list(dict.fromkeys(item.presentation_id for item in active.items if item.presentation_id))
    if (op.library_id != state.library_id or op.catalog_version != library.content_version
            or op.plan_id != active.plan_id or op.presentation_id != active.presentation_id
            or not any(s.id == op.slide_id and s.kind != "scripture" for s in state.plan)
            or (op.scope == "playlist" and (op.expected != ids or op.presentation_id not in ids))):
        raise InvalidCommand("Материал или плейлист изменился. Откройте «Текст» заново.")

    changed = False
    for pid in ids if op.scope == "playlist" else [op.presentation_id]:
        record = library.presentation(pid)
        slides = SLIDES.validate_json(record["slides"])
        before = SLIDES.dump_json(slides)
        for slide in slides:
            if op.scope != "slide" or slide.id == op.slide_id:
                format_slide(slide, op)
        if before != SLIDES.dump_json(slides):
            revise(library.db, pid, record["title"], slides)
            changed = True
    if changed:
        library.content_version += 1
        library.activate(state, active.plan_id, active.presentation_id, active.item_id)
