import json
import lzma
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import TestCase

from backend.bundled_translations import DIRECTORY, install
from backend.domain import Translation
from backend.store import Store
from scripture.books import DISPLAY
from backend.bible_shelf import ENGLISH, read_shelf

SYN = "Синодальный перевод"
WEB = "World English Bible Updated (WEBP)"


class BundledTranslationsTest(TestCase):
    def setUp(self):
        root = TemporaryDirectory()
        self.addCleanup(root.cleanup)
        self.store = Store(Path(root.name) / "test.sqlite3")
        self.addCleanup(self.store.close)
        self.folder = Path(root.name) / "editions"

    def test_every_edition_reaches_a_new_computer_once(self):
        self.assertEqual(install(self.store, DIRECTORY), [SYN, WEB])
        self.assertEqual(set(self.store.translations()), {WEB, SYN})
        for name in self.store.translations():
            books = {row[0].rsplit(" ", 1)[0] for row in self.store.db.execute(
                "SELECT reference FROM verses WHERE translation = ?", (name,))}
            self.assertEqual(books, set(DISPLAY.values()) if name == SYN else set(ENGLISH))
            self.assertEqual(len(books), 66)
            ref = "Иоанна 3:16" if name == SYN else "John 3:16"
            self.assertEqual(len(self.store.exact_verses(ref, name)), 1)
        self.assertEqual(install(self.store, DIRECTORY), [])
        self.assertEqual(self.store.search("God so loved the world", WEB)[0]["reference"], "John 3:16")
        self.assertEqual(self.store.search("Ин 3:16", SYN)[0]["reference"], "Иоанна 3:16")
        self.assertEqual([r["name"] for r in read_shelf(self.store.path, WEB)], list(ENGLISH))
        self.assertEqual(self.store.search("Acts 8:37", WEB), [])

    def test_existing_edition_stays_untouched(self):
        verse = [{"reference": "Иоанна 3:16", "text": "Своя правка"}]
        self.store.import_translation(Translation(translation=SYN, verses=verse))
        self.assertEqual(install(self.store, DIRECTORY), [WEB])
        self.assertEqual(self.store.exact_verses("Иоанна 3:16", SYN)[0]["text"], "Своя правка")

    def test_damaged_edition_is_not_imported(self):
        self.folder.mkdir()
        body = json.dumps({"translation": "Проба", "verses": [{"reference": "Иоанна 3:16", "text": "Стих"}]})
        (self.folder / "probe.json.xz").write_bytes(lzma.compress(body.encode()))
        (self.folder / "catalog.json").write_text(
            json.dumps([{"translation": "Проба", "file": "probe.json.xz", "verses": 2}]), encoding="utf-8")
        with self.assertRaisesRegex(ValueError, "повреждён"):
            install(self.store, self.folder)
        self.assertEqual(self.store.translations(), [])

    def test_missing_folder_changes_nothing(self):
        self.assertEqual(install(self.store, self.folder), [])
