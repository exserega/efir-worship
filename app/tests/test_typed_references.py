"""Queries from the search field and references pasted from a message."""
from pathlib import Path
import unittest

from backend.bible_shelf import SHORT
from scripture.books import DISPLAY
from scripture.english import ENGLISH, EN_SHORT, ORDER
from scripture.listing import parse_list
from scripture.typed import typed_places


def label(place):
    if place.first is None:
        return f"{place.book} {place.chapter}"
    last = "" if place.last == place.first else f"–{place.last or ''}"
    return f"{place.book} {place.chapter}:{place.first}{last}"


class TypedReferencesTest(unittest.TestCase):
    def test_queries(self):
        path = Path(__file__).with_name("fixtures") / "typed-references.txt"
        for line in path.read_text(encoding="utf-8").splitlines():
            if line and not line.startswith("#"):
                query, _, expected = line.partition(" -> ")
                with self.subTest(query=query):
                    self.assertEqual("; ".join(map(label, typed_places(query) or ())), expected)

    def test_labels_of_the_desk(self):
        for names, labels in (([DISPLAY[code] for code in ORDER], SHORT), (ENGLISH, EN_SHORT)):
            for name, short in zip(names, labels, strict=True):
                for form in (short, short.lower(), name):
                    with self.subTest(form=form):
                        place, = typed_places(f"{form} 1:2")
                        self.assertEqual((place.book, place.chapter, place.first), (name, 1, 2))

    def test_ordinary_words_are_not_references(self):
        for query in ("3 дня", "12 учеников", "5 хлебов и 2 рыбы", "сорок дней", "марк", "два или три", "number 7",
                      "two fish and five loaves", "ten commandments", "mark of the beast", "3:16", "love is patient"):
            with self.subTest(query=query):
                self.assertIsNone(typed_places(query))

    def test_unknown_books_find_nothing(self):
        for query in ("4 John 3:16", "4 Иоанна 3:16", "Jo 1:1", "John 4-3", "Ин 3:5-2"):
            with self.subTest(query=query):
                self.assertEqual([place.book for place in typed_places(query)], [None])

    def test_lists(self):
        for text, expected in [
            ("1st John 4:8; 2nd Timothy 3:16", ["1 John 4:8", "2 Timothy 3:16"]),
            ("First Epistle of John 4:8\nRevelation of John 3:20", ["1 John 4:8", "Revelation 3:20"]),
            ("First reading: John 3:16", ["John 3:16"]),
            ("Romans 8-9; Jude 24-25; Philemon 6", ["Romans 8", "Romans 9", "Jude 1:24–25", "Philemon 1:6"]),
            ("1-е послание ап. Иоанна 4:8; Откр. Иоанна 3:20", ["1 Иоанна 4:8", "Откровение 3:20"]),
            ("1-ое Иоанна 4:8, Первое послание апостола Петра 5:7", ["1 Иоанна 4:8", "1 Петра 5:7"]),
            ("Иуды 3, 5; Флм 6", ["Иуды 1:3", "Иуды 1:5", "Филимону 1:6"]),
            ("Ис. Нав. 1:8; Ис. 53:5", ["Иисус Навин 1:8", "Исаия 53:5"]),
            ("Встреча is 5:30, John 3:16", ["None 5:30", "John 3:16"]),
            ("послание Иоанна 4:8", ["None 4:8"]),
        ]:
            with self.subTest(text=text):
                self.assertEqual([label(place) for place in parse_list(text)], expected)


if __name__ == "__main__":
    unittest.main()
