from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import TestCase

from backend.nrt_import import CODES, convert, plain_text
from scripture.books import DISPLAY


class NrtImportTest(TestCase):
    def test_book_numbers_are_not_sequential(self):
        self.assertEqual(len(CODES), 66)
        self.assertEqual(set(CODES.values()), set(DISPLAY))
        self.assertEqual(DISPLAY[CODES[500]], "Иоанна")
        self.assertEqual(DISPLAY[CODES[520]], "Римлянам")
        self.assertEqual(DISPLAY[CODES[690]], "1 Иоанна")

    def test_remove_layout_and_notes_preserve_words(self):
        self.assertEqual(plain_text("<pb/><t>А <i>Б</i><f>[23]</f>,</t> <t><J>В</J> <e>Г</e>.</t>"), "А Б, В Г.")
        for source in ("<pb/>", "<f>[5]</f>", "А <unknown>Б</unknown>"):
            with self.assertRaises(ValueError):
                plain_text(source)

    def test_reject_unknown_edition_before_opening(self):
        with TemporaryDirectory() as root:
            path = Path(root) / "other.zip"
            path.write_bytes(b"other")
            with self.assertRaisesRegex(ValueError, "Архив"):
                convert(path)
