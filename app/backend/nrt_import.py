"""Подготовка предоставленного владельцем модуля MyBible НРП 2023 для локального импорта."""

import argparse
from hashlib import sha256
from pathlib import Path
import re
from zipfile import ZipFile

from backend.domain import Translation
from backend.mybible import CODES, open_database
from scripture.books import DISPLAY


ARCHIVE_SHA256 = "f75e10dce198e21152dc6299e8bbd3f9aa881a1a0807492f87caac8ccd143cd1"
NAME = "НРП 2023"


def plain_text(source: str) -> str:
    text = re.sub(r"<f>\[\d+\]</f>", "", source)
    text = re.sub(r"</?[tiJe]>", "", text.replace("<pb/>", " ")).strip()
    if not text or "<" in text or ">" in text:
        raise ValueError("Неизвестная разметка или пустой текст стиха НРП")
    return re.sub(" {2,}", " ", text)


def convert(archive: Path) -> Translation:
    with archive.open("rb") as file:
        if sha256(file.read()).hexdigest() != ARCHIVE_SHA256:
            raise ValueError("Архив отличается от проверенного издания НРП 2023")
        with ZipFile(file) as source, open_database(source.read("NRT'23.SQLite3")) as db:
            rows = db.execute("SELECT book_number, chapter, verse, text FROM verses ORDER BY 1, 2, 3")
            verses = []
            chapters = {}
            for code, chapter, number, source_text in rows:
                if code not in CODES or number != chapters.get((code, chapter), 0) + 1:
                    raise ValueError(f"Проверьте нумерацию книги {code}, глава {chapter}, стих {number}")
                chapters[code, chapter] = number
                ref = f"{DISPLAY[CODES[code]]} {chapter}:{number}"
                verses.append({"reference": ref, "text": plain_text(source_text)})
    if len(verses) != 31163 or len(chapters) != 1189 or {code for code, _ in chapters} != CODES.keys():
        raise ValueError("Неполный набор книг, глав или стихов НРП")
    return Translation(translation=NAME, verses=verses)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    result = convert(args.archive)
    with args.output.open("x", encoding="utf-8") as file:
        file.write(result.model_dump_json())
    print(f"{result.translation} · {len(result.verses)} стихов")
