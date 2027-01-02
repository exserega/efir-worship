import asyncio
import json
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import TestCase
from unittest.mock import patch
from uuid import uuid4

from pydantic import TypeAdapter, ValidationError

from backend.catalog.agape import blocks, lyrics, resolve_block, with_attachments
from backend.catalog.api import Catalog, local_songs
from backend.catalog.cache import Snapshot, read_cache, save_snapshot
from backend.domain import Command
from backend.materials import Slide
from backend.store import Store, Conflict
from backend.transitions import InvalidCommand

fixture = Path(__file__).parent / "fixtures" / "agape.json"


class CatalogTest(TestCase):
    def setUp(self):
        directory = TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.path = Path(directory.name) / "test.sqlite3"
        self.store = Store(self.path)
        self.addCleanup(lambda: self.store.close())
        self.source = Snapshot.model_validate_json(fixture.read_bytes())
        self.store.library.agape_scope = "source"
        self.commands = TypeAdapter(Command)

    def command(self, **operation):
        state = self.store.state
        return self.commands.validate_python(dict(id=uuid4(), epoch=state.epoch, revision=state.revision,
                                                   action="library", operation=operation))

    def sync(self):
        save_snapshot(self.store.db, "source", "test", self.source)
        return read_cache(self.store.db, "source")

    def append(self, items):
        return self.command(kind="catalog_add", mode="append", scope="source", entries=items,
                            plan_id=self.store.state.library.plan_id)

    def test_search_tracks_include_inactive_languages_without_changing_slides(self):
        words = dict(ru="Свет", kk="Жарық", en="Light")
        boxes = [dict(text="Жарық"), dict(text="Тайна", hidden=True),
                 dict(text="Служебное", field="name"), dict(text="Скрыто", opacity=0)]
        frames = [dict(kind="song", section="Куплет", text="Свет",
                       style=dict(composition=dict(additional=boxes)), languages=dict(phrase=dict(texts=words))),
                  dict(kind="song", section="Куплет", text="Снова свет",
                       style=dict(composition=dict(additional=boxes)))]
        raw = json.dumps(frames)
        with self.store.db as db:
            db.execute("INSERT INTO presentations VALUES (?,?,?)", ("languages", "День", raw))
        song = next(s for s in local_songs(self.path) if s["id"] == "languages")
        self.assertEqual(song["search_texts"], dict(words, box0="Снова свет", box1="Жарық"))
        self.assertNotIn("Light", song["slide_text"])
        self.assertEqual(db.execute("SELECT slides FROM presentations WHERE id='languages'").fetchone()[0], raw)

    def test_cache_upsert_absence_archive_and_scope(self):
        first = self.sync()
        self.assertEqual([i["song"] for i in first["lists"][0]["items"]], ["2", "1"])
        self.source.lists.pop()
        self.source.lists[0].archived = True
        self.source.songs[0].title = "Другое имя"
        self.source.songs.pop()
        self.sync()
        result = self.sync()
        self.assertEqual(len(result["lists"]), 2)
        self.assertTrue(all(s["archived"] for s in result["lists"]))
        self.assertEqual({s["title"] for s in result["songs"]}, {"Другое имя", "Morning"})
        self.assertFalse(read_cache(self.store.db, "other")["songs"])
        with self.assertRaises(ValueError):
            save_snapshot(self.store.db, "source", "other", self.source)
        self.assertEqual(read_cache(self.store.db, "source"), result)
        with self.assertRaises(ValidationError):
            Snapshot.model_validate_json(fixture.read_text(encoding="utf8").replace("shared", "personal"))
        self.assertEqual(self.store.state.revision, 0)
        self.assertEqual(len(local_songs(self.path)), 1)

    def test_source_order_checked_and_saved_independently(self):
        self.sync()
        entries = [dict(external=s.id, version=s.version, frames=[dict(section="Куплет", text="Слова")])
                   for s in self.source.songs]
        def create(rows):
            return self.store.apply(self.command(kind="catalog_add", mode="append", scope="source",
                entries=rows, plan_id=self.store.state.library.plan_id, setlist_id="a", new_plan="Служение"))[0].library

        with self.assertRaises(InvalidCommand):
            create(entries)
        self.assertEqual(len(self.store.state.library.plans), 1)
        plan = create(entries[::-1])
        self.source.lists[0].items.pop()
        self.sync()
        self.store.close()
        self.store = Store(self.path)
        self.assertEqual([row["song"] for row in self.store.state.library.source["items"]], ["2", "1"])
        self.assertEqual(self.store.state.library.items, plan.items)

    def test_upgrade_and_offline_restart(self):
        self.store.db.executescript("DROP TABLE song_links; DROP TABLE agape_sync; DROP TABLE agape_cache;"
                                    "PRAGMA user_version=7;")
        state = self.store.state
        self.store.close()
        self.store = Store(self.path)
        self.assertEqual(self.store.state.library, state.library)
        self.assertEqual(self.store.state.plan, state.plan)
        with patch.dict("os.environ", {"EFIR_AGAPE_PROJECT":"example", "EFIR_AGAPE_BRANCH":"test",
                                       "EFIR_AGAPE_FILE":str(fixture)}):
            catalog = Catalog(self.store, self.path)
            asyncio.run(catalog.sync())
            before = asyncio.run(catalog.view())
            self.assertFalse(before["failed"])
            catalog.file = str(self.path.parent / "absent")
            asyncio.run(catalog.sync())
            self.assertTrue(catalog.error)
            self.assertEqual(asyncio.run(catalog.view())["synced"], before["synced"])
        self.store.close()
        self.store = Store(self.path)
        with patch.dict("os.environ", {}, clear=True):
            offline = asyncio.run(Catalog(self.store, self.path).view())
            self.assertEqual(offline["lists"], before["lists"])
            self.assertEqual(len(offline["songs"]), 2)

    def test_old_catalog_slide_gets_editable_block_without_losing_authored_layout(self):
        source = dict(id="old", kind="song", title="Заголовок", section="Куплет", text="Один\nДва")
        self.assertIsNone(Slide(**source).style)
        slide = Slide(**source, song_id="group")
        self.assertEqual(slide.text, source["text"])
        self.assertEqual(slide.style.composition.additional, [])
        self.assertEqual(slide.style.composition.primary.sizing, "wrap")
        slide.style.composition.primary.x = 41
        self.assertEqual(Slide.model_validate_json(slide.model_dump_json()), slide)
        wide = Slide(**source, song_id="group", style={"layout":"lyrics_1920x720"})
        self.assertIsNone(wide.style.composition)

    def test_append_preserves_live_and_retry_and_links(self):
        self.sync()
        state = self.store.state
        state.program.base = state.plan[0]
        state.program.base_next = state.plan[1]
        state.advance_ms = 123456789
        before = state.model_copy(deep=True)
        song = self.source.songs[0]
        external = dict(external=song.id, version=song.version, frames=[dict(section="Куплет", text="Слова")])
        cmd = self.append([external, dict(presentation=state.library.presentation_id), external])
        updated, _ = self.store.apply(cmd)
        self.assertEqual(updated.program, before.program)
        self.assertEqual(updated.advance_ms, before.advance_ms)
        self.assertEqual(updated.library.item_id, before.library.item_id)
        self.assertEqual(updated.plan, before.plan)
        self.assertEqual(len(updated.library.presentations), 2)
        one, middle, last = updated.library.items[-3:]
        self.assertEqual(one.presentation_id, last.presentation_id)
        self.assertNotEqual(one.id, last.id)
        self.assertEqual(middle.presentation_id, state.library.presentation_id)
        self.assertFalse(self.store.apply(cmd)[1])
        with self.assertRaises(Conflict):
            self.store.apply(cmd.model_copy(update={"id":uuid4()}))
        self.assertEqual(len(self.store.state.library.items), 4)
        song.text = "Поменялся текст"
        result = self.sync()
        self.assertTrue(next(row for row in result["songs"] if row["id"] == song.id)["changed"])
        with self.assertRaises(InvalidCommand):
            self.store.apply(self.append([external]))
        self.assertIn("Слова", self.store.library.presentation(one.presentation_id)["slides"])

    def test_disabled_credits_survive_import(self):
        entry = dict(title="Новая", frames=[dict(text="Строка", section="Куплет"),
                                            dict(text="Автор", section="Credits", disabled=True)])
        updated, _ = self.store.apply(self.append([entry]))
        pid = updated.library.items[-1].presentation_id
        slides = json.loads(self.store.library.presentation(pid)["slides"])
        self.assertFalse(slides[0].get("disabled"))
        self.assertTrue(slides[1]["disabled"])
        self.assertEqual(slides[1]["text"], "Автор")

    def test_partial_write_rolls_back_and_fork_replaces_only_selected_item(self):
        create = dict(title="Новая", frames=[dict(text="Строка", section="Куплет")])
        with self.assertRaises(InvalidCommand):
            self.store.apply(self.append([create, dict(presentation="missing")]))
        self.assertEqual(len(local_songs(self.path)), 1)
        current = self.store.state.library
        self.store.apply(self.append([dict(presentation=current.presentation_id)]))
        updated, _ = self.store.apply(self.command(kind="fork_song", item_id=current.item_id,
                                                   presentation_id=current.presentation_id, title="Версия"))
        self.assertEqual(updated.library.items[1].presentation_id, current.presentation_id)
        self.assertNotEqual(updated.library.items[0].presentation_id, current.presentation_id)
        self.assertEqual(updated.library.item_id, current.item_id)
        self.assertNotEqual(updated.plan[0].id, "welcome")

    def test_trash_restores_link_without_replacing_new_import(self):
        from backend.library_trash import contents
        self.sync()
        song = self.source.songs[0]
        external = dict(external=song.id, version=song.version, frames=[dict(section="Куплет", text="Слова")])
        view = self.store.apply(self.append([external]))[0].library
        item = view.items[-1]
        self.store.apply(self.command(kind="remove_plan_item", item_id=item.id, plan_id=view.plan_id))
        for reimport in (False, True):
            self.store.apply(self.command(kind="delete_presentation", id=item.presentation_id))
            trashed, = contents(self.store.db)
            self.assertFalse(self.store.db.execute("SELECT * FROM song_links").fetchall())
            expected = item.presentation_id
            if reimport:
                other = self.store.apply(self.append([external]))[0].library
                expected = other.items[-1].presentation_id
                self.assertNotEqual(expected, item.presentation_id)
            self.store.apply(self.command(kind="restore_presentation", entry=trashed.entry))
            self.assertEqual(self.store.db.execute("SELECT presentation_id FROM song_links").fetchone()[0], expected)
            self.assertIn("Слова", self.store.library.presentation(item.presentation_id)["slides"])

    def test_chords_and_attached_refrain(self):
        raw = ["Интро:", "Am Em", "Куплет:", {"chords":"D", "lyrics":"[G]Первая фраза"},
               "Припев:", "Снова вместе"]
        text, chords = lyrics(raw)
        self.assertNotIn("Am", text)
        self.assertIn("G", chords)
        sections = {"2":blocks(raw)}
        block = dict(sourceSongUuid="2", blockIndex=1, blockType="Припев")
        variants = {}
        key = with_attachments(self.source.songs[0], [block], sections, variants)
        self.assertTrue(variants[key].text.endswith("Снова вместе"))
        self.assertNotIn("Снова вместе", self.source.songs[0].text)
        self.assertIsNone(resolve_block(blocks(raw+["Припев:", "Иначе"]), block))
