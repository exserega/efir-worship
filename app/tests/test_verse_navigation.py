from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import TestCase

from backend.bible_shelf import read_shelf, passage_slides
from backend.library_models import CreatePassage
from backend.stage_control import InvalidCommand
from backend.domain import ScriptureText, Translation
from backend.store import Store


class VerseNavigationTest(TestCase):
    def setUp(self):
        root = TemporaryDirectory()
        self.addCleanup(root.cleanup)
        self.store = Store(Path(root.name) / "verses.db")
        self.addCleanup(self.store.close)
        self.load("А", ["3:10", "3:9", "4:1", "4:2", "4:4", "5:1"])
        self.load("Б", ["3:10", "3:11", "3:9"])

    def load(self, name, refs):
        self.store.import_translation(Translation(translation=name, verses=[
            {"reference": "1 Иоанна " + ref, "text": name + " " + ref} for ref in refs
        ]))

    def test_shelf_uses_imported_numbers_and_no_search(self):
        book, = read_shelf(self.store.path, "А")
        self.assertEqual(book["chapters"], [3, 4, 5])
        rows = read_shelf(self.store.path, "А", "1 Иоанна", 4)
        self.assertEqual([row["number"] for row in rows], [1, 2, 4])
        self.assertFalse(read_shelf(self.store.path, "Б", "1 Иоанна", 4))

    def test_passage_checks_both_sources_and_gaps(self):
        op = CreatePassage(kind="create_passage", title="Отрывок", translation="А",
                           book="1 Иоанна", chapter=3, first=9, last=10, merge=True, add_to_plan=True)
        a, = passage_slides(self.store.db, op)
        self.assertEqual(a.reference, "1 Иоанна 3:9–10")
        self.assertEqual(a.text, "А 3:9\nА 3:10")
        pair, = passage_slides(self.store.db, op.model_copy(update=dict(parallel="Б")))
        self.assertEqual(pair.parallel_text, "Б 3:9\nБ 3:10")
        for changes in (dict(chapter=4, first=1, last=2, parallel="Б"),
                        dict(chapter=4, first=1, last=4), dict(last=8)):
            with self.assertRaises(InvalidCommand):
                passage_slides(self.store.db, op.model_copy(update=changes))

    def lookup(self, address):
        return self.store.verse_neighbors("1 Иоанна " + address)

    def test_numeric_order_cross_chapter_and_translation_isolation(self):
        before = self.store.state.model_dump()
        a, b = self.lookup("3:10")
        self.assertEqual(a["previous"]["text"], "А 3:9")
        self.assertEqual(a["next"]["text"], "А 4:1")
        self.assertEqual(b["next"]["text"], "Б 3:11")
        self.assertEqual(self.lookup("4:1")[0]["previous"], a["current"])
        self.assertEqual(self.store.state.model_dump(), before)
        self.assertEqual(ScriptureText(**b["current"]).material().translation, "Б")

    def test_missing_verses_and_invalid_addresses(self):
        self.assertIsNone(self.lookup("4:2")[0]["next"])
        self.assertIsNone(self.lookup("4:4")[0]["previous"])
        self.assertIsNone(self.lookup("5:1")[0]["next"])
        self.assertIsNone(self.lookup("3:9")[0]["previous"])
        for address in ("4:3", "4:2–4", "3:10–9", "3:1–200", "3:10,11", "3:10 текст"):
            self.assertEqual(self.lookup(address), [])
        self.assertEqual(self.store.verse_neighbors("Иоанна 3:10"), [])

    def test_passage_search_and_first_verse(self):
        a, b = self.lookup("3:9–10")
        self.assertEqual(a["first"], self.lookup("3:9")[0]["current"])
        for dash in ("-", "–", " — "):
            self.assertEqual(self.store.search(f"1 Иоанна 3:9{dash}10"), [a["current"], b["current"]])
        self.assertEqual(self.store.search("1 Иоанна 4:2-4"), [])
        self.store.import_translation(Translation(translation="В", verses=[
            {"reference": f"Иоанна 1:{n}", "text": str(n)} for n in range(1, 9)
        ]))
        found, = self.store.search("Иоана 1:1-7")
        self.assertEqual(found["reference"], "Иоанна 1:1–7")
        self.assertEqual(found["text"].splitlines(), list("1234567"))

    def test_range_and_replacement(self):
        a, b = self.lookup("3:9–10")
        self.assertEqual(a["current"]["text"], "А 3:9\nА 3:10")
        self.assertEqual(b["next"]["text"], "Б 3:11")
        self.load("Б", ["3:9"])
        self.assertEqual(self.lookup("3:9–10"), [a])
