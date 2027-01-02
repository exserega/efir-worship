"""Фоны и известные гимны, с которыми открывается новая библиотека.

Файлы лежат в app/starter. Добавляются один раз: удалённое оператором не возвращается.
"""

import json
from pathlib import Path
import shutil
from uuid import uuid4

from backend import starter_content
from backend.domain import Slide
from backend.materials import SlideStyle
from backend.media import check_space, detect_type
from backend.store import Store


DIRECTORY = Path(__file__).resolve().parents[1] / "starter"
FOLDER = {"en": "Hymns", "ru": "Гимны"}
IN_PLAN = ("Amazing Grace", "Holy, Holy, Holy", "It Is Well with My Soul")
LYRICS = SlideStyle.model_validate({
    "theme": "original",
    "composition": {"width": 1920, "height": 1080, "additional": [], "primary": {
        "x": 60, "y": 90, "width": 1800, "height": 900, "font": "Manrope", "size": 82, "bold": True,
        "color": "#ffffff", "align": "center", "vertical": "center", "line_height": 1.32, "sizing": "wrap",
        "effects": {"shadow": {"enabled": True, "color": "#000000", "amount": 45, "blur": 100},
                    "outline": {"enabled": False, "color": "#151821", "amount": 35},
                    "background": {"enabled": False, "color": "#111827", "amount": 65}},
    }},
})


def hymns(text: str):
    """Название после #, разделы в скобках. На слайде две строки или три, если их отделяет пустая строка."""
    for block in text.split("# ")[1:]:
        title, *rest = block.strip().split("\n")
        slides = []
        for part in "\n".join(rest).split("[")[1:]:
            section, words = part.split("]\n")
            for verse in words.strip().split("\n\n"):
                lines = verse.split("\n")
                step = 3 if len(lines) == 3 else 2
                slides += [(section, "\n".join(lines[i:i + step])) for i in range(0, len(lines), step)]
        yield title, slides


def add_backgrounds(store: Store, directory: Path):
    """Копирует файлы в медиатеку. К слайдам фон не привязан: его выбирает оператор."""
    entries = json.loads((directory / "backgrounds.json").read_text(encoding="utf-8"))
    target = store.media.directory
    target.mkdir(parents=True, exist_ok=True)
    check_space(target, sum((directory / entry["file"]).stat().st_size for entry in entries))
    # Медиатека показывает новые записи первыми, поэтому начало списка добавляется последним.
    for entry in reversed(entries):
        source = directory / entry["file"]
        with source.open("rb") as file:
            kind, content_type = detect_type(file.read(4096))
        identifier = uuid4().hex
        shutil.copyfile(source, target / identifier)
        store.db.execute("INSERT INTO media_assets (id, name, kind, content_type, size) VALUES (?, ?, ?, ?, ?)",
                         (identifier, entry[starter_content.language()], kind, content_type,
                          source.stat().st_size))


def furnish(store: Store, directory: Path = DIRECTORY):
    state = store.state.model_copy(deep=True)
    library, selected = store.library, state.library
    texts = (directory / "hymns.txt").read_text(encoding="utf-8")
    with store.db:
        add_backgrounds(store, directory)
        folder = FOLDER[starter_content.language()]
        library.folders.create(folder)
        folder_id = next(row["id"] for row in library.folders.summaries() if row["title"] == folder)
        for title, slides in hymns(texts):
            presentation = library.create_presentation(title, [
                Slide(id=uuid4().hex, kind="song", title=title, section=section, text=words, style=LYRICS)
                for section, words in slides])
            library.folders.move(presentation, folder_id)
            if title in IN_PLAN:
                library.append(selected.plan_id, presentation)
        library.activate(state, selected.plan_id, selected.presentation_id, selected.item_id)
        store.save(state)
    store.state = state
