"""Соседи и параллельные тексты только из импортированной библиотеки."""

import re

from backend.domain import reference_key


ADDRESS = re.compile(r"(.+?)\s+([1-9]\d{0,3}):([1-9]\d{0,3})(?:\s*[-–—]\s*([1-9]\d{0,3}))?")


def chapter_verses(db, translation, book, chapter):
    # Диапазон по первичному ключу (translation, key), включая книги с номером.
    prefix = reference_key(f"{book} {chapter}")
    rows = db.execute(
        "SELECT key, translation, reference, text FROM verses "
        "WHERE translation = ? AND key >= ? AND key < ?",
        (translation, prefix + " ", prefix + "!"),
    )
    result = {}
    for row in rows:
        number = row["key"][len(prefix) + 1:]
        if number.isdecimal() and len(number) <= 4:
            result[int(number)] = {field: row[field] for field in ("translation", "reference", "text")}
    return result


def neighbors(db, reference, translations):
    match = ADDRESS.fullmatch(reference.strip())
    if not match:
        return []
    book = match[1]
    chapter, start, end = int(match[2]), int(match[3]), int(match[4] or match[3])
    if not 0 <= end - start < 60:
        return []

    results = []
    for name in translations:
        verses = chapter_verses(db, name, book, chapter)
        span = range(start, end + 1)
        if not all(number in verses for number in span):
            continue
        current = verses[start]
        if end != start:
            text = "\n".join(verses[number]["text"] for number in span)
            if len(text) > 1600:
                continue
            address = verses[start]["reference"] + f"–{end}"
            current = dict(current, reference=address, text=text)
        previous = verses.get(start - 1)
        following = verses.get(end + 1)
        if start == 1 and chapter > 1:
            before = chapter_verses(db, name, book, chapter - 1)
            previous = before.get(max(before, default=0))
        if end == max(verses):
            following = chapter_verses(db, name, book, chapter + 1).get(1)
        row = {"previous": previous, "current": current, "next": following}
        if start != end:
            row["first"] = verses[start]
        results.append(row)
    return results
