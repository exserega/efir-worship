from contextlib import closing
from pathlib import Path
import struct
from tempfile import TemporaryDirectory
import unittest

from asr.utterance import MAX_PACKETS, NOISE_PACKETS, PACKET_BYTES, PAUSE_PACKETS, Utterance
from backend.domain import Translation
from backend.store import Store


SILENCE = bytes(PACKET_BYTES)
SPEECH = struct.pack("<h", 1000) * (PACKET_BYTES // 2)


def sound(level):
    return struct.pack("<h", level) * (PACKET_BYTES // 2)


class Adapter:
    def __init__(self):
        self.resets = 0
        self.packets = []

    def feed(self, pcm):
        self.packets.append(pcm)

    def finish(self):
        return {"e2e": "Бытие 1:1", "raw": "Бытие глава один стих один"}

    def reset(self):
        self.resets += 1


class UtteranceTest(unittest.TestCase):
    def test_pause_finalizes_once_and_keeps_session_open(self):
        adapter = Adapter()
        stream = Utterance(adapter)
        self.assertIsNone(stream.feed(SILENCE))
        self.assertEqual(adapter.packets, [])
        self.assertIsNone(stream.feed(SPEECH))
        self.assertIsNone(stream.feed(SPEECH))
        for _ in range(PAUSE_PACKETS - 1):
            self.assertIsNone(stream.feed(SILENCE))
        self.assertEqual(stream.feed(SILENCE), adapter.finish())
        self.assertIsNone(stream.feed(SILENCE))
        self.assertEqual(adapter.resets, 1)
        stream.feed(SPEECH)
        stream.feed(SPEECH)
        self.assertEqual(stream.finish(), adapter.finish())
        self.assertEqual(adapter.resets, 2)

    def test_single_loud_packet_does_not_create_a_suggestion(self):
        stream = Utterance(Adapter())
        stream.feed(SPEECH)
        for _ in range(PAUSE_PACKETS):
            self.assertIsNone(stream.feed(SILENCE))


    def test_phrase_ends_in_a_room_with_a_loud_fan(self):
        adapter = Adapter()
        stream = Utterance(adapter)
        for number in range(NOISE_PACKETS):
            self.assertIsNone(stream.feed(sound(400 + number % 3 * 40)))
        opened = len(adapter.packets)
        self.assertLess(opened, NOISE_PACKETS / 2)
        for _ in range(NOISE_PACKETS):
            self.assertIsNone(stream.feed(sound(430)))
        self.assertEqual(len(adapter.packets), opened, "the fan alone must not keep the recognizer busy")
        for level in (900, 4000, 3000, 420, 420, 3500, 2000):
            self.assertIsNone(stream.feed(sound(level)))
        for _ in range(PAUSE_PACKETS - 1):
            self.assertIsNone(stream.feed(sound(420)))
        self.assertEqual(stream.feed(sound(420)), adapter.finish())
        self.assertEqual(adapter.packets[opened:][:3], [sound(430), sound(430), sound(900)])

    def test_even_music_is_not_a_pause(self):
        stream = Utterance(Adapter())
        stream.feed(SILENCE)
        for number in range(MAX_PACKETS - 1):
            self.assertIsNone(stream.feed(sound(2000 + number % 5 * 500)), number)
        self.assertTrue(stream.feed(sound(2000)))


class VerseTest(unittest.TestCase):
    def test_voice_search_requires_exact_verse_and_leaves_output_state_untouched(self):
        with TemporaryDirectory() as directory, closing(Store(Path(directory) / "test.sqlite3")) as store:
            fixture = Path(__file__).with_name("fixtures") / "voice-scripture.json"
            store.import_translation(Translation.model_validate_json(fixture.read_bytes()))
            before = store.state.model_dump()
            self.assertEqual(store.exact_verses("Бытие 1:1")[0]["reference"], "Бытие 1:1")
            self.assertEqual(store.exact_verses("Бытие 1:2"), [])
            self.assertEqual(store.state.model_dump(), before)
