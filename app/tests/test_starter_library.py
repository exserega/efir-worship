import json
import os
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

from backend.library_repository import SLIDES
from backend.starter_library import DIRECTORY, IN_PLAN, furnish, hymns
from backend.store import Store

HYMNS = list(hymns((DIRECTORY / "hymns.txt").read_text(encoding="utf-8")))
BACKGROUNDS = json.loads((DIRECTORY / "backgrounds.json").read_text(encoding="utf-8"))


class StarterLibraryTest(unittest.TestCase):
    def test_every_listed_file_is_in_the_set(self):
        files = {entry["file"] for entry in BACKGROUNDS}
        self.assertEqual(files, {path.name for path in DIRECTORY.iterdir()} - {"backgrounds.json", "hymns.txt"})
        self.assertLessEqual(set(IN_PLAN), {title for title, *_ in HYMNS})

    def test_lyrics_fit_on_the_screen(self):
        for title, slides in HYMNS:
            self.assertTrue(slides, title)
            for section, words in slides:
                with self.subTest(title=title, section=section):
                    lines = words.split("\n")
                    self.assertLessEqual(len(lines), 3)
                    self.assertLessEqual(max(map(len, lines)), 41)

    def test_a_new_library_gets_backgrounds_and_hymns_once(self):
        for language, folder in (("en", "Hymns"), ("ru", "Гимны")):
            with (self.subTest(language=language), TemporaryDirectory() as home,
                  patch.dict(os.environ, {"EFIR_LANGUAGE": language})):
                path = Path(home) / "new.sqlite3"
                store = Store(path)
                try:
                    self.assertTrue(store.created)
                    title = store.state.title
                    furnish(store)
                    media = store.media.list()
                    self.assertEqual([asset.name for asset in media], [entry[language] for entry in BACKGROUNDS])
                    self.assertTrue(all(store.media.resolve(asset.id) for asset in media))
                    view = store.state.library
                    self.assertEqual([row.title for row in view.folders], [folder])
                    self.assertEqual(len(view.presentations), len(HYMNS) + 1)
                    titles = {row.id: row.title for row in view.presentations}
                    self.assertEqual([titles[item.presentation_id] for item in view.items], [title, *IN_PLAN])
                    # Фон и текст отдельно: ни один слайд не приносит картинку сам.
                    self.assertTrue(all(slide.actions is None for row in view.presentations
                                        for slide in SLIDES.validate_json(store.library.presentation(row.id)["slides"])))
                finally:
                    store.close()
                again = Store(path)
                try:
                    self.assertFalse(again.created)
                    self.assertEqual(len(again.media.list()), len(BACKGROUNDS))
                finally:
                    again.close()

    def test_a_failed_copy_leaves_an_ordinary_library(self):
        with TemporaryDirectory() as home:
            store = Store(Path(home) / "new.sqlite3")
            try:
                before = store.state.model_dump()
                with patch("backend.starter_library.shutil.copyfile", side_effect=OSError), self.assertRaises(OSError):
                    furnish(store)
                self.assertEqual(store.state.model_dump(), before)
                self.assertEqual(store.media.list(), [])
            finally:
                store.close()
