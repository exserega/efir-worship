from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import TestCase

from backend.domain import Translation
from backend.manual_search import from_archive
from backend.store import Store


class ManualSearch(TestCase):
    def setUp(self):
        tmp = TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.store = Store(Path(tmp.name) / "библия 1.db")
        self.addCleanup(self.store.close)
        for name in ("Первый", "Второй"):
            rows = [dict(reference=f"Иоанна 3:{i}", text=text, translation=name) for i, text in enumerate((
                "Всё могущее", "Всё, могу!", "Ибо так возлюбил Бог мир", "Ибо Он возлюбил нас"), 1)]
            self.store.import_translation(Translation(translation=name, verses=rows))

    def test_phrase_prefix_partial_translation_and_punctuation(self):
        find = lambda q: [r["reference"] for r in from_archive(self.store.path, q, "Первый")]
        self.assertEqual(find("все — МОГУ!")[0], "Иоанна 3:2")
        self.assertEqual(find("Ибо... ТАК, возлю")[0], "Иоанна 3:3")
        self.assertEqual(find("мир возлюбил"), ["Иоанна 3:3"])
        self.assertIn("Иоанна 3:4", find("ибо неизвестно нас"))
        self.assertEqual(find("..."), [])

    def test_exact_address_chapter_and_range(self):
        self.assertEqual(len(self.store.search("ин 3 2")), 2)
        self.assertEqual(len(self.store.search("Иоанна 3", "Первый")), 4)
        self.assertEqual(self.store.search("Ин. 3:2-3", "Первый")[0]["reference"], "Иоанна 3:2–3")
        for address in ("Ин 3:99", "Ин 3:2–5", "Ин 3:4–1", "Ибо 3:1"):
            self.assertEqual(self.store.search(address), [])

    def test_every_edition_of_a_found_place_survives_the_limit(self):
        # Двенадцать мест в двух переводах дают 24 строки, а выдача ограничена двадцатью.
        for name, tail in (("A", "came near"), ("B", "came near him")):
            rows = [dict(reference=f"Mark 1:{i}", text=f"verse {i} the son of man {tail}", translation=name)
                    for i in range(1, 13)]
            self.store.import_translation(Translation(translation=name, verses=rows))
        rows = self.store.search("son of man")
        places = {row["reference"] for row in rows}
        self.assertGreaterEqual(len(places), 10)
        for place in places:
            self.assertEqual({row["translation"] for row in rows if row["reference"] == place}, {"A", "B"}, place)
        self.assertEqual(len({(row["translation"], row["reference"]) for row in rows}), len(rows))
        self.assertEqual({row["translation"] for row in self.store.search("son of man", "B")}, {"B"})
        # В другом переводе слов может не быть, тогда он к месту не добавляется.
        self.store.import_translation(Translation(translation="C", verses=[
            dict(reference="Mark 1:1", text="something else", translation="C")]))
        self.assertNotIn("C", {row["translation"] for row in self.store.search("son of man")})
