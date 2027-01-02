"""The word after a verse number: does the speaker count things or already read the verse?"""
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

from backend.domain import Translation
from backend.store import Store
from backend.voice_suggestions import VoiceSuggestions

VERSES = {
    "en": {
        "Exodus 20:10": "but the seventh day is a Sabbath to the Lord your God.",
        "Joshua 1:9": "Have I not commanded you? Be strong and courageous.",
        "Psalms 19:2": "Day after day they pour forth speech.",
        "Matthew 5:8": "Blessed are the pure in heart, for they will see God.",
        "Matthew 11:28": "Come to me, all you who are weary.",
        "Matthew 24:42": "Therefore keep watch, because you do not know the day.",
        "Acts 2:22": "Men of Israel, listen to this message.",
        "Ephesians 6:1": "Children, obey your parents in the Lord.",
        "1 Peter 5:7": "casting all your worries on him.",
    },
    "ru": {
        "Исход 20:10": "а день седьмой — суббота Господу, Богу твоему.",
        "Матфея 5:8": "Блаженны чистые сердцем, ибо они Бога узрят.",
        "Матфея 6:11": "Хлеб наш насущный дай нам на сей день.",
        "Иоанна 6:5": "Иисус, возведя очи, увидел множество народа.",
        "Иоанна 13:34": "Заповедь новую даю вам, да любите друг друга.",
        "Ефесянам 6:1": "Дети, повинуйтесь своим родителям в Господе.",
    },
}
READ = {
    "en": [
        ("ephesians six one children obey your parents in the lord", "Ephesians 6:1"),
        ("psalm nineteen two day after day they pour forth speech", "Psalms 19:2"),
        ("joshua chapter one nine have i not commanded you", "Joshua 1:9"),
        ("first peter chapter five seven casting all your worries on him", "1 Peter 5:7"),
        ("matthew chapter eleven twenty eight come to me all you who are weary", "Matthew 11:28"),
        ("acts chapter two verse twenty two men of israel listen to this", "Acts 2:22"),
    ],
    "ru": [
        ("Иоанна тринадцать тридцать четыре, заповедь новую даю вам", "Иоанна 13:34"),
        ("Матфея, шестая глава, одиннадцать, хлеб наш насущный дай нам на сей день", "Матфея 6:11"),
        ("Ефесянам шесть один, дети, повинуйтесь своим родителям", "Ефесянам 6:1"),
        ("Матфея, пятая глава, восемь, блаженны чистые сердцем", "Матфея 5:8"),
    ],
}
COUNTED = {
    "en": [
        ("in exodus chapter twenty ten commandments were given", "Exodus 20:10"),
        ("in matthew chapter five the eight beatitudes describe the kingdom", "Matthew 5:8"),
        ("in matthew five eight beatitudes describe the kingdom", "Matthew 5:8"),
        ("matthew chapter twenty four verse forty two men will be in the field", "Matthew 24:42"),
    ],
    "ru": [
        ("В двадцатой главе Исхода десять заповедей", "Исход 20:10"),
        ("Матфея, пятая глава, восемь блаженств", "Матфея 5:8"),
        ("В шестой главе Иоанна пять хлебов и две рыбы", "Иоанна 6:5"),
    ],
}


class CountedWordsTest(unittest.TestCase):
    def setUp(self):
        folder = TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.store = Store(Path(folder.name) / "test.sqlite3")
        self.addCleanup(self.store.close)
        for language, name in (("en", "Example"), ("ru", "Синодальный перевод")):
            self.store.import_translation(Translation(translation=name, verses=[
                dict(reference=reference, text=text) for reference, text in VERSES[language].items()
            ]))

    def check(self, phrases, evidence):
        for language, cases in phrases.items():
            for phrase, reference in cases:
                with self.subTest(phrase=phrase):
                    hit, = VoiceSuggestions(self.store, language).segment({"raw": phrase})
                    self.assertEqual((hit["reference"], hit["evidence"]), (reference, evidence))

    def test_reading_the_verse_leaves_no_doubt(self):
        self.check(READ, "exact")

    def test_counting_is_only_offered(self):
        self.check(COUNTED, "single")


if __name__ == "__main__":
    unittest.main()
