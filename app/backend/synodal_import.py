"""Преобразует официальный eBible RUSSYN VPL в JSON для импорта «Эфира»."""

import argparse
import hashlib
import json
from pathlib import Path
import re
from zipfile import ZipFile

from backend.domain import Translation
from scripture.books import DISPLAY as BOOKS


ARCHIVE_SHA256 = "e8f12f3f3e5856a859034ac5614a8a67d112c7afa59c2af9f42be46e45d68198"
TRANSLATION_NAME = "Синодальный перевод"
VERSE_LINE = re.compile(r"([A-Z0-9]{3}) ([1-9][0-9]*:[1-9][0-9]*) (\S.*)")



def convert(archive: Path) -> Translation:
    with archive.open("rb") as file:
        actual_hash = hashlib.file_digest(file, "sha256").hexdigest()
        if actual_hash != ARCHIVE_SHA256:
            raise ValueError(f"SHA-256 выпуска RUSSYN отличается от ожидаемого: {actual_hash}")
        with ZipFile(file) as source:
            lines = source.read("russyn_vpl.txt").decode("utf-8-sig").splitlines()

    verses = {}
    covered = set()
    for line_number, line in enumerate(lines, 1):
        match = VERSE_LINE.fullmatch(line)
        if not match or match[1] not in BOOKS:
            raise ValueError(f"Неизвестный формат или код книги в строке {line_number}")
        book, number, text = match.groups()
        reference = BOOKS[book] + " " + number
        if reference in verses:
            raise ValueError(f"Повторная ссылка: {reference}")
        covered.add(book)
        verses[reference] = text
    if covered != BOOKS.keys() or len(verses) != 31_169:
        raise ValueError(f"Неожиданный состав корпуса: {len(covered)} книг, {len(verses)} стихов")

    return Translation.model_validate({
        "translation": TRANSLATION_NAME,
        "verses": [{"reference": ref, "text": text} for ref, text in verses.items()],
    })


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", type=Path, help="Официальный архив russyn_vpl.zip")
    parser.add_argument("output", type=Path, help="Новый JSON-файл для библиотеки «Эфира»")
    args = parser.parse_args()
    result = convert(args.archive)
    with args.output.open("x", encoding="utf-8") as file:
        json.dump(result.model_dump(), file, ensure_ascii=False, separators=(",", ":"))
        file.write("\n")
    print(f"{len(BOOKS)} книг, {len(result.verses)} стихов → {args.output}")


if __name__ == "__main__":
    main()
