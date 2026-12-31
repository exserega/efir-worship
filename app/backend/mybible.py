"""Чтение локального модуля перевода MyBible без распаковки на диск."""

from contextlib import closing, contextmanager
from html import unescape
from io import BytesIO
from pathlib import PureWindowsPath
import re
import sqlite3
from zipfile import BadZipFile, ZIP_DEFLATED, ZIP_STORED, ZipFile
import zlib

from pydantic import ValidationError

from backend.domain import Translation
from scripture.books import DISPLAY


MAX_DATABASE_SIZE = 300 * 1024 * 1024
EXCLUDED = (".commentaries.sqlite3", ".dictionary.sqlite3", ".crossreferences.sqlite3")
INVALID_MODULE = "Проверьте файл MyBible. Нужен модуль перевода с таблицами info и verses."

# MyBible использует собственные коды с пропусками и иной порядок посланий.
CODES = {
    10: "GEN", 20: "EXO", 30: "LEV", 40: "NUM", 50: "DEU", 60: "JOS", 70: "JDG",
    80: "RUT", 90: "1SA", 100: "2SA", 110: "1KI", 120: "2KI", 130: "1CH", 140: "2CH",
    150: "EZR", 160: "NEH", 190: "EST", 220: "JOB", 230: "PSA", 240: "PRO", 250: "ECC",
    260: "SOL", 290: "ISA", 300: "JER", 310: "LAM", 330: "EZE", 340: "DAN", 350: "HOS",
    360: "JOE", 370: "AMO", 380: "OBA", 390: "JON", 400: "MIC", 410: "NAH", 420: "HAB",
    430: "ZEP", 440: "HAG", 450: "ZEC", 460: "MAL", 470: "MAT", 480: "MAR", 490: "LUK",
    500: "JOH", 510: "ACT", 520: "ROM", 530: "1CO", 540: "2CO", 550: "GAL", 560: "EPH",
    570: "PHI", 580: "COL", 590: "1TH", 600: "2TH", 610: "1TI", 620: "2TI", 630: "TIT",
    640: "PHM", 650: "HEB", 660: "JAM", 670: "1PE", 680: "2PE", 690: "1JO", 700: "2JO",
    710: "3JO", 720: "JUD", 730: "REV",
}


@contextmanager
def open_database(data: bytes):
    if not data.startswith(b"SQLite format 3\0"):
        raise ValueError(INVALID_MODULE)
    with closing(sqlite3.connect(":memory:")) as db:
        db.deserialize(data)
        db.execute("PRAGMA trusted_schema=OFF")
        db.execute("PRAGMA query_only=ON")
        yield db


def is_module(filename: str) -> bool:
    name = filename.lower()
    return name.endswith(".sqlite3") and not name.endswith(EXCLUDED)


def unpack(data: bytes) -> tuple[str, bytes]:
    try:
        with ZipFile(BytesIO(data)) as archive:
            modules = [item for item in archive.infolist() if is_module(item.filename)]
            if len(modules) != 1:
                raise ValueError("В ZIP должен быть ровно один модуль перевода .SQLite3.")
            item = modules[0]
            if item.file_size > MAX_DATABASE_SIZE:
                raise ValueError("Размер распакованной базы превышает 300 МиБ.")
            # Для этих способов сжатия чтение ограничено и при неверном размере в заголовке.
            if item.compress_type not in (ZIP_STORED, ZIP_DEFLATED):
                raise ValueError("Выберите ZIP с обычным сжатием Deflate или без сжатия.")
            with archive.open(item) as source:
                content = source.read(MAX_DATABASE_SIZE + 1)
            if len(content) > MAX_DATABASE_SIZE:
                raise ValueError("Размер распакованной базы превышает 300 МиБ.")
            return item.filename, content
    except (BadZipFile, EOFError, OSError, RuntimeError, UnicodeError, zlib.error) as error:
        raise ValueError("Не удалось прочитать ZIP. Проверьте архив и защиту паролем.") from error


TAG = re.compile(r"<(/?)([\w:-]+)\b([^<>]*)>")
NOTES = {"f", "s", "m", "h", "n"}


def plain_text(source: str) -> str:
    source = unescape(source)
    parts = []
    notes = []
    start = 0
    for tag in TAG.finditer(source):
        closing_tag, name, attributes = tag.groups()
        name = name.lower()
        if not notes:
            parts.append(source[start:tag.start()])
            if name in ("pb", "br"):
                parts.append(" ")
        if name in NOTES:
            if closing_tag:
                if notes and notes[-1] == name:
                    notes.pop()
            elif not attributes.rstrip().endswith("/"):
                notes.append(name)
        start = tag.end()
    if not notes:
        parts.append(source[start:])
    text = re.sub(r"<[^<>]*>|[<>]", "", "".join(parts))
    # В НРП узкий неразрывный пробел разделяет разряды чисел.
    return re.sub(r"\s{2,}|[^\S \u202f]", " ", text.strip())


def read_verses(db: sqlite3.Connection) -> list[dict]:
    verses = []
    seen = set()
    for code, chapter, number, source in db.execute(
        "SELECT book_number, chapter, verse, text FROM verses ORDER BY 1, 2, 3"
    ):
        if not isinstance(code, int):
            raise ValueError(INVALID_MODULE)
        if code not in CODES:
            continue
        if source is None:
            continue
        if not isinstance(source, str) or not isinstance(chapter, int) or not isinstance(number, int):
            raise ValueError(INVALID_MODULE)
        text = plain_text(source)
        if not text:
            continue
        if not (1 <= chapter <= 9999 and 1 <= number <= 9999):
            raise ValueError("Номер главы и стиха должен быть от 1 до 9999.")
        ref = f"{DISPLAY[CODES[code]]} {chapter}:{number}"
        if ref in seen:
            raise ValueError(f"Повторная ссылка в переводе: {ref}.")
        seen.add(ref)
        verses.append({"reference": ref, "text": text})
        if len(verses) > 50000:
            raise ValueError("В переводе больше 50 000 стихов.")
    if not verses:
        raise ValueError("В модуле нет стихов из 66 канонических книг.")
    return verses


def convert(data: bytes, filename: str, translation: str | None = None) -> Translation:
    if filename.lower().endswith(".zip"):
        filename, data = unpack(data)
    if not is_module(filename):
        raise ValueError("Выберите модуль перевода MyBible .SQLite3 или ZIP с ним.")
    try:
        with open_database(data) as db:
            # Не выполняем запросы из представлений и выражения вычисляемых столбцов.
            tables = {name for _, name, kind, *_ in db.execute("PRAGMA main.table_list") if kind == "table"}
            for table in ("info", "verses"):
                if table not in tables or any(row[6] for row in db.execute(f"PRAGMA main.table_xinfo({table})")):
                    raise ValueError(INVALID_MODULE)
            row = db.execute("SELECT value FROM info WHERE name = 'description' LIMIT 1").fetchone()
            description = row[0] if row and row[0] is not None else ""
            if not isinstance(description, str):
                raise ValueError(INVALID_MODULE)
            name = (translation or "").strip() or description.strip() or PureWindowsPath(filename).stem
            return Translation(translation=name[:100], verses=read_verses(db))
    except (sqlite3.Error, UnicodeError) as error:
        raise ValueError(INVALID_MODULE) from error
    except ValidationError as error:
        raise ValueError("Проверьте название перевода и длину стихов (до 1600 символов).") from error
