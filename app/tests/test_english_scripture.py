from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import TestCase

from backend.domain import Translation
from backend.store import Store
from backend.verse_list import ReferenceQuery, from_archive
from scripture.english import ENGLISH, EN_SHORT, ORDER
from scripture.listing import parse_list


class EnglishScriptureTest(TestCase):
    def setUp(self):
        root = TemporaryDirectory()
        self.addCleanup(root.cleanup)
        self.store = Store(Path(root.name) / "library.sqlite3")
        self.addCleanup(self.store.close)
        refs = [f"{book} 1:1" for book in ENGLISH]
        refs.extend(["John 3:16", "John 3:17", "John 4:2", "Psalms 23:1",
                     "Romans 8:28", "Romans 8:29", "Romans 8:30", "1 John 4:8"])
        for name in ("English A", "English B"):
            verses = [dict(reference=r, text=f"{name} {r}") for r in refs]
            self.store.import_translation(Translation(translation=name, verses=verses))

    def test_all_shelf_labels_work_in_search_and_lists(self):
        self.assertEqual(len(set(ORDER)), 66)
        for book, short in zip(ENGLISH, EN_SHORT, strict=True):
            with self.subTest(short=short):
                query = f"{short} 1:1"
                hit, = self.store.search(query, "English A")
                self.assertEqual(hit["reference"], f"{book} 1:1")
                place, = parse_list(query)
                self.assertEqual(place.book, book)

    def test_abbreviations_and_chapter_navigation(self):
        for query, expected in [
            ("jn.3:16", "John 3:16"), ("1 Jn 4:8", "1 John 4:8"),
            ("First John 4:8", "1 John 4:8"), ("II Tim 1:1", "2 Timothy 1:1"),
            ("Song of Songs 1:1", "Song of Solomon 1:1"),
            ("Psalm 23", "Psalms 23:1"), ("Rom. 8:28-30", "Romans 8:28–30"),
        ]:
            with self.subTest(query=query):
                hits = self.store.search(query)
                self.assertEqual([h["reference"] for h in hits], [expected, expected])
        self.assertEqual(len(self.store.search("Jn 3", "English B")), 2)

    def test_parallel_preview_deduplicates_aliases_and_keeps_missing_verses(self):
        query = ReferenceQuery(text="Jn 3:16, 17 and 4:2; John 3:16; 1Jn 4:8; Ps 23:2",
                               translation="English A", parallel="English B")
        items = from_archive(self.store.path, query)
        self.assertEqual([r["reference"] for r in items],
                         ["John 3:16", "John 3:17", "John 4:2", "1 John 4:8", "Psalms 23:2"])
        self.assertTrue(all(not r["problem"] for r in items[:-1]))
        self.assertTrue(items[-1]["problem"])

    def test_and_can_introduce_another_book(self):
        items = parse_list("Jn 3:16 AND Rom 8:28")
        self.assertEqual([(p.book, p.chapter, p.first) for p in items], [("John", 3, 16), ("Romans", 8, 28)])

    def test_no_guessing_invalid_or_ambiguous_books(self):
        for query in ("4 John 1:1", "Jo 1:1", "3 Peter 1:1"):
            self.assertFalse(self.store.search(query))
            place, = parse_list(query)
            self.assertIsNone(place.book)
        self.assertEqual(self.store.search("Rom 8:28-31"), [])
        self.assertEqual(self.store.search("Ин 3:16", "English A"), [])
