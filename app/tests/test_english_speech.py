import asyncio
from pathlib import Path
import sys
from tempfile import TemporaryDirectory
from types import SimpleNamespace
from unittest import IsolatedAsyncioTestCase, TestCase
from unittest.mock import AsyncMock, Mock, patch

from asr.english import EnglishRecognizer
from backend.domain import Translation
from backend.store import Store
from backend.voice_engine import VoiceEngine, paths
from backend.voice_suggestions import VoiceSuggestions
from scripture.english import ENGLISH
from scripture.english_speech import EnglishContext, parse


class SpokenReferencesTest(TestCase):
    def test_all_books_keep_their_english_names(self):
        for name in ENGLISH:
            with self.subTest(name=name):
                result = parse(name + " chapter one verse one")
                self.assertEqual(result.addresses[0].reference, f"{name} 1:1")

    def test_numbers_book_ordinals_and_ranges(self):
        for text, ref in [
            ("Please turn to John three sixteen.", "John 3:16"),
            ("John 3:16", "John 3:16"),
            ("John chapter three verses sixteen and seventeen", "John 3:16–17"),
            ("first John four eight", "1 John 4:8"),
            ("Second Timothy chapter three and verse sixteen", "2 Timothy 3:16"),
            ("First Corinthians thirteen verses four through seven", "1 Corinthians 13:4–7"),
            ("Psalm one hundred and nineteen verse one hundred and five", "Psalms 119:105"),
            ("Song of Songs chapter two verse one", "Song of Solomon 2:1"),
            ("Romans eight twenty-eight", "Romans 8:28"),
            ("Jude verse three", "Jude 1:3"),
        ]:
            with self.subTest(text=text):
                decision = parse(text)
                self.assertEqual(decision.evidence, "exact")
                self.assertEqual([a.reference for a in decision.addresses], [ref])
        self.assertEqual(len(parse("John 3:16 and Romans 8:28").addresses), 2)

    def test_uncertain_readings_are_never_exact(self):
        for text in ("romans ate twenty eight", "some twenty three verse one", "not John three sixteen"):
            self.assertEqual(parse(text).evidence, "single")
        for text in ("4 John 3:16", "John 3:0", "John 3:16-12", "John 3:16-4:2",
                     "John three verse", "John 1:1-61", "Romans chapter", "Mark your calendars for Friday"):
            self.assertFalse(parse(text).addresses, text)

    def test_pauses_expiry_and_cancellation(self):
        speech = EnglishContext()
        self.assertEqual(speech.accept({"raw": "John chapter three"}).intent, "pending")
        result = speech.accept({"raw": "verse sixteen"})
        self.assertEqual(result.addresses[0].reference, "John 3:16")
        self.assertEqual(result.evidence, "context")
        with patch("scripture.english_speech.monotonic", side_effect=[0, 60]):
            speech.accept({"raw": "John three"})
            self.assertFalse(speech.accept({"raw": "verse sixteen"}).addresses)
        speech.accept({"raw": "John three"})
        self.assertEqual(speech.accept({"raw": "cancel"}).expected_action, "dismiss")
        self.assertFalse(speech.accept({"raw": "verse sixteen"}).addresses)


class SpokenSearchTest(TestCase):
    def setUp(self):
        folder = TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.store = Store(Path(folder.name) / "test.sqlite3")
        self.addCleanup(self.store.close)
        for name in ("Example A", "Example B"):
            self.store.import_translation(Translation(translation=name, verses=[
                dict(reference="John 3:16", text="For God so loved the world that he gave his only Son."),
                dict(reference="John 3:17", text="For God did not send his Son into the world to condemn the world."),
            ]))
        self.voice = VoiceSuggestions(self.store, "en")

    def test_lookup_filter_range_and_quote_without_changing_program(self):
        before = self.store.state.model_dump()
        hit, = self.voice.segment({"raw": "John chapter three verse sixteen"})
        self.assertEqual(len(hit["verses"]), 2)
        self.voice.settings("", "Example A")
        hit, = self.voice.segment({"raw": "John three sixteen through seventeen"})
        self.assertEqual(hit["verses"][0]["translation"], "Example A")
        self.assertEqual(hit["verses"][0]["text"].count("\n"), 1)
        hit, = self.voice.segment({"raw": "The Bible says for God so loved the world"})
        self.assertEqual((hit["reference"], hit["evidence"]), ("John 3:16", "quote"))
        self.assertEqual(len(hit["verses"]), 1)
        long_reading = "some introductory remarks " * 6 + "for God so loved the world that he gave his only Son"
        self.assertEqual(self.voice.segment({"raw": long_reading})[0]["reference"], "John 3:16")
        self.assertFalse(self.voice.segment({"raw": "we will meet on Sunday at noon"}))
        self.assertEqual(self.store.state.model_dump(), before)

    def test_context_uses_the_displayed_edition(self):
        self.voice.settings("John 3:16", "Example B", active_translation="Example A")
        hit, = self.voice.segment({"raw": "next verse"})
        self.assertEqual(hit["reference"], "John 3:17")
        self.assertEqual(hit["verses"][0]["translation"], "Example A")
        self.assertEqual(hit["evidence"], "context")
        hit, = self.voice.segment({"raw": "verse seventeen"})
        self.assertEqual(hit["reference"], "John 3:17")
        self.assertEqual(hit["evidence"], "context")
        self.voice.settings("", None)
        self.assertEqual(self.voice.segment({"raw": "next verse"}), [])

    def test_no_silent_language_fallback(self):
        self.assertFalse(VoiceSuggestions(self.store).segment({"raw": "John three sixteen"}))
        self.assertFalse(self.voice.segment({"raw": "Иоанна три шестнадцать"}))
        with self.assertRaisesRegex(FileNotFoundError, "setup-english"):
            paths({"EFIR_ASR_EN_MODEL_DIR": "absent-english-weights"}, "en")
        with self.assertRaises(ValueError):
            paths({}, "other")


class EnglishModelTest(TestCase):
    def test_model_opens_from_a_folder_with_a_russian_name(self):
        # Native readers of sherpa-onnx lose paths such as C:\Users\Сергей. They must get plain file names.
        opened = {}

        def from_transducer(**options):
            for name in ("tokens", "encoder", "decoder", "joiner"):
                self.assertTrue(options[name].isascii(), options[name])
                opened[name] = Path(options[name]).read_text(encoding="utf-8")
            return Mock()

        library = Mock()
        library.OnlineRecognizer.from_transducer = from_transducer
        started = Path.cwd()
        with TemporaryDirectory() as folder, patch.dict(sys.modules, sherpa_onnx=library, numpy=Mock()):
            model = Path(folder, "Модель речи")
            model.mkdir()
            for name in ("tokens.txt", "encoder.onnx", "decoder.onnx", "joiner.onnx"):
                model.joinpath(name).write_text(name, encoding="utf-8")
            EnglishRecognizer(model)
            self.assertEqual(Path.cwd(), started)
        self.assertEqual(opened, {"tokens": "tokens.txt", "encoder": "encoder.onnx",
                                  "decoder": "decoder.onnx", "joiner": "joiner.onnx"})


class WorkerLanguageTest(IsolatedAsyncioTestCase):
    async def test_english_session_does_not_reuse_a_warm_russian_model(self):
        engine = VoiceEngine()
        old = SimpleNamespace(returncode=None, stdout=asyncio.StreamReader())
        old.stdout.feed_data(b'{"type":"ready"}\n')
        new = object()
        with patch("backend.voice_engine.paths", return_value=("python", "model")), \
                patch("backend.voice_engine.launch", AsyncMock(side_effect=[old, new])) as launch, \
                patch("backend.voice_engine.stop_process", AsyncMock()) as stop:
            await engine.warm(asyncio.Lock())
            self.assertEqual(await engine.take("en"), (new, False))
            stop.assert_awaited_once_with(old)
            launch.assert_awaited_with("python", "model", language="en")
