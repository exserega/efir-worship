from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import TestCase

from backend.domain import Translation, Verse, reference_key
from backend.store import Store
from backend.voice_suggestions import VoiceSuggestions


class QuoteSearchTest(TestCase):
    def setUp(self):
        root = TemporaryDirectory()
        self.addCleanup(root.cleanup)
        self.store = Store(Path(root.name) / "verses.db")
        self.addCleanup(self.store.close)
        self.load("Первый", {
            "Иоанна 3:16": "Ибо так возлюбил Бог мир, что отдал Сына Своего Единородного.",
            "Бытие 1:1": "В начале сотворил Бог небо и землю.",
            "Иакова 2:26": "Как тело без духа мертво, так и вера без дел мертва.",
            "Пример 1:1": "Мастер строит высокий деревянный дом у реки.",
            "Пример 1:2": "Мастер строит " + "совсем далеко " * 20 + "деревянный высокий дом.",
        })
        self.load("Второй", {"Иоанна 3:16": "Бог полюбил мир и отдал своего единственного сына."})
        self.voice = VoiceSuggestions(self.store)

    def load(self, name, verses):
        self.store.import_translation(Translation(translation=name, verses=[
            {"reference": ref, "text": text} for ref, text in verses.items()
        ]))

    def segment(self, text):
        return self.voice.segment({"raw": text, "e2e": text})

    def test_approximate_quote_points_to_imported_verses_without_publication(self):
        before = self.store.state.model_dump()
        phrase = "Возлюбил Бог мир и отдал сына своего"
        match, = self.segment(phrase)
        self.assertEqual(match["reference"], "Иоанна 3:16")
        self.assertEqual(match["evidence"], "similar_quote")
        self.assertEqual(match["quote_stats"]["Первый"], {
            "exact": False, "matched": 5, "total": 5, "consecutive": 3,
        })
        self.assertEqual(match["quote_stats"]["Второй"]["matched"], 4)
        self.assertCountEqual(match["verses"], self.store.exact_verses("Иоанна 3:16"))
        self.assertEqual(match["verses"][0]["translation"], "Первый")
        self.voice.settings("", "Второй")
        selected, = self.segment(phrase)
        self.assertEqual(selected["verses"], self.store.exact_verses("Иоанна 3:16", "Второй"))
        self.assertEqual(list(selected["quote_stats"]), ["Второй"])
        self.assertEqual(before, self.store.state.model_dump())

    def test_order_and_density_without_any_shared_adjacent_pair(self):
        match, = self.segment("Дом деревянный строит мастер высокий возле реки")
        self.assertEqual(match["reference"], "Пример 1:1")
        self.assertFalse(match["quote_stats"]["Первый"]["exact"])
        self.assertEqual(self.segment("Вера без дел мертва")[0]["evidence"], "quote")
        self.assertEqual(self.segment("Бог сотворил землю и небо в начале")[0]["reference"], "Бытие 1:1")

    def test_digits_of_the_recognizer_match_number_words_of_a_verse(self):
        self.load("Первый", {"Пример 2:1": "Семь золотых светильников горели, и двенадцать ворот стояли открытыми.",
                             "Пример 2:2": "Двадцать семь глав и восемнадцать стихов прочитал мастер."})
        match, = self.segment("7 золотых светильников горели и двенадцать ворот")
        self.assertEqual((match["reference"], match["evidence"]), ("Пример 2:1", "quote"))
        self.assertFalse(self.segment("Читаем 27 глав и 18 стихов"))

    def test_spelling_variants_in_quotes_preserve_address_keys(self):
        self.load("Первый", {"Пример 1:1": "Ребёнок несёт зелёный клён домой."})
        match, = self.segment("Ребенок несет зеленый клен домой")
        self.assertEqual(match["evidence"], "quote")
        self.assertEqual(match["verses"][0]["text"], "Ребёнок несёт зелёный клён домой.")
        self.assertEqual(reference_key("ПЁТР 1:1"), "пётр 1 1")
        with self.assertRaisesRegex(ValueError, "Введите название книги"):
            Verse(reference="!!!", text="Проверка")

    def test_noisy_input_does_not_trigger_a_match(self):
        for phrase in ("Дом мастер дом мастер дом", "мир и бог", "и это было так",
                       "Я отдал сына своего в музыкальную школу", "Бог любит нас и мы любим Бога",
                       "Вера без добрых дел на самом деле помогает", "совсем " * 28):
            with self.subTest(phrase):
                self.assertFalse(self.segment(phrase))
        self.assertFalse(self.voice.segment({"raw": "друзья на этом все",
                                             "e2e": "в начале сотворил бог небо и землю"}))

    def test_distinct_references_and_filter_before_limit(self):
        for name in ("Первый", "Второй"):
            self.load(name, {f"Пример 1:{i}": "Мастер строит высокий деревянный дом." for i in range(1, 5)})
        results = self.segment("Мастер строит высокий деревянный дом")
        self.assertEqual(len(set(m["reference"] for m in results)), 3)
        self.assertTrue(all(len(m["verses"]) == 2 for m in results))
        direct, = self.segment("Иоанна 3:16")
        self.assertEqual(direct["verses"], [])
        self.assertNotIn("quote_stats", direct)
