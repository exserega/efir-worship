"""Phrases from sermons and announcements against the real parsers, without a recognizer.

fixtures/spoken-* say what a preacher means, fixtures/around-* what else is said in the same breath,
fixtures/heard-* how the recognizer may write it.
"""
from pathlib import Path
import unittest

from scripture.english_speech import EnglishContext
from scripture.grammar import Address
from scripture.resolve import SpeechContext


SPOKEN = {"mention", "show", "read"}  # The same rule as frontend/src/scripture/namedVerse.ts.


def phrases(language):
    for kind in ("spoken", "around", "heard"):
        lines = Path(__file__).with_name("fixtures").joinpath(f"{kind}-{language}.txt").read_text(encoding="utf-8")
        for line in lines.splitlines():
            if line and not line.startswith("#"):
                phrase, _, expected = line.partition(" -> ")
                yield phrase, expected


class SpokenReferencesTest(unittest.TestCase):
    def check(self, language, context, heads):
        for phrase, expected in phrases(language):
            with self.subTest(phrase=phrase):
                decision = context().accept(heads(phrase))
                found = [address.reference for address in decision.addresses]
                shown = found if decision.evidence == "exact" and len(found) == 1 and decision.intent in SPOKEN else []
                if expected == "-":
                    self.assertEqual(shown, [])
                elif expected.endswith(" ?"):
                    self.assertEqual((found, shown), ([expected.removesuffix(" ?")], []))
                else:
                    self.assertEqual(shown, [expected], (found, decision.evidence))

    def test_english(self):
        self.check("en", EnglishContext, lambda text: {"raw": text})

    def test_russian(self):
        self.check("ru", SpeechContext, lambda text: {"raw": text, "e2e": text})

    def test_pause_inside_a_title(self):
        """The recognizer cuts speech at a pause. Both readings are offered, neither is shown by itself."""
        cases = [
            (EnglishContext, ["let's open the first epistle of", "john chapter four verse eight"], ["1 John 4:8", "John 4:8"]),
            (EnglishContext, ["the first letter of", "john", "chapter four verse eight"], ["1 John 4:8"]),
            (EnglishContext, ["second letter to", "timothy three sixteen"], ["2 Timothy 3:16"]),
            (SpeechContext, ["Откроем первое послание", "Иоанна, четвертая глава, восьмой стих"], ["1 Иоанна 4:8", "Иоанна 4:8"]),
            (SpeechContext, ["Откровение", "Иоанна, третья глава, двадцатый стих"], ["Откровение 3:20", "Иоанна 3:20"]),
            (SpeechContext, ["Второе послание апостола Павла", "к Тимофею, третья глава, шестнадцатый стих"],
             ["2 Тимофею 3:16"]),
            (EnglishContext, ["turn to lamentations", "of jeremiah chapter three verse twenty two"],
             ["Lamentations 3:22", "Jeremiah 3:22"]),
            (SpeechContext, ["Откроем первое", "Иоанна, четвертая глава, восьмой стих"], ["1 Иоанна 4:8", "Иоанна 4:8"]),
            (SpeechContext, ["Плач", "Иеремии, третья глава, двадцать второй стих"], ["Плач Иеремии 3:22", "Иеремия 3:22"]),
            # Three letters of John have a first chapter, so the Gospel waits for the operator.
            (SpeechContext, ["Откроем послание", "Иоанна один восемь"], ["Иоанна 1:8"]),
        ]
        for context, parts, expected in cases:
            with self.subTest(parts=parts):
                speech = context()
                *_, decision = [speech.accept({"raw": part, "e2e": part}) for part in parts]
                self.assertEqual([address.reference for address in decision.addresses], expected)
                self.assertEqual(decision.evidence, "context")

    def test_verse_of_the_same_chapter(self):
        """In the chapter that was named last and in the one on the screen. The operator chooses the verse."""
        english, russian = Address("JOH", 3, ((16, 16),), "en"), Address("JOH", 3, ((16, 16),))
        cases = [
            (EnglishContext, english, ["verse seventeen", "and the eighteenth verse"], ["John 3:17", "John 3:18"]),
            (EnglishContext, english, ["romans chapter eight", "verse twenty eight", "now verse twenty nine"],
             ["Romans 8:28", "Romans 8:29", "John 3:29"]),
            (EnglishContext, english, ["seventeen verses"], []),
            (SpeechContext, russian, ["Стих семнадцатый.", "Восемнадцатый стих.", "Прочитаем девятнадцатый стих"],
             ["Иоанна 3:17", "Иоанна 3:18", "Иоанна 3:19"]),
            (SpeechContext, russian, ["Римлянам, восьмая глава", "двадцать восьмой стих", "двадцать девятый стих"],
             ["Римлянам 8:28", "Римлянам 8:29", "Иоанна 3:29"]),
            (SpeechContext, russian, ["двадцать восьмой стих", "Римлянам, восьмая глава"], ["Иоанна 3:28", "Римлянам 8:28"]),
            (SpeechContext, russian, ["Стихи с семнадцатого по девятнадцатый"], ["Иоанна 3:17–19"]),
            (SpeechContext, russian, ["семнадцать стихов"], []),
            (SpeechContext, None, ["стих семнадцатый"], []),
        ]
        for context, active, parts, expected in cases:
            with self.subTest(parts=parts):
                speech = context()
                decisions = [speech.accept({"raw": part, "e2e": part}, active) for part in parts]
                self.assertEqual([address.reference for item in decisions for address in item.addresses], expected)
                self.assertNotIn("exact", {item.evidence for item in decisions if item.addresses})

    def test_verse_after_a_passing_quote(self):
        """The sermon goes on in the chapter that the operator has shown since."""
        cases = [
            (EnglishContext, "en", "john three sixteen says god so loved the world", "verse {}", ["twenty nine", "thirty"], "John", "Romans"),
            (SpeechContext, "ru", "Как сказано в Иоанна три шестнадцать", "{} стих", ["двадцать девятый", "тридцатый"], "Иоанна", "Римлянам"),
        ]
        for context, language, quote, phrase, numbers, quoted, shown in cases:
            with self.subTest(quote=quote):
                speech = context()
                screen = [Address("ROM", 8, ((verse, verse),), language) for verse in (28, 29)]
                speech.accept({"raw": quote, "e2e": quote}, screen[0])
                found = []
                for active, number in zip(screen, numbers):
                    text = phrase.format(number)
                    found.append([address.reference for address in speech.accept({"raw": text, "e2e": text}, active).addresses])
                self.assertEqual(found, [[f"{quoted} 3:29", f"{shown} 8:29"], [f"{shown} 8:30"]])


if __name__ == "__main__":
    unittest.main()
