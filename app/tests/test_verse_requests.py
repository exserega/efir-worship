import asyncio
import json
from pathlib import Path
from tempfile import TemporaryDirectory
from types import SimpleNamespace
from unittest import IsolatedAsyncioTestCase
from unittest.mock import AsyncMock

from backend.domain import Translation
from backend.store import Store
from backend.voice import receive_audio, relay_results
from backend.voice_suggestions import VoiceSuggestions
from scripture.commands import verse_request


SYN = "Синодальный перевод"
NRT = "НРП 2023"


def heads(text):
    return {"raw": text, "e2e": text}


class VoiceRequestTests(IsolatedAsyncioTestCase):
    def setUp(self):
        tmp = TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.store = Store(Path(tmp.name) / "test.sqlite3")
        self.addCleanup(self.store.close)
        for name in (SYN, NRT):
            self.load(name, ["3:15", "3:16", "3:17", "4:1", "4:3"])
        self.voice = VoiceSuggestions(self.store)
        self.before = self.store.state.model_dump()

    def load(self, name, refs):
        self.store.import_translation(Translation(translation=name, verses=[
            dict(reference="Иоанна " + ref, text=f"{name} {ref}") for ref in refs
        ]))

    def show(self, address="3:16", name=SYN, translation=None):
        self.voice.settings("Иоанна " + address, translation, active_translation=name,
                            active_text=f"{name} {address}")

    def tearDown(self):
        self.assertEqual(self.store.state.model_dump(), self.before)

    def test_only_confirmed_verse_is_anchor(self):
        self.assertEqual(self.voice.segment(heads("следующий стих")), [])
        self.assertIn("Сначала", self.voice.notice)
        self.voice.segment(heads("Иоанна 3:16"))
        self.assertEqual(self.voice.segment(heads("следующий стих")), [])
        self.show()
        self.voice.segment(heads("Иоанна 4:3"))
        for phrase in ("Теперь следующий стих", "Покажите, пожалуйста, следующий стих.", "стих дальше"):
            hit, = self.voice.segment(heads(phrase))
            self.assertEqual((hit["intent"], hit["reference"]), ("next", "Иоанна 3:17"))
            self.assertEqual(hit["verses"][0]["translation"], SYN)
        hit, = self.voice.segment(heads("Давайте прочитаем предыдущий стих."))
        self.assertEqual((hit["intent"], hit["reference"]), ("previous", "Иоанна 3:15"))
        self.voice.settings("", None)
        self.assertEqual(self.voice.segment(heads("в новом русском переводе")), [])

    def test_boundaries_and_gaps_use_the_same_neighbors_as_buttons(self):
        self.show("3:17")
        self.assertEqual(self.voice.segment(heads("следующий стих"))[0]["reference"], "Иоанна 4:1")
        self.show("4:1")
        self.assertEqual(self.voice.segment(heads("стих назад"))[0]["reference"], "Иоанна 3:17")
        self.assertEqual(self.voice.segment(heads("следующий стих")), [])
        self.assertIn(SYN, self.voice.notice)
        self.show("3:15")
        self.assertEqual(self.voice.segment(heads("предыдущий стих")), [])

    def test_switch_translation_and_passage_preserve_filter(self):
        self.show(translation=SYN)
        for phrase in ("В новом русском переводе", "Теперь в НРП", "Покажи новый русский перевод"):
            hit, = self.voice.segment(heads(phrase))
            self.assertEqual(hit["intent"], "translation")
            self.assertEqual(hit["verses"][0]["text"], f"{NRT} 3:16")
        hit, = self.voice.segment(heads("следующий стих в новом русском переводе"))
        self.assertEqual(hit["verses"][0]["text"], f"{NRT} 3:17")
        self.assertEqual(self.voice.translation, SYN)
        self.assertEqual(self.voice.segment(heads("В синодальном переводе")), [])
        self.voice.settings("Иоанна 3:15–16", None, active_translation=NRT,
                            active_text=f"{NRT} 3:15\n{NRT} 3:16")
        hit, = self.voice.segment(heads("а теперь синодальный"))
        self.assertEqual(hit["verses"][0]["text"], f"{SYN} 3:15\n{SYN} 3:16")
        hit, = self.voice.segment(heads("следующий стих"))
        self.assertEqual(hit["verses"][0]["text"], f"{NRT} 3:17")

    def test_explicit_address_with_translation_takes_priority(self):
        self.show(translation=SYN)
        hit, = self.voice.segment(heads("Откройте Иоанна 3:17 в новом русском переводе"))
        self.assertEqual(hit["verses"][0]["text"], f"{NRT} 3:17")
        self.assertEqual(hit["evidence"], "exact")
        self.assertEqual(self.voice.translation, SYN)
        self.assertEqual(self.voice.segment({"raw": "Иоанна 3:17 в НРП",
                                             "e2e": "Иоанна 3:17 в Синодальном переводе"}), [])
        hit, = self.voice.segment(heads("Иоанна 3:16 в новом русском переводе"))
        self.assertEqual(hit["intent"], "translation")

    def test_discussion_negation_and_conflicting_transcripts(self):
        self.show()
        for text in ("Он сказал следующий стих", "«Следующий стих»", "слова предыдущий стих",
                     "не нужно показывать следующий стих", "фраза в новом русском переводе",
                     "Следующий стих нашей песни", "не надо в синодальном переводе"):
            with self.subTest(text=text):
                self.assertIsNone(verse_request(text))
                self.assertFalse(self.voice.segment(heads(text)))
        self.assertEqual(self.voice.segment({"raw": "следующий стих", "e2e": "предыдущий стих"}), [])
        self.assertIn("неоднозначно", self.voice.notice)
        self.assertEqual(self.voice.segment({"raw": "следующий стих", "e2e": "«Следующий стих»"}), [])

    def test_invalid_source_filtered_text_and_pending_are_not_reused(self):
        self.voice.settings("Иоанна 3:16", None, active_translation=SYN, active_text="Свой текст")
        self.assertEqual(self.voice.segment(heads("следующий стих")), [])
        self.show()
        self.voice.segment(heads("Марка"))
        self.show("3:17")
        self.assertFalse(self.voice.segment(heads("первая глава первый стих")))
        self.load(NRT, ["3:15"])
        self.assertEqual(self.voice.segment(heads("в новом русском переводе")), [])
        self.assertIn(NRT, self.voice.notice)
        self.assertEqual(self.voice.segment(heads("Иоанна 3:16"))[0]["reference"], "Иоанна 3:16")

    async def test_wire_context_and_legacy_settings(self):
        ready = asyncio.Event()
        ready.set()
        for extra in ({}, dict(activeTranslation=SYN, activeText=f"{SYN} 3:16", context="last")):
            settings = dict(type="settings", active="Иоанна 3:16", translation=SYN, **extra)
            socket = SimpleNamespace(query_params={}, send_json=AsyncMock(), receive=AsyncMock(side_effect=[
                {"type": "websocket.receive", "text": json.dumps(settings)}, {"type": "websocket.disconnect"}
            ]))
            await receive_audio(socket, None, ready, self.voice)
            pipe = asyncio.StreamReader()
            pipe.feed_data(json.dumps(dict(type="segment", heads=heads("следующий стих"))).encode() + b"\n")
            pipe.feed_eof()
            await relay_results(socket, pipe, ready, self.voice)
            result = socket.send_json.await_args.args[0]
            self.assertEqual(result["context"], extra.get("context"))
            self.assertEqual(result["matches"][0]["reference"], "Иоанна 3:17")
