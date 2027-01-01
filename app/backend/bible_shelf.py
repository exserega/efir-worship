"""Оглавление и отрывки из локальной таблицы. Индексы полнотекстового поиска не нужны."""
from collections import defaultdict
from contextlib import closing
import sqlite3
from uuid import uuid4

from backend.materials import Slide
from backend.domain import reference_key
from backend.stage_control import InvalidCommand
from backend.verse_navigation import ADDRESS, chapter_verses
from scripture.books import ALIASES, DISPLAY, normalize
from scripture.english import ENGLISH, ENGLISH_ALIASES, EN_SHORT, ORDER


SHORT = (
    "Быт Исх Лев Чис Втор Нав Суд Руф 1Цар 2Цар 3Цар 4Цар 1Пар 2Пар Езд Неем Есф "
    "Иов Пс Прит Екк Пес Ис Иер Плч Иез Дан Ос Иоил Ам Авд Ион Мих Наум Авв Соф Агг Зах Мал "
    "Мф Мк Лк Ин Деян Рим 1Кор 2Кор Гал Еф Флп Кол 1Фес 2Фес 1Тим 2Тим Тит Флм Евр "
    "Иак 1Пет 2Пет 1Ин 2Ин 3Ин Иуд Откр"
).split()
BOOKS = {DISPLAY[code]: (i, SHORT[i]) for i, code in enumerate(ORDER)}

BOOKS.update({name: (i, EN_SHORT[i]) for i, name in enumerate(ENGLISH)})


def read_shelf(path, translation, book=None, chapter=None):
    with closing(sqlite3.connect(path.as_uri() + "?mode=ro", uri=True, timeout=2)) as db:
        db.row_factory = sqlite3.Row
        if book is not None:
            rows = chapter_verses(db, translation, book, chapter)
            return [dict(number=n, **v) for n, v in sorted(rows.items())]
        chapters = defaultdict(set)
        for row in db.execute("SELECT reference FROM verses WHERE translation=?", (translation,)):
            match = ADDRESS.fullmatch(row[0])
            if match and not match[4]:
                chapters[match[1]].add(int(match[2]))
        books = []
        for name, numbers in chapters.items():
            index, short = BOOKS.get(name, (66, name))
            books.append(dict(name=name, short=short, index=index, chapters=sorted(numbers)))
        return sorted(books, key=lambda item: (item["index"], item["name"]))


def canonical_book(name):
    parts = tuple(normalize(reference_key(name)).split())
    if english := ENGLISH_ALIASES.get(parts):
        return english
    codes = ALIASES.get(parts, ())
    return DISPLAY[next(iter(codes))] if len(codes) == 1 else None


def book_names(db, translation):
    # В одном переводе может быть «От Иоанна», в другом «Иоанна».
    names = defaultdict(set)
    for row in db.execute(
        "SELECT DISTINCT substr(reference, 1, instr(reference, ':') - 1) FROM verses WHERE translation=?",
        (translation,),
    ):
        name, _, number = row[0].rpartition(" ")
        if number.isdecimal() and (canonical := canonical_book(name)):
            names[canonical].add(name)
    return {key: key if key in variants else next(iter(variants))
            for key, variants in names.items() if key in variants or len(variants) == 1}


def passage_slides(db, op, parallel_book=None):
    rows = chapter_verses(db, op.translation, op.book, op.chapter)
    other = chapter_verses(db, op.parallel, parallel_book or op.book, op.chapter) if op.parallel else {}
    if not 0 <= op.last - op.first < 200:
        raise InvalidCommand("Укажите до 200 стихов одной главы.")
    span = range(op.first, op.last + 1)
    if any(n not in rows or (op.parallel and n not in other) for n in span):
        raise InvalidCommand("В переводе нет всех выбранных стихов.")
    groups = [list(span)] if op.merge else [[n] for n in span]
    slides = []
    for group in groups:
        reference = rows[group[0]]["reference"]
        if len(group) > 1:
            reference += "–" + str(group[-1])
        text = "\n".join(rows[n]["text"] for n in group)
        parallel = "\n".join(other[n]["text"] for n in group) if other else None
        if max(len(text), len(parallel or "")) > 1600 or len(reference) > 120:
            raise InvalidCommand("Длинный отрывок сохраните по стихам.")
        slides.append(Slide(id=uuid4().hex, title=reference[:100], reference=reference,
                            kind="scripture", section="Писание", text=text, translation=op.translation,
                            parallel_text=parallel, parallel_translation=op.parallel))
    return slides
