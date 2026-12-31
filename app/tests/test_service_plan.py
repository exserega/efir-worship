"""Переход с базы 11, порядок смешанного плана и показ из соседней позиции."""
import asyncio
from pathlib import Path
from tempfile import TemporaryDirectory
from types import SimpleNamespace
from unittest import TestCase
from uuid import uuid4

from pydantic import TypeAdapter

from backend.domain import Command
from backend.catalog.contents import read_contents, slide_text
from backend.main import presentation_slides
from backend.store import SCHEMA_VERSION, Conflict, Store
from backend.transitions import InvalidCommand


class ServicePlanTest(TestCase):
    def setUp(self):
        folder = TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.path = Path(folder.name) / "plans.sqlite3"
        self.store = Store(self.path)
        self.addCleanup(lambda: self.store.close())
        self.plan = self.store.state.library.plan_id
        self.first = self.store.state.library.items[0]
        self.adapter = TypeAdapter(Command)

    def apply(self, action, **fields):
        current = self.store.state
        command = self.adapter.validate_python(
            dict(action=action, id=uuid4(), epoch=current.epoch, revision=current.revision, **fields)
        )
        result, applied = self.store.apply(command)
        self.assertTrue(applied)
        self.assertFalse(self.store.apply(command)[1])
        return result

    def edit(self, kind, **values):
        previous = self.store.state
        result = self.apply("library", operation=dict(kind=kind, **values))
        self.assertEqual(previous.program, result.program)
        self.assertEqual(previous.outputs, result.outputs)
        return result.library

    def insert(self, name, **where):
        return self.edit("add_extra", plan_id=self.plan, extra=dict(kind="note", title=name), **where)

    def repeat(self, **where):
        return self.edit("catalog_add", plan_id=self.plan, mode="append",
                         entries=[dict(presentation=self.first.presentation_id)], **where)

    def test_mixed_edit_atomic_and_rejects_stale_or_foreign_rows(self):
        self.apply("publish", targets="program", slide_id=self.store.state.plan[0].id)
        note = self.insert("Встреча").items[-1]
        original = [self.first.id, note.id]
        copy = dict(presentation_id=self.first.presentation_id)
        extra = dict(kind="note", title="Встреча")
        def edit(expected, rows):
            return self.edit("edit_items", plan_id=self.plan, expected=expected, rows=rows)
        for invalid in [[self.first.id, self.first.id], ["foreign"], [copy, dict(presentation_id="gone")]]:
            with self.assertRaises(InvalidCommand):
                edit(original, invalid)
            self.assertEqual([row["id"] for row in self.store.library.items(self.plan)], original)
        result = edit(original, [self.first.id, copy, extra, note.id])
        ids = [row.id for row in result.items]
        self.assertEqual(len(set(ids)), 4)
        self.assertEqual(ids[::3], original)
        self.assertEqual(result.items[2].extra.title, "Встреча")
        with self.assertRaises(InvalidCommand):
            edit(original, [])
        self.assertEqual(edit(ids, [note.id]).item_id, note.id)
        self.assertIsNone(edit([note.id], []).item_id)

    def test_search_contents_read_only(self):
        self.repeat()
        self.insert("Напомнить о встрече", before=self.first.id)
        before = self.store.state.model_dump_json()
        first = self.store.state.title
        self.assertEqual(read_contents(self.path, "plans")[self.plan], ["Напомнить о встрече", first, first])
        slides = read_contents(self.path, "presentations")[self.first.presentation_id]
        self.assertIn(self.store.state.plan[0].text, slides[0])
        self.assertEqual(self.store.state.model_dump_json(), before)
        self.assertEqual(slide_text({"text": "Слово", "style": {"composition": {
            "additional": [{"text": "Вторая строка"}]}}}), "Слово\nВторая строка")
        created = self.edit("create_presentation", title="Скрытая", add_to_plan=False)
        self.edit("delete_presentation", id=created.presentation_id)
        self.assertNotIn(created.presentation_id, read_contents(self.path, "presentations"))

    def test_version_11_keeps_positions_and_migrates_once(self):
        previous = self.repeat()
        db = self.store.db
        db.executescript("""
            DROP TABLE plan_sources;
            DROP TABLE plan_locations;
            DROP TABLE plan_folders;
            DROP TABLE service_extras;
            ALTER TABLE service_items RENAME TO old_items;
            CREATE TABLE service_items (
                id TEXT PRIMARY KEY, plan_id TEXT NOT NULL REFERENCES service_plans(id),
                presentation_id TEXT NOT NULL REFERENCES presentations(id), position INTEGER NOT NULL
            );
            INSERT INTO service_items SELECT * FROM old_items;
            DROP TABLE old_items;
            PRAGMA user_version=11;
        """)
        self.store.close()
        self.store = Store(self.path)
        self.assertEqual(self.store.state.library, previous)
        mixed = self.insert("Заметка", before=previous.items[1].id)
        self.assertEqual(mixed.items[1].extra.title, "Заметка")
        self.edit("open_presentation", item_id=mixed.items[1].id, presentation_id="")
        self.store.close()
        self.store = Store(self.path)
        self.assertEqual(self.store.state.library.items, mixed.items)
        self.assertIsNone(self.store.state.library.presentation_id)
        self.assertEqual(self.store.state.library.item_id, mixed.items[1].id)
        self.assertEqual(self.store.db.execute("PRAGMA foreign_key_check").fetchall(), [])
        self.assertEqual(self.store.db.execute("PRAGMA user_version").fetchone()[0], SCHEMA_VERSION)

    def test_repeat_and_atomic_take(self):
        self.apply("arm", value=True)
        view = self.repeat()
        second = view.items[1]
        self.insert("Оператору", before=second.id)
        state = self.apply("publish", slide_id="closing", targets="program")
        self.assertEqual(state.program.base_next.id, "welcome")
        self.assertEqual(state.program.base_item_id, self.first.id)
        request = SimpleNamespace(app=SimpleNamespace(state=SimpleNamespace(store=self.store)))
        reply = asyncio.run(presentation_slides(second.presentation_id, request))
        self.assertEqual(reply.slides, state.plan)
        self.assertIs(self.store.state, state)
        for item, slide in [("missing", "closing"), (second.id, "missing"), (state.library.items[1].id, "welcome")]:
            with self.assertRaises(InvalidCommand):
                self.apply("publish", slide_id=slide, item_id=item, targets="program")
            self.assertIs(self.store.state, state)
        take = self.apply("publish", slide_id="closing", item_id=second.id, targets="program")
        self.assertEqual(take.revision, state.revision + 1)
        self.assertEqual(take.library.item_id, second.id)
        self.assertEqual(take.outputs["stage"].base_item_id, second.id)
        self.assertIsNone(take.program.base_next)
        held = self.apply("freeze", targets=["stage"], value=True)
        self.assertEqual(held.outputs["stage"].held_item_id, second.id)
        self.insert("После песни", replace=second.id)
        clear = self.apply("clear_slide", targets="program")
        self.assertIsNone(clear.program.base_item_id)
        self.assertEqual(clear.outputs["stage"].held_item_id, second.id)
        with self.assertRaises(Conflict):
            self.store.apply(self.adapter.validate_python(dict(
                action="publish", id=uuid4(), epoch=state.epoch, revision=state.revision,
                slide_id="closing", item_id=self.first.id, targets="program")))

    def test_multi_place_replace_and_rollback(self):
        note = self.insert("Начало").items[-1]
        repeat = self.repeat(before=note.id).items[1]
        chosen = self.edit("place_items", plan_id=self.plan,
                           item_ids=[note.id, repeat.id], before=self.first.id)
        self.assertEqual(chosen.items, [note, repeat, self.first])
        self.assertEqual(chosen.item_id, self.first.id)
        for position in [dict(before="wrong"), dict(replace="wrong"),
                         dict(before=note.id, replace=repeat.id)]:
            with self.assertRaises(InvalidCommand):
                self.repeat(**position)
        with self.assertRaises(InvalidCommand):
            self.edit("catalog_add", mode="append", plan_id=self.plan, replace="missing",
                      entries=[dict(title="Песня", frames=[dict(text="Слова", section="Куплет")])])
        self.assertEqual(self.store.library.content_version, chosen.catalog_version)
        self.assertEqual(self.store.db.execute("SELECT count(*) FROM presentations").fetchone()[0], 1)
        self.assertEqual(len(self.store.library.items(self.plan)), 3)
        view = self.repeat(replace=note.id)
        self.assertNotIn(note, view.items)
        self.assertEqual(view.items[1:], [repeat, self.first])
        self.assertEqual(self.store.db.execute("SELECT count(*) FROM service_extras").fetchone()[0], 0)

    def test_media_reference_and_folder_copy(self):
        db = self.store.db
        key = uuid4().hex
        self.store.media.directory.mkdir(exist_ok=True)
        path = self.store.media.directory / key
        path.write_bytes(b"media")
        (self.store.media.directory / (key + ".jpg")).write_bytes(b"poster")
        with db:
            db.execute("INSERT INTO media_assets VALUES (?, 'Фон', 'video', 'video/mp4', 10)", (key,))
            db.execute("INSERT INTO media_options(asset_id,settings) VALUES (?,?)", (key, '{"duration":20}'))
        for kind in ("note", "audio", "image"):
            with self.assertRaises(InvalidCommand):
                self.edit("add_extra", plan_id=self.plan, extra=dict(kind=kind, title="Ошибка", asset_id=key))
        self.edit("add_extra", plan_id=self.plan, extra=dict(kind="section", title="Начало", color="#223344"))
        media = self.edit("add_extra", plan_id=self.plan, extra=dict(kind="background", title="Фон", asset_id=key))
        self.assertEqual(media.items[-1].extra.asset.id, key)
        self.assertTrue(media.items[-1].extra.asset.poster)
        self.assertEqual(media.items[-1].extra.duration, 20)
        first = self.edit("create_plan_folder", title="Один").plan_folders[0]
        second = self.edit("create_plan_folder", title="Два").plan_folders[1]
        self.edit("move_plan_folder", id=second.id, before=first.id)
        self.edit("move_plan", id=self.plan, folder_id=second.id)
        copy = self.edit("duplicate_plan", id=self.plan, title="Копия")
        self.assertEqual(copy.plan_folders[0].count, 2)
        target = copy.plans[-1]
        self.assertEqual(target.folder_id, second.id)
        self.edit("move_plan", id=target.id, folder_id=second.id, before=self.plan)
        ordered = self.edit("delete_plan_folder", id=second.id)
        self.assertEqual(ordered.plans[0].id, target.id)
        self.assertIsNone(ordered.plans[0].folder_id)
        view = self.edit("select_plan", plan_id=target.id)
        self.assertEqual(view.items[-1].extra, media.items[-1].extra)
        self.assertNotEqual(view.items[-1].id, media.items[-1].id)
        self.edit("delete_plan", id=target.id)
        path.rename(path.with_suffix(".offline"))
        missing = self.edit("rename_plan", plan_id=self.plan, title="Сегодня")
        self.assertIsNone(missing.items[-1].extra.asset)
        self.assertEqual(missing.items[-1].extra.asset_id, key)
        result = self.edit("remove_plan_item", plan_id=self.plan, item_id=media.items[-1].id)
        self.assertEqual(result.items[-1].extra.title, "Начало")
        self.assertEqual(db.execute("SELECT id FROM media_assets").fetchone()[0], key)
