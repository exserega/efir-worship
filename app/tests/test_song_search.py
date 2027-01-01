"""Поиск проверяется на сохранённых слайдах и реальных транзакциях временной базы."""

from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import TestCase
from uuid import uuid4

from pydantic import TypeAdapter, ValidationError

from backend.domain import Command, Slide
from backend.song_index import SongIndex, words
from backend.song_search import SongQuery, SongSearch
from backend.store import Store


def lyric(key, text, **more):
    return Slide(id=key, title="Песня", kind="song", section="Куплет", text=text, **more)


class LyricsTest(TestCase):
    def test_keyboard_cyrillic_matches_imported_latin_lookalikes(self):
        imported = "Tы, cвeт в мoих глaзax"
        index = SongIndex([lyric("mixed", imported)])
        hit = list(index.match(words("ты свет в моих глазах")))[0]
        self.assertEqual(hit[0], 0)
        self.assertEqual(hit[2].text, imported)
        self.assertEqual(words("The sky over me"), ["the", "sky", "over", "me"])
        self.assertEqual(words("he и she"), ["he", "и", "she"])
        self.assertEqual(words("B мирe Tex"), ["в", "мире", "тех"])

    def test_english_contractions_and_split_words_are_search_only(self):
        for sample in ["I'm ready", "I’m ready", "Iʼm ready", "im ready", "I am ready"]:
            self.assertEqual(words(sample), ["i", "am", "ready"])
        self.assertEqual(words("Can't cannot don't dont"), words("can not can not do not do not"))
        self.assertEqual(words("to morrow to gether"), ["tomorrow", "together"])
        self.assertEqual(words("a way now here well were ill shell"), "a way now here well were ill shell".split())
        self.assertNotEqual(words("we'll"), words("well"))
        self.assertNotEqual(words("we're"), words("were"))
        self.assertNotEqual(words("John's"), words("John is"))

    def test_languages_and_parallel_tracks(self):
        box = dict(x=0, y=0, width=600, height=80, font="Arial", size=40, color="#ffffff")
        composition = dict(width=1920, height=1080, primary=box, additional=[
            dict(box, text="Жүрегім ән айтады"),
            dict(box, text="Скрытая подпись", hidden=True),
            dict(box, text="Техническая строка", opacity=0),
        ])
        index = SongIndex([lyric("a", "Под звёздами", style=dict(composition=composition))])
        self.assertEqual(words("ПОД — звёздами, 2"), ["под", "звездами"])
        self.assertEqual(list(index.match(words("ЖҮРЕГІМ ән")))[0][2].track, 1)
        for fragment in ("скрытая", "техническая", "звездами жүрегім"):
            self.assertFalse(index.match(words(fragment)))

    def test_different_songs_and_disabled_slides_do_not_join(self):
        for slides in ([lyric("a", "листья", song_id="a"), lyric("b", "летят", song_id="b")],
                       [lyric("a", "листья"), lyric("c", "ветер", disabled=True), lyric("b", "летят")]):
            index = SongIndex(slides)
            self.assertFalse(index.match(words("листья летят")))
            self.assertFalse(index.match(words("ветер")))


class SongSearchTest(TestCase):
    def setUp(self):
        root = TemporaryDirectory()
        self.addCleanup(root.cleanup)
        db = Path(root.name) / "songs.db"
        self.store = Store(db)
        self.addCleanup(self.store.close)
        self.search = SongSearch(db)
        self.schema = TypeAdapter(Command)

    def send(self, action, **params):
        state = self.store.state
        cmd = self.schema.validate_python(dict(id=uuid4(), epoch=state.epoch, revision=state.revision,
                                               action=action, **params))
        return self.store.apply(cmd)[0]

    def find(self, text, anchor=None):
        return self.search.search(SongQuery(text=text, anchor=anchor), self.store.state.library,
                                  self.store.library.content_version)

    def deck(self, slides):
        state = self.store.state
        return self.send("save_deck", presentation_id=state.library.presentation_id,
                         before=state.plan, slides=slides)

    def test_english_library_and_live_search_preserve_text_and_order(self):
        original = "We’re waiting at the green door"
        self.deck([lyric("a", original), lyric("b", "I will see you tomorrow")])
        before = self.store.state.model_dump()
        for live in [False, True]:
            for text, expected in [("we are waiting at the greeeen doooor", "a"),
                                   ("I'll see you to morrow", "b"),
                                   ("I will see you tomorrow", "b")]:
                data = self.search.search(SongQuery(text=text, live=live), self.store.state.library,
                                          self.store.library.content_version)
                hit = data.hits[0]
                self.assertEqual(data.tied, 1)
                self.assertEqual(hit.slide_id, expected)
                self.assertEqual(hit.exact_words, hit.word_count)
                if expected == "a":
                    self.assertEqual(hit.excerpt, original)
                    self.assertEqual(hit.next_slide.slide_id, "b")
        self.assertEqual(self.store.state.model_dump(), before)

    def test_english_live_syllables_and_ambiguous_vowel(self):
        def live(text):
            return self.search.search(SongQuery(text=text, live=True), self.store.state.library,
                                      self.store.library.content_version)
        self.deck([lyric("echo", "Glo glo glowing lights over the hill"),
                   lyric("short", "see the son"), lyric("long", "see the soon")])
        hit = live("glow glow glowing lights over the hill").hits[0]
        self.assertEqual((hit.slide_id, hit.exact_words), ("echo", 5))
        self.assertEqual(live("see the son").hits[0].slide_id, "short")
        self.assertEqual(live("see the soon").hits[0].slide_id, "long")
        self.assertTrue(all(hit.exact_words < 3 for hit in live("see the sooooOn").hits))
        self.deck([lyric("long", "see the soon")])
        self.assertEqual(live("see the soooon").hits[0].exact_words, 3)

    def test_errors_and_order(self):
        for query in ["ведешь нас сквозь тишину", "ведёшь сквозь тишину", "ведёшь нас через тишину",
                      "ведёшь нас нас сквозь тишину", "ведешь нас сквозь тишина"]:
            with self.subTest(query=query):
                self.assertEqual(self.find(query).hits[0].slide_id, "verse-1")
        for query in ["тишину сквозь нас ведешь", "123", "молитва", "рады видеть вас", "неизвестная строка"]:
            self.assertEqual(self.find(query).total, 0)
        with self.assertRaises(ValidationError):
            self.find("а" * 401)
        self.assertEqual(self.find("ведёшь сквозь тишину").hits[0].exact_words, 3)
        self.assertEqual(self.find("ведёшь нас через тишину").hits[0].exact_words, 3)

    def test_live_requires_context_and_recovers_after_an_unrelated_phrase(self):
        def live(text):
            return self.search.search(SongQuery(text=text, live=True), self.store.state.library,
                                      self.store.library.content_version)
        self.assertFalse(live("ты ведешь").hits)
        result = live("перешли к другой песне ты ведёшь нас сквозь тишину")
        self.assertEqual(result.hits[0].slide_id, "verse-1")
        self.assertIn("сердцах", result.hits[0].following)
        self.assertIsNone(live("твой свет горит в наших сердцах").hits[0].following)
        self.deck([lyric("a", "небо над морем"), lyric("b", "закрытая строка", disabled=True)])
        self.assertIsNone(live("небо над морем").hits[0].following)

    def test_live_switch_with_no_gap_after_previous_song(self):
        original = self.store.state.library.presentation_id
        old = "утром над рекой видны высокие горы и облака"
        self.deck([lyric("old", old)])
        other = self.send("library", operation=dict(kind="create_presentation", title="Новая"))
        new = "зажигаются звезды ночного города"
        self.deck([lyric("new", new)])
        self.send("library", operation=dict(kind="open_presentation", presentation_id=original))
        result = self.search.search(SongQuery(text=old + " " + new, live=True),
                                    self.store.state.library, self.store.library.content_version)
        self.assertEqual(result.hits[0].presentation_id, other.library.presentation_id)
        self.assertEqual(result.hits[0].exact_words, 4)

    def test_repeated_places_keep_separate_next_ids(self):
        self.deck([lyric("a", "плывут облака над рекой"), lyric("b", "вечером зажгутся огни"),
                   lyric("c", "плывут облака над рекой"), lyric("d", "вечером зажгутся огни")])
        result = self.search.search(SongQuery(text="снова плывут облака над рекой", live=True),
                                    self.store.state.library, self.store.library.content_version)
        self.assertEqual(result.tied, 2)
        self.assertEqual([(h.slide_id, h.next_slide.slide_id, h.next_slide.number) for h in result.hits],
                         [("a", "b", 2), ("c", "d", 4)])
        self.assertEqual(result.hits[0].next_slide.excerpt, result.hits[0].following)
        self.assertEqual(result.hits[0].next_slide.section, "Куплет")
        self.assertEqual(result.hits[0].exact_words, 4)
        self.assertEqual(result.hits[0].word_count, 5)

    def test_next_slide_stays_inside_song_and_track(self):
        self.deck([lyric("one", "плывут облака над рекой", song_id="one"),
                   lyric("two", "песня утреннего ветра", song_id="two")])
        self.assertIsNone(self.find("плывут облака").hits[0].next_slide)
        self.deck([lyric("one", "облака над рекой"), lyric("off", "пауза", disabled=True),
                   lyric("last", "песня утреннего ветра")])
        self.assertIsNone(self.find("облака над рекой").hits[0].next_slide)

    def test_context_and_repeated_chorus(self):
        self.deck([lyric("one", "ветер за рекой"), lyric("c1", "одна и та же строка"),
                   lyric("two", "летят облака"), lyric("c2", "одна и та же строка")])
        result = self.find("одна и та же строка", "c2")
        self.assertEqual(result.tied, 2)
        self.assertEqual([h.slide_id for h in result.hits], ["c2", "c1"])
        result = self.find("летят облака одна и та", "c1")
        self.assertEqual(result.tied, 1)
        self.assertEqual(result.hits[0].slide_id, "c2")
        self.assertEqual(result.hits[0].number, 4)

    def test_saved_changes_reindex_and_only_manual_open_changes_state(self):
        first = self.store.state.library.presentation_id
        self.send("publish", slide_id="verse-1", targets="program")
        program = self.store.state.program.model_dump()
        self.assertFalse(self.find("волны на рассвете").hits)
        existing = self.search.catalog[first][1]
        created = self.send("library", operation=dict(kind="create_presentation", title="Новое"))
        second = created.library.presentation_id
        added = self.send("add", section="Припев", material=dict(kind="song", title="Море", text="Волны на рассвете"))
        target = added.plan[-1].id
        self.send("library", operation=dict(kind="open_presentation", presentation_id=first))
        before = self.store.state.model_dump()
        hit = self.find("волны на рассвете").hits[0]
        self.assertIs(existing, self.search.catalog[first][1])
        self.assertEqual((hit.presentation_id, hit.slide_id), (second, target))
        self.assertEqual(self.store.state.model_dump(), before)
        self.send("library", operation=dict(kind="open_presentation", presentation_id=second))
        self.assertEqual(self.store.state.program.model_dump(), program)
        self.send("edit", slide_id=target, section="Припев",
                  material=dict(kind="song", title="Море", text="Яркие паруса"))
        self.assertFalse(self.find("волны на рассвете").hits)
        self.assertEqual(self.find("яркие паруса").hits[0].slide_id, target)
        self.send("remove", slide_id=target)
        self.assertFalse(self.find("яркие паруса").hits)

    def test_live_repeated_syllables_preserve_exact_count_and_repeat_choices(self):
        self.deck([lyric("a", "Аллилуйя Вся хвала тебе мой царь"),
                   lyric("b", "Але Але Алелуя Вся хвала тебе мой царь"),
                   lyric("c", "Але Але Алелуя Вся хвала тебе мой царь")])

        def live(text):
            return self.search.search(SongQuery(text=text, live=True), self.store.state.library,
                                      self.store.library.content_version)

        text = "алле алле аллилуйя вся хвала тебе мой царь"
        result = live(text)
        self.assertEqual(result.tied, 2)
        self.assertEqual([hit.slide_id for hit in result.hits[:2]], ["b", "c"])
        self.assertEqual(result.hits[0].exact_words, 5)
        self.assertEqual(live("аллилуйя вся хвала тебе мой царь").hits[0].slide_id, "a")
        self.assertFalse(self.find("алле алле аллилуйя").hits)
        self.deck([lyric("d", "Ла ла лалала Солнце над рекой")])
        self.assertEqual(live("ла ла лаллала солнце над рекой").hits[0].exact_words, 5)
        self.assertFalse(live(text).hits)
        self.deck([lyric("e", "Ла ла лалала"), lyric("f", "Ла ла лаллала")])
        self.assertEqual(live("ла ла лаллала").hits[0].slide_id, "f")

    def test_warmup_failure_retries_without_regressing_content_version(self):
        from unittest.mock import patch

        version = self.store.library.content_version
        with patch("backend.song_search.sqlite3.connect", side_effect=OSError("локальная ошибка")):
            with self.assertLogs("backend.song_search", level="WARNING"):
                self.search.warmup(version)
        self.assertEqual(self.search.version, -1)
        self.assertTrue(self.find("ведешь нас сквозь тишину").hits)
        self.deck([lyric("b", "Плывут облака")])
        self.search.warmup(self.store.library.content_version)
        current = self.search.catalog
        self.search.warmup(version)
        self.assertIs(self.search.catalog, current)
        self.assertTrue(self.find("плывут облака").hits)
