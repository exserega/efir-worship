"""Every book of the Bible under the titles a preacher uses, in all Russian cases."""
import unittest

from scripture.books import DISPLAY
from scripture.english import ENGLISH
from scripture.english_speech import EnglishContext
from scripture.resolve import SpeechContext

ONE_CHAPTER = {"Авдий", "Филимону", "2 Иоанна", "3 Иоанна", "Иуды", "Obadiah", "Philemon", "2 John", "3 John", "Jude"}
CASES = {
    "книга": "книга книги книге книгу книгой",
    "послание": "послание послания посланию посланием послании",
}
NUMBERS = {
    "книга": ("первая первой первой первую первой", "вторая второй второй вторую второй",
              "третья третьей третьей третью третьей", "четвертая четвертой четвертой четвертую четвертой"),
    "послание": ("первое первого первому первым первом", "второе второго второму вторым втором",
                 "третье третьего третьему третьим третьем"),
}
GENITIVE = {  # Books that are named after a person or whose name changes.
    "Бытие": "Бытия", "Исход": "Исхода", "Числа": "Чисел", "Второзаконие": "Второзакония", "Иисус Навин": "Иисуса Навина",
    "Судьи": "Судей", "Ездра": "Ездры", "Неемия": "Неемии", "Иов": "Иова", "Притчи": "Притчей Соломоновых",
    "Екклесиаст": "Екклесиаста", "Песнь песней": "Песни песней", "Плач Иеремии": "Плач пророка Иеремии",
    "Исаия": "Исаии", "Иеремия": "Иеремии", "Иезекииль": "Иезекииля", "Даниил": "Даниила", "Осия": "Осии",
    "Иоиль": "Иоиля", "Амос": "Амоса", "Авдий": "Авдия", "Иона": "Ионы", "Михей": "Михея", "Наум": "Наума",
    "Аввакум": "Аввакума", "Софония": "Софонии", "Аггей": "Аггея", "Захария": "Захарии", "Малахия": "Малахии",
    "Откровение": "Откровения",
}
PROPHETS = list(DISPLAY.values())[list(DISPLAY).index("ISA"):list(DISPLAY).index("MAL") + 1]
GOSPELS = ("Матфея", "Марка", "Луки", "Иоанна")


def russian_titles():
    for display in DISPLAY.values():
        number, _, name = display.partition(" ")
        if number.isdigit():
            noun = "книга" if name in {"Царств", "Паралипоменон"} else "послание"
            link = "к " if name.endswith(("ам", "ею")) else ""
            for order, word in zip(NUMBERS[noun][int(number) - 1].split(), CASES[noun].split(), strict=True):
                yield display, f"{order} {word} {link}{name}"
                yield display, f"{order} {link}{name}"
        elif display in GOSPELS:
            yield from ((display, f"{word} от {display}") for word in ("Евангелие", "Евангелия", "Евангелии"))
        elif display != "Псалом":
            letter = display.endswith(("ам", "ям", "ту", "ну")) or display in {"Иакова", "Иуды"}
            link = "к " if letter and display not in {"Иакова", "Иуды"} else ""
            person = "пророка " if display in PROPHETS and display != "Плач Иеремии" else ""
            for word in CASES["послание" if letter else "книга"].split():
                yield display, f"{word} {person}{link}{GENITIVE.get(display, display)}"


def english_titles():
    words = {"1": "first", "2": "second", "3": "third"}
    for display in ENGLISH:
        number, _, name = display.partition(" ")
        if not number.isdigit():
            if display != "Psalms":
                yield from ((display, title) for title in (display, f"the book of {display}"))
            continue
        order = words[number]
        yield display, f"{order} {name}"
        yield display, f"the book of {order} {name}"
        yield display, f"the {order} {'book' if name in {'Samuel', 'Kings', 'Chronicles'} else 'letter'} of {name}"


class BookTitlesTest(unittest.TestCase):
    def check(self, titles, context, address, in_one_chapter):
        for book, title in titles:
            words, place = in_one_chapter if book in ONE_CHAPTER else address
            with self.subTest(title=title):
                text = f"{title} {words}".lower()
                decision = context().accept({"raw": text, "e2e": text})
                self.assertEqual([found.reference for found in decision.addresses], [f"{book} {place}"])
                self.assertEqual(decision.evidence, "exact")

    def test_russian(self):
        self.check(russian_titles(), SpeechContext, ("третья глава второй стих", "3:2"), ("второй стих", "1:2"))

    def test_english(self):
        self.check(english_titles(), EnglishContext, ("chapter three verse two", "3:2"), ("verse two", "1:2"))


if __name__ == "__main__":
    unittest.main()
