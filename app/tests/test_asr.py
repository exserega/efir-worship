from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
import wave

from asr.benchmark import replay, score
from asr.references import candidates, references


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
                self.assertEqual(references(text), expected)

    def test_conflicting_heads_withhold_candidate(self):
        self.assertEqual(candidates({"e2e": "Бытие 1:1", "raw": "Бытие 1:2"}), ())
        self.assertEqual(candidates({"e2e": "Бытие 1:2", "raw": ""}), ("Бытие 1:2",))


class FakeAdapter:
    def reset(self):
        self.packets = []

    def feed(self, packet):
        self.packets.append(len(packet))
        return {"raw": "Бытие", "e2e": ""}

    def finish(self):
        return {"raw": "Бытие первая глава второй стих", "e2e": ""}


class BenchmarkTest(unittest.TestCase):
    def test_stream_flushes_last_packet_and_scores_the_final_reference(self):
        with TemporaryDirectory() as directory:
            path = Path(directory) / "short.wav"
            with wave.open(str(path), "wb") as output:
                output.setparams((1, 2, 16000, 0, "NONE", ""))
                output.writeframes(b"\0" * 5300)
            adapter = FakeAdapter()
            result = replay(path, adapter, 160, realtime=False)
            self.assertEqual(adapter.packets, [5120, 180])
            self.assertEqual(result["references"], ["Бытие 1:2"])
            self.assertTrue(result["candidate_events"][0]["final"])
            metrics = score([{**result, "expected": ["Бытие 1:2"], "delay_ms": None}])
            self.assertEqual(metrics["exact_cases"], 1)
            self.assertEqual(metrics["delay_samples"], 0)
