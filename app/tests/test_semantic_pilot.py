"""Правила стенда проверяются и на ПК без весов и библиотек ML."""

from contextlib import closing
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import TestCase
from unittest.mock import Mock

from backend.domain import Translation
from backend.store import Store
from backend.voice_suggestions import VoiceSuggestions
from pilot.semantic.consensus import combine
from pilot.semantic.ranking import accepted, calibrate, fuse, suggest


class ComparisonTest(TestCase):
    def test_threshold_uses_only_negative_examples_and_requires_strict_advantage(self):
        threshold = calibrate([.71, .75, .55])
        self.assertEqual(accepted([("a", .85), ("b", .75), ("c", .55)], threshold), ["a"])
        self.assertEqual(accepted([("a", float("nan"))], threshold), [])
        for values in ([], [.5, float("nan")]):
            with self.assertRaises(ValueError):
                calibrate(values)

    def test_rank_fusion_merges_addresses_and_caps_output(self):
        self.assertEqual(fuse(["a", "b", "d"], ["b", "c"]), ["b", "a", "c"])
        self.assertEqual(fuse([], []), [])

    def test_agreement_requires_a_clear_lead_or_existing_word_match(self):
        one = dict(lexical=[], hits=[("a", .9), ("b", .7)])
        tie = dict(lexical=[], hits=[("a", .8), ("b", .8)])
        other = dict(lexical=[], hits=[("b", .9), ("a", .5)])
        self.assertEqual(combine(one, tie, [.1, .1]), ["a"])
        self.assertEqual(combine(tie, tie, [.1, .1]), [])
        self.assertEqual(combine(one, other, [.1, .1]), [])
        self.assertEqual(combine(dict(one, lexical=["c"]), other, [.1, .1]), ["c"])

    def test_failed_encoder_cannot_block_an_address_or_change_output(self):
        with TemporaryDirectory() as root, closing(Store(Path(root) / "test.db")) as store:
            store.import_translation(Translation(translation="Пример", verses=[
                {"reference": "Бытие 1:1", "text": "В начале сотворил Бог небо и землю."},
            ]))
            before = store.state.model_dump()
            voice = VoiceSuggestions(store)
            failed = Mock(side_effect=RuntimeError("Ошибка модели"))
            self.assertEqual(suggest([], failed, .7), [])
            failed.assert_called_once()
            failed.reset_mock()
            for phrase in ["Бытие 1:1", "В начале сотворил Бог небо и землю"]:
                matches = voice.segment({"raw": phrase, "e2e": phrase})
                self.assertEqual(suggest([m["reference"] for m in matches], failed, .7), ["Бытие 1:1"])
            failed.assert_not_called()
            self.assertEqual(store.search("Бытие 1:1")[0]["text"], "В начале сотворил Бог небо и землю.")
            self.assertEqual(before, store.state.model_dump())
