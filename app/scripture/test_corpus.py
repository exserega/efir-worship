"""Детерминированный генератор фраз для проверки парсера, а не рабочий индекс."""

import argparse
import json
from pathlib import Path

from scripture.books import ALIASES, DISPLAY


TEMPLATES = (
    ("{book} 1:1", "mention"),
    ("{book} один один", "mention"),
    ("Покажите {book}, глава один, стих один", "show"),
    ("Откроем {book}, первую главу, первый стих", "read"),
    ("Первый стих первой главы {book}", "mention"),
    ("{book}, значит, в первой главе, в первом стихе", "mention"),
    ("{book}, глава один, второй, извините, первый стих", "correct"),
)
NEGATIVES = (
    "Марк купил один билет и две книги.",
    "Марк, тебе два места в третьем ряду.",
    "У Марка один знакомый и два брата.",
    "Иоанн сказал, что у него два друга.",
    "Пётр читал два часа, а Иуда ждал три часа.",
    "Мы обсуждали книгу Бытие, потом поговорили о первом дне.",
    "Первое послание Иоанна обсуждали три человека.",
    "Послание Иоанна, глава первая, стих первый.",
    "Царств, глава один, стих один.",
    "Паралипоменон 1:1.",
    "Коринфянам 1:1.",
    "Петра 1:1.",
    "Это третья страница и второй абзац, Марк.",
    "Сейчас мы придём домой и тогда всё вместе обсудим.",
    "Марака один три.",
)


def row(segments, book_id=None, chapter=None, spans=(), intent="mention", active=None, action=None):
    return {
        "segments": segments, "book_id": book_id, "chapter": chapter,
        "verse_start": spans[0][0] if spans else None, "verse_end": spans[-1][1] if spans else None,
        "spans": spans, "intent": intent, "expected_action": action or ("suggest" if book_id else "none"),
        "active": active,
    }


def generate():
    for code, title in DISPLAY.items():
        alias = min(
            (" ".join(key) for key, ids in ALIASES.items() if ids == {code} and key[-1].isalpha()),
            key=lambda text: (len(text), text),
        )
        for name in dict.fromkeys((title, alias)):
            for template, intent in TEMPLATES:
                yield row([template.format(book=name)], code, 1, ((1, 1),), intent)
        yield row([f"откроем {title}", "так, ага, вот первая глава", "первый стих"],
                  code, 1, ((1, 1),), "read")
        yield row([f"{title}, глава один, с первого по третий стих"], code, 1, ((1, 3),))
        yield row([f"{title} 1:1, 3 и 5"], code, 1, ((1, 1), (3, 3), (5, 5)))
    for text in NEGATIVES:
        yield row([text])
    yield row(["Покажите следующий стих"], "MAR", 1, ((4, 4),), "relative", "Марка 1:3")
    yield row(["Предыдущий стих"], "MAR", 1, ((2, 2),), "relative", "Марка 1:3")
    yield row(["Перейдём к следующей главе с первого стиха"], "MAR", 2, ((1, 1),), "relative", "Марка 1:3")
    yield row(["Марака глава первая стих третий"], "MAR", 1, ((3, 3),), "mention", "Марка 1:1")
    yield row(["Псалом сто восемнадцать стих сто семьдесят шесть"], "PSA", 118, ((176, 176),))
    yield row(["В шестнадцатом стихе третьей главы Евангелия от Иоанна"], "JOH", 3, ((16, 16),))
    yield row(["Мк. гл. 1-я ст. 3-й"], "MAR", 1, ((3, 3),))
    yield row(["Иуды третий стих"], "JUD", 1, ((3, 3),))
    yield row(["В первой главе", "Евангелия по Марку", "в третьем стихе"], "MAR", 1, ((3, 3),))
    yield row(["Не показывайте Марка один один"], intent="cancel", action="dismiss")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path)
    path = parser.parse_args().output
    with path.open("x", encoding="utf-8") as output:
        for example in generate():
            print(json.dumps(example, ensure_ascii=False), file=output)


if __name__ == "__main__":
    main()
