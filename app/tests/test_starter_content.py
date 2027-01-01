from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

from backend.starter_content import SERVICES
from backend.store import Store


class StarterContentTest(unittest.TestCase):
    def open_new_library(self, language):
        with TemporaryDirectory() as folder, patch.dict("os.environ", {"EFIR_LANGUAGE": language}):
            store = Store(Path(folder) / "new.sqlite3")
            try:
                return store.state.model_copy(deep=True)
            finally:
                store.close()

    def test_a_new_library_opens_in_the_chosen_language(self):
        english, russian = self.open_new_library("en"), self.open_new_library("ru")
        self.assertEqual((english.title, english.plan[0].title), ("Sunday service", "Welcome"))
        self.assertEqual([plan.title for plan in english.library.plans], ["Service plan"])
        self.assertEqual((russian.title, russian.plan[0].title), ("Воскресное собрание", "Добро пожаловать"))

    def test_an_unknown_language_keeps_the_russian_service(self):
        self.assertEqual(self.open_new_library("de").plan[0].title, "Добро пожаловать")

    def test_both_services_have_the_same_structure(self):
        shape = {key: [(slide.id, slide.kind) for slide in slides] for key, slides in SERVICES.items()}
        self.assertEqual(shape["en"], shape["ru"])

    def test_an_existing_library_keeps_its_service(self):
        with TemporaryDirectory() as folder:
            path = Path(folder) / "library.sqlite3"
            Store(path).close()
            with patch.dict("os.environ", {"EFIR_LANGUAGE": "en"}):
                store = Store(path)
                try:
                    self.assertEqual(store.state.plan[0].title, "Добро пожаловать")
                finally:
                    store.close()
