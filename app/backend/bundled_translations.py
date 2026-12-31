"""Переводы Библии, которые передаются вместе с проектом и сами появляются в библиотеке."""

import json
import lzma
import os
from pathlib import Path

from backend.domain import Translation
from backend.store import Store


DIRECTORY = Path(__file__).resolve().parents[1] / "translations"


def install(store: Store, directory: Path | None = None) -> list[str]:
    """Добавляет недостающие издания. Уже загруженный перевод с тем же названием не меняется."""
    directory = directory or Path(os.environ.get("EFIR_TRANSLATIONS_DIR", DIRECTORY))
    catalog = directory / "catalog.json"
    if not catalog.is_file():
        return []
    present = set(store.translations())
    added = []
    for entry in json.loads(catalog.read_text(encoding="utf-8")):
        if entry["translation"] in present:
            continue
        with lzma.open(directory / entry["file"]) as source:
            collection = Translation.model_validate_json(source.read())
        if collection.translation != entry["translation"] or len(collection.verses) != entry["verses"]:
            raise ValueError(f"Файл перевода повреждён: {entry['file']}")
        store.import_translation(collection)
        added.append(collection.translation)
    return added
