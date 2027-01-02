from contextlib import closing
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

from backend.domain import Translation
from backend.store import Store
from backend.voice_suggestions import VoiceSuggestions
from scripture.numbers import spelled
from scripture.resolve import SpeechContext, interpret
from scripture.test_corpus import generate


def heads(text):
    return {"raw": text, "e2e": text}


class ScriptureParserTest(unittest.TestCase):
    def test_user_mark_examples(self):
        rows = Path(__file__).with_name("fixtures").joinpath("mark-spoken.txt").read_text(encoding="utf-8")
        for text in rows.splitlines():
            with self.subTest(text=text):
                self.assertEqual([a.reference for a in interpret(text).addresses], ["Марка 1:1"])

    def test_generated_corpus(self):
        books = set()
        for case in generate():
            with self.subTest(case=case):
                stream = SpeechContext()
                active = interpret(case["active"]).addresses[0] if case["active"] else None
                for at, segment in enumerate(case["segments"]):
                    decision = stream.accept(heads(segment), active, now=at)
                self.assertEqual(decision.expected_action, case["expected_action"])
                if case["book_id"]:
                    books.add(case["book_id"])
                    self.assertEqual(len(decision.addresses), 1)
                    addr = decision.addresses[0]
                    self.assertEqual((addr.book_id, addr.chapter, addr.spans),
                                     (case["book_id"], case["chapter"], case["spans"]))
                    self.assertEqual(decision.intent, case["intent"])
                else:
                    self.assertFalse(decision.addresses)
        self.assertEqual(len(books), 66)

    def test_ambiguous_and_numbered_books(self):
        for text, target in (
            ("Иоанна 1:1", "JOH"),
            ("первое послание Иоанна 1:1", "1JO"),
            ("Второе Петра 1:1", "2PE"),
            ("второе к коринфянам 1:1", "2CO"),
            ("Третья книга Царств 1:1", "1KI"),
            ("Первая Паралипоменон 1:1", "1CH"),
            ("Иуда 1:1", "JUD"),
            ("Мк. 1:1", "MAR"),
        ):
            with self.subTest(text=text):
                self.assertEqual([a.book_id for a in interpret(text).addresses], [target])

    def test_conversational_pauses_correction_and_expiration(self):
        stream = SpeechContext()
        stream.accept(heads("Сейчас смотрим Марка"), now=1)
        stream.accept(heads("таак где же это было вроде тут ага аа вот первая глава"), now=6)
        result = stream.accept(heads("таак и наверное 3 стих да 3 стих"), now=10)
        self.assertEqual([a.reference for a in result.addresses], ["Марка 1:3"])
        correction = stream.accept(heads("Нет, второй стих"), now=11)
        self.assertEqual([a.reference for a in correction.addresses], ["Марка 1:2"])
        stream.accept(heads("Сейчас смотрим Марка"), now=14)
        self.assertFalse(stream.accept(heads("первая глава третий стих"), now=40).addresses)

    def test_kingdom_asr_variant_requires_an_explicit_address(self):
        phrase = "Первое царство, девятая глава, четырнадцатый стих."
        self.assertEqual([a.reference for a in interpret(phrase).addresses], ["1 Царств 9:14"])
        self.assertEqual(interpret("Второе царство 2:4").addresses[0].reference, "2 Царств 2:4")
        self.assertFalse(interpret("Первое царство, девять, четырнадцать").addresses)
        self.assertFalse(interpret("Первое царство построило девять крепостей за четырнадцать лет").addresses)
        stream = SpeechContext()
        stream.accept(heads("Первое царство."), now=0)
        stream.accept(heads("Девятая глава."), now=3)
        result = stream.accept(heads("Четырнадцатый стих."), now=6)
        self.assertEqual([a.reference for a in result.addresses], ["1 Царств 9:14"])

    def test_book_names_are_understood_as_they_sound(self):
        # Ослышки двух распознавателей на синтезированной речи.
        for text, expected in (
            ("послание к голатам глава 28 стих 25", "Галатам 28:25"),
            ("откроем послание к голатам пятнадцать двадцать девять", "Галатам 15:29"),
            ("послание к колосянам четвёртая глава шестнадцатый стих", "Колоссянам 4:16"),
            ("второе послание к фиссолоникийцам пятнадцатая глава стих 6", "2 Фессалоникийцам 15:6"),
            ("вторая книга паралепоменон шестая глава четвёртый стих", "2 Паралипоменон 6:4"),
            ("первая книга паралипомен глава 27 стих 22", "1 Паралипоменон 27:22"),
            ("в послании к филиппейцам глава тринадцать стих тринадцать", "Филиппийцам 13:13"),
            ("есферь глава 2 стих 20", "Есфирь 2:20"),
            ("Эсфирь 2:20", "Есфирь 2:20"),
            ("яздра глава 12 стих 4", "Ездра 12:4"),
            ("ниемие третья глава девятнадцатый стих", "Неемия 3:19"),
            ("екатлесиаст глава 6 стих 23", "Екклесиаст 6:23"),
            ("плач еремеи глава четыре стих семнадцать", "Плач Иеремии 4:17"),
            ("иезикиль пятая глава стих 16", "Иезекииль 5:16"),
            ("асия 25 глава стих 18", "Осия 25:18"),
            ("иоэль глава 29 стих 27", "Иоиль 29:27"),
            ("омоз 23 глава двенадцатый стих", "Амос 23:12"),
            ("авдей глава 15 стих 3", "Авдий 15:3"),
            ("иисус новин восьмая глава третий стих", "Иисус Навин 8:3"),
            ("деяние 14 28", "Деяния 14:28"),
            ("песнь песни третья глава девятнадцатый стих", "Песнь песней 3:19"),
            ("псалам одиннадцать пятнадцать", "Псалом 11:15"),
        ):
            with self.subTest(text=text):
                self.assertEqual([a.reference for a in interpret(text).addresses], [expected])

    def test_an_unclear_name_needs_both_chapter_and_verse(self):
        for text in (
            "Откроем вакуум девятнадцать двадцать два",
            "Марака один три",
            "авдей 15 3",
            "Асия два пять",
            "Левин, пять, шесть",
            "сути три пять",
            "Наша третья глава и пятый стих",
            "Сегодня вторая глава, третий стих",
            "Пришли филиппинцы, пять и шесть человек",
            "Галантный кавалер, глава 3 книги, стихи на странице 5",
            "И вот что было приготовляемо на один день: один бык",
        ):
            with self.subTest(text=text):
                self.assertFalse(interpret(text).addresses)

    def test_conflicting_heads_and_cancel(self):
        stream = SpeechContext()
        result = stream.accept({"raw": "Иоанна 1:1", "e2e": "Первое Иоанна 1:1"}, now=0)
        self.assertEqual((result.addresses, result.expected_action), ((), "dismiss"))
        self.assertEqual(stream.accept(heads("не показывайте Марка 1:1")).intent, "cancel")
        self.assertFalse(stream.accept(heads("следующий стих")).addresses)

    def test_repair_is_bound_to_an_active_book_and_explicit_markers(self):
        active = interpret("Марка 1:1").addresses[0]
        text = "марака глава одна стих третий"
        unsure = interpret(text)
        # Показ без подтверждения разрешён только для evidence «exact».
        self.assertEqual((unsure.addresses[0].reference, unsure.evidence), ("Марка 1:3", "similar_name"))
        self.assertEqual(interpret(text, active).addresses[0].reference, "Марка 1:3")
        self.assertFalse(interpret("марака один три", active).addresses)
        self.assertEqual(interpret("Луки глава одна стих третий", active).addresses[0].reference, "Луки 1:3")


    def test_numbers_in_words(self):
        for digits, words in {
            "7 светильников": "семь светильников", "100 овец": "сто овец", "1 раз": "один раз",
            "10 000 причин": "десять тысяч причин", "1 000 лет": "тысяча лет", "2 000": "две тысячи",
            "21 000": "двадцать одна тысяча", "12 000": "двенадцать тысяч", "144 000": "сто сорок четыре тысячи",
            "3 16": "три шестнадцать", "365 дней": "триста шестьдесят пять дней", "5 200": "пять тысяч двести",
            "007": "007", "1000000": "1000000", "слово": "слово",
        }.items():
            self.assertEqual(spelled(digits), words)


class VoiceSuggestionsTest(unittest.TestCase):
    def test_translation_validation_and_quote_lookup(self):
        with TemporaryDirectory() as directory, closing(Store(Path(directory) / "test.sqlite3")) as store:
            store.import_translation(Translation.model_validate({
                "translation": "Первый",
                "verses": [
                    {"reference": "Марка 1:1", "text": "Начало Евангелия Иисуса Христа, Сына Божия."},
                    {"reference": "Марка 1:2", "text": "Как написано у пророков."},
                    {"reference": "Иоанна 3:16", "text": "Ибо так возлюбил Бог мир, что отдал Сына Своего."},
                ],
            }))
            store.import_translation(Translation.model_validate({
                "translation": "Второй",
                "verses": [{"reference": "Марка 1:1", "text": "Текст второго перевода."}],
            }))
            voice = VoiceSuggestions(store)
            voice.settings("Марка 1:1", "Первый")
            result = voice.segment(heads("Марка 1:1–2"))
            self.assertEqual([v["translation"] for v in result[0]["verses"]], ["Первый"])
            self.assertEqual(voice.segment(heads("Марка 1:1–3"))[0]["verses"], [])
            self.assertEqual(voice.segment(heads("следующий стих"))[0]["reference"], "Марка 1:2")
            quote = voice.segment(heads("ибо так возлюбил Бог мир"))
            self.assertEqual((quote[0]["reference"], quote[0]["evidence"]), ("Иоанна 3:16", "quote"))
            self.assertIsNone(voice.segment(heads("Марк купил два билета и одну книгу")))
            self.assertEqual(voice.segment(heads("отмена")), [])
            self.assertEqual(store.state.revision, 0)
