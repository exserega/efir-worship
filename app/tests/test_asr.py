from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
import wave

from asr.benchmark import packets, replay, score
from asr.utterance import PACKET_BYTES
from scripture.resolve import SpeechContext, interpret


class ReferenceTest(unittest.TestCase):
    def test_explicit_references_and_negative_phrases(self):
        for text, expected in (
            ("Бытие, первая глава, второй стих.", ("Бытие 1:2",)),
            ("Прочтём Евангелие от Иоанна, глава 3, стих шестнадцать.", ("Иоанна 3:16",)),
            ("Псалом 118 : 176", ("Псалом 118:176",)),
            ("Псалом, глава сто восемнадцать, стих сто семьдесят шесть", ("Псалом 118:176",)),
            ("Бытие 1:1. Иоанна 3:16.", ("Бытие 1:1", "Иоанна 3:16")),
            ("Откройте Бытие. Сегодня мы поговорим об этом.", ()),
            ("Иоанна 3:16–18", ("Иоанна 3:16–18",)),
            ("Иоанна 3:16 – 18", ("Иоанна 3:16–18",)),
            ("Бытие, глава 1, стих двадцать тридцать", ()),
            ("Бытие 0:2", ()),
        ):
            with self.subTest(text=text):
                self.assertEqual(tuple(address.reference for address in interpret(text).addresses), expected)


class FakeRecognizer:
    """Names the verse once the phrase ends."""

    def reset(self):
        self.packets = 0

    def feed(self, packet):
        self.packets += 1
        return {"raw": "бытие"}

    def finish(self):
        return {"raw": "бытие первая глава второй стих"}


class BenchmarkTest(unittest.TestCase):
    def test_phrase_ends_after_the_recording_and_is_scored(self):
        with TemporaryDirectory() as directory:
            path = Path(directory) / "short.wav"
            with wave.open(str(path), "wb") as output:
                output.setparams((1, 2, 16000, 0, "NONE", ""))
                output.writeframes(b"\x00\x10" * (PACKET_BYTES + 90))
            sound = packets(path)
        self.assertEqual({len(packet) for packet in sound}, {PACKET_BYTES})
        found = replay(sound, FakeRecognizer(), SpeechContext())
        self.assertEqual(found["offered"], {})
        # Four quiet packets of 160 ms close the phrase.
        self.assertIn(found["shown"]["Бытие 1:2"], range(640, 800))

    def test_score_separates_what_appears_by_itself(self):
        heard = {"shown": {}, "offered": {}, "load": 0.1}
        verse = {**heard, "shown": {"Бытие 1:2": 700}}
        totals = score([{**verse, "expected": "Бытие 1:2"}, {**verse, "expected": "Бытие 1:3"}, {**verse, "expected": "-"},
                        {**heard, "offered": {"Бытие 1:4": 900}, "expected": "Бытие 1:4 ?"}, {**heard, "expected": "-"}])
        self.assertEqual(totals, {"references": 3, "shown": 1, "offered": 1, "missed": 1, "other_phrases": 2, "wrong": 2,
                                  "median_delay_ms": 900, "load": 0.1})


if __name__ == "__main__":
    unittest.main()
