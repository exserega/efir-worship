"""Снимки оригинала. Записываются в транзакции команды, без изменения плана и выходов."""

from sqlite3 import Connection
from time import time_ns

from pydantic import BaseModel, TypeAdapter

from backend.materials import Slide
from backend.stage_control import InvalidCommand

LIMIT = 30
SLIDES = TypeAdapter(list[Slide])
SCHEMA = """CREATE TABLE IF NOT EXISTS presentation_versions (
    presentation TEXT NOT NULL REFERENCES presentations(id) ON DELETE CASCADE,
    number INTEGER NOT NULL, saved_ms INTEGER, summary TEXT NOT NULL,
    title TEXT NOT NULL, slides TEXT NOT NULL,
    PRIMARY KEY (presentation, number)
)"""


class Version(BaseModel):
    number: int
    saved_ms: int | None
    summary: str
    title: str


class History(BaseModel):
    library_id: str
    previous: list[Slide] | None
    versions: list[Version]
    current: list[Slide]
    selected: int
    slides: list[Slide]


def describe(before_title: str, before: list[Slide], title: str, slides: list[Slide]) -> str:
    changes = {}

    def note(label):
        changes[label] = None

    if before_title != title:
        note("Название")
    old = {s.id: s for s in before}
    new = {s.id: s for s in slides}
    added, removed = len(new.keys() - old.keys()), len(old.keys() - new.keys())
    if added:
        note(f"Добавлено слайдов · {added}")
    if removed:
        note(f"Удалено слайдов · {removed}")
    if [key for key in old if key in new] != [key for key in new if key in old]:
        note("Порядок слайдов")
    for b in slides:
        a = old.get(b.id)
        if not a or a == b:
            continue
        if a.text != b.text:
            note("Текст")
        if a.title != b.title and not (a.title == a.text.split("\n")[0] and b.title == b.text.split("\n")[0]):
            note("Заголовки слайдов")
        if a.section != b.section:
            note("Разделы")
        if a.reference != b.reference or a.translation != b.translation:
            note("Подписи")
        if (a.reprise, a.song_id) != (b.reprise, b.song_id):
            note("Связи повторов")
        if (a.actions, a.hotkey, a.view, a.disabled) != (b.actions, b.hotkey, b.view, b.disabled):
            note("Действия и показ")
        if (a.label, a.label_color) != (b.label, b.label_color):
            note("Метки")
        if (a.style.feeds if a.style else []) != (b.style.feeds if b.style else []):
            note("Видео и веб-страницы")
        if a.style == b.style:
            continue
        left, right = a.style and a.style.composition, b.style and b.style.composition
        if not left or not right:
            note("Оформление")
            continue
        if (left.width, left.height) != (right.width, right.height):
            note("Размер кадра")
        if len(left.additional) != len(right.additional):
            note("Состав рамок")
        if a.style.model_dump(exclude={"composition"}) != b.style.model_dump(exclude={"composition"}):
            note("Оформление")
        for i, (x, y) in enumerate(zip([left.primary, *left.additional], [right.primary, *right.additional])):
            if x == y:
                continue
            if i and x.text != y.text:
                note("Перевод / текст 2" if i == 1 and b.kind == "song" else f"Текст {i + 1}")
            if (x.font, x.size, x.bold, x.italic) != (y.font, y.size, y.bold, y.italic):
                note("Шрифт")
            if (x.x, x.y, x.width, x.height) != (y.x, y.y, y.width, y.height):
                note("Расположение рамок")
            skip = {"text", "font", "size", "bold", "italic", "x", "y", "width", "height"}
            if x.model_dump(exclude=skip) != y.model_dump(exclude=skip):
                note("Оформление")
    return ", ".join(changes) or "Свойства слайдов"


def append(db: Connection, pid: str, number: int, title: str, data: str, summary: str, *, initial=False):
    db.execute("INSERT INTO presentation_versions VALUES (?,?,?,?,?,?)",
               (pid, number, None if initial else time_ns() // 1_000_000, summary, title, data))
    if number > LIMIT:
        db.execute("DELETE FROM presentation_versions WHERE presentation=? AND number<=?", (pid, number - LIMIT))


def revise(db: Connection, pid: str, title: str, slides: list[Slide], restored: int | None = None):
    row = db.execute("SELECT title, slides FROM active_presentations WHERE id=?", (pid,)).fetchone()
    if not row:
        raise InvalidCommand("Презентация отсутствует в библиотеке.")
    before = SLIDES.validate_json(row["slides"])
    if row["title"] == title and before == slides:
        return
    number = db.execute("SELECT MAX(number) FROM presentation_versions WHERE presentation=?", (pid,)).fetchone()[0]
    if not number and before:
        number = 1
        append(db, pid, number, row["title"], row["slides"], "Исходная версия", initial=True)
    summary = describe(row["title"], before, title, slides) if number else "Создание"
    if restored:
        summary = f"Возврат к № {restored} · " + summary
    data = SLIDES.dump_json(slides).decode()
    append(db, pid, (number or 0) + 1, title, data, summary)
    db.execute("UPDATE presentations SET title=?, slides=? WHERE id=?", (title, data, pid))


def read_history(db: Connection, library_id: str, pid: str, number: int | None = None) -> History:
    current = db.execute("SELECT title, slides FROM active_presentations WHERE id=?", (pid,)).fetchone()
    if not current:
        raise InvalidCommand("Презентация отсутствует в библиотеке.")
    rows = db.execute("""SELECT number, saved_ms, summary, title FROM presentation_versions
                         WHERE presentation=? ORDER BY number DESC""", (pid,))
    versions = [Version(**dict(row)) for row in rows]
    if not versions:
        versions = [Version(number=1, title=current["title"], summary="Исходная версия", saved_ms=None)]
    selected = number if number is not None else versions[0].number
    slides = SLIDES.validate_json(current["slides"])
    chosen = slides if selected == versions[0].number else snapshot(db, pid, selected)[1]
    previous = snapshot(db, pid, selected - 1)[1] if selected > versions[-1].number else None
    return History(library_id=library_id, versions=versions, selected=selected, slides=chosen,
                   current=slides, previous=previous)


def snapshot(db: Connection, pid: str, number: int):
    row = db.execute("SELECT title, slides FROM presentation_versions WHERE presentation=? AND number=?",
                     (pid, number)).fetchone()
    if not row:
        raise InvalidCommand("Версия уже недоступна. Обновите историю.")
    return row["title"], SLIDES.validate_json(row["slides"])
