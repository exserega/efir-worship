from contextlib import closing
from json import loads
from pathlib import Path
import sqlite3
from tempfile import TemporaryDirectory
from unittest import TestCase
from uuid import uuid4

from pydantic import TypeAdapter

from backend.database_lease import DatabaseInUse
from backend.domain import Command, Translation, output_frame
from backend.store import SCHEMA_VERSION, Conflict, Store
from backend.transitions import InvalidCommand


command_schema = TypeAdapter(Command)


class StoreTest(TestCase):
    def setUp(self):
        folder = TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.path = Path(folder.name) / "test.sqlite3"
        self.store = Store(self.path)
        self.addCleanup(self.store.close)

    def command(self, action, **fields):
        return command_schema.validate_python({
            "id": uuid4(), "epoch": self.store.state.epoch,
            "revision": self.store.state.revision, "action": action, **fields,
        })

    def apply(self, action, **fields):
        return self.store.apply(self.command(action, **fields))[0]

    def library(self, kind, **fields):
        return self.apply("library", operation={"kind": kind, **fields})

    def test_folder_migration_and_moves_preserve_plan_and_live_output(self):
        original = self.store.state.library
        self.store.db.executescript('DROP TABLE presentation_locations; DROP TABLE presentation_folders; PRAGMA user_version = 3;')
        self.store.close()
        self.store = Store(self.path)
        self.addCleanup(self.store.close)
        self.assertEqual(self.store.state.library.items, original.items)
        self.assertEqual(self.store.state.library.folders, [])

        identifier = original.presentation_id
        self.apply('arm', value=True)
        self.apply('publish', targets=['audience'], slide_id='welcome')
        created = self.library('create_folder', title='  Песни   команды  ')
        folder = created.library.folders[0]
        self.assertEqual(folder.title, 'Песни команды')
        with self.assertRaises(InvalidCommand):
            self.library('create_folder', title='ПЕСНИ КОМАНДЫ')
        moved = self.library('move_presentation', presentation_id=identifier, folder_id=folder.id)
        self.assertEqual(moved.library.presentations[0].folder_id, folder.id)
        self.assertEqual(moved.library.items, original.items)
        self.assertEqual(output_frame(moved, 'audience').material.title, 'Добро пожаловать')
        created = self.library('create_presentation', title='Новая песня', folder_id=folder.id)
        self.assertEqual(created.library.folders[0].count, 2)
        returned = self.library('move_presentation', presentation_id=identifier, folder_id=None)
        self.assertEqual(returned.library.folders[0].count, 1)
        self.store.close()
        with closing(Store(self.path)) as reopened:
            self.assertEqual(reopened.state.library.folders[0].count, 1)

    def test_second_instance_cannot_disarm_an_open_database(self):
        expected = self.apply("arm", value=True)
        with self.assertRaises(DatabaseInUse):
            Store(self.path)
        self.assertEqual(self.store.state, expected)
        self.store.close()
        other = Store(self.path, resume_epoch=expected.epoch)
        self.addCleanup(other.close)
        self.assertTrue(other.state.armed)
        self.assertNotEqual(other.state.epoch, expected.epoch)
        self.assertEqual(other.state.revision, expected.revision)

    def test_duplicate_command_is_idempotent_and_stale_command_conflicts(self):
        first = self.command("arm", value=True)
        stale = self.command("rename", title="Устаревшее название")
        state, changed = self.store.apply(first)
        self.assertTrue(changed)
        duplicate, changed = self.store.apply(first)
        self.assertFalse(changed)
        self.assertEqual(duplicate.revision, state.revision)
        with self.assertRaises(Conflict):
            self.store.apply(stale)

    def test_black_masks_frozen_output_and_scripture_remains_independent(self):
        targets = ["audience"]
        self.apply("arm", value=True)
        self.apply("publish", targets=targets, slide_id="welcome")
        self.apply("freeze", targets=targets, value=True)
        self.apply("publish", targets=targets, slide_id="prayer")
        self.apply("scripture", verse={"reference": "Бытие 1:1", "text": "В начале сотворил Бог небо и землю."})
        state = self.apply("black", targets=targets, value=True)
        self.assertEqual(output_frame(state, "audience").mode, "black")
        self.assertIsNone(output_frame(state, "audience").material)
        self.assertIsNone(output_frame(state, "stage").material)
        self.assertEqual(output_frame(state, "scripture").material.reference, "Бытие 1:1")
        state = self.apply("black", targets=targets, value=False)
        self.assertEqual(output_frame(state, "audience").material.title, "Добро пожаловать")
        self.assertEqual(state.outputs["audience"].held_base_id, "welcome")
        state = self.apply("freeze", targets=targets, value=False)
        self.assertEqual(output_frame(state, "audience").material.title, "Молитва")
        self.assertIsNone(state.outputs["audience"].held_base_id)

    def test_visual_edit_and_duplicate_preserve_the_on_air_snapshot(self):
        self.apply("arm", value=True)
        self.apply("publish", targets=["audience"], slide_id="welcome")
        styled = {"title": "Новый заголовок", "text": "Черновик", "kind": "title",
                  "style": {"theme": "black", "align": "left", "scale": "large", "font": "georgia", "vertical": "bottom",
                            "text_size": 72, "bold": True}}
        self.apply("edit", slide_id="welcome", section="Открытие", material=styled)
        duplicate = self.command("duplicate", slide_id="welcome")
        state, _ = self.store.apply(duplicate)
        retry, changed = self.store.apply(duplicate)
        self.assertFalse(changed)
        self.assertEqual(retry.plan, state.plan)
        self.assertNotEqual(state.plan[0].id, state.plan[1].id)
        self.assertEqual(state.plan[1].style, state.plan[0].style)
        self.assertEqual(output_frame(state, "audience").material.title, "Добро пожаловать")
        state = self.apply("publish", targets=["audience"], slide_id=state.plan[1].id)
        self.assertEqual(output_frame(state, "audience").material.style.theme, "black")
        self.assertEqual(output_frame(state, "audience").material.style.font, "georgia")
        self.assertEqual(output_frame(state, "audience").material.style.vertical, "bottom")
        self.assertEqual(output_frame(state, "audience").material.style.text_size, 72)
        self.assertTrue(output_frame(state, "audience").material.style.bold)
        self.assertIsNone(output_frame(state, "stage").material)

    def test_font_family_and_two_song_objects_survive_edit_and_reload(self):
        slide = dict(title="Тест", kind="text", text="Мир", style={"font": "Golos Text"})
        self.apply("edit", slide_id="welcome", section="Песня", material=slide)
        self.apply("arm", value=True)
        self.apply("publish", targets=["audience"], slide_id="welcome")
        primary = dict(x=48.25, y=8, width=1825, height=150, size=60, font="Montserrat", color="#ffffff")
        extra = {**primary, "y": 200, "text": "Перевод", "font": "Arial"}
        layout = dict(width=1920, height=720, primary=primary, additional=[extra])
        song = dict(title="Тест", kind="song", text="Куплет", style={"composition": layout})
        state = self.apply("edit", slide_id="welcome", section="Песня", material=song)
        self.assertEqual(output_frame(state, "audience").material.style.font, "Golos Text")
        state = self.apply("publish", targets=["audience"], slide_id="welcome")
        original = output_frame(state, "audience").material.style.composition
        layout["additional"] = [{**extra, "text": "Новый перевод", "width": 1400, "font": "Manrope"}]
        state = self.apply("edit", slide_id="welcome", section="Песня", material=song)
        self.assertEqual(output_frame(state, "audience").material.style.composition, original)
        self.store.close()
        with closing(Store(self.path)) as reopened:
            saved = reopened.state.plan[0].style.composition
            self.assertEqual(saved.primary, original.primary)
            self.assertEqual(saved.additional[0].font, "Manrope")
            self.assertEqual(saved.additional[0].width, 1400)
            self.assertEqual(saved.additional[0].text, "Новый перевод")

    def test_song_styles_are_atomic_and_never_copy_lyrics_or_live_frame(self):
        box = dict(x=40, y=100, width=1800, height=120, size=60, font="Arial", color="#ffffff")
        layout = dict(width=1920, height=720, primary=box, additional=[{**box, "text": "Перевод"}])
        song = dict(title="Тест", kind="song", text="Куплет", style={"composition": layout})
        self.apply("edit", slide_id="welcome", section="Песня", material=song)
        self.apply("edit", slide_id="prayer", section="Песня", material={**song, "text": "Припев"})
        self.apply("arm", value=True)
        self.apply("publish", targets=["audience"], slide_id="prayer")
        original = self.store.state.model_copy(deep=True)
        effect = dict(enabled=True, color="#343536", amount=55)
        effects = dict(shadow=effect, outline=effect, background={**effect, "enabled": False})
        styles = [{**box, "x": 60}, {**box, "font": "Manrope", "text": "Чужой текст", "effects": effects}]
        fields = dict(slide_id="welcome", section="Песня", material={**song, "text": "Новый куплет"})
        for bad in ({"missing": styles}, {"welcome": styles}, {"prayer": [box]}, {"genesis": styles}):
            with self.assertRaises(InvalidCommand):
                self.apply("edit", **fields, song_styles={"prayer": styles, **bad})
            self.assertEqual(self.store.state, original)
        command = self.command("edit", **fields, song_styles={"prayer": styles})
        updated, changed = self.store.apply(command)
        self.assertTrue(changed)
        self.assertFalse(self.store.apply(command)[1])
        self.assertEqual(updated.revision, original.revision + 1)
        self.assertEqual(updated.plan[0].text, "Новый куплет")
        self.assertEqual(updated.plan[1].text, "Припев")
        self.assertEqual(updated.plan[1].style.composition.primary.x, 60)
        second = updated.plan[1].style.composition.additional[0]
        self.assertEqual(second.effects.shadow.amount, 55)
        self.assertFalse(second.effects.background.enabled)
        self.assertNotIn("effects", updated.plan[1].style.composition.primary.model_dump())
        self.assertEqual((second.text, second.font), ("Перевод", "Manrope"))
        self.assertEqual(output_frame(updated, "audience"), output_frame(original, "audience").model_copy(
            update={"revision": updated.revision}))
        self.store.close()
        with closing(Store(self.path)) as reopened:
            self.assertEqual(reopened.state.plan, updated.plan)

    def test_legacy_payload_omits_absent_visual_style(self):
        command = self.command("add", section="Открытие",
                               material={"title": "Текст", "kind": "text", "text": "Содержимое"})
        self.assertNotIn("style", loads(command.model_dump_json())["material"])

    def test_legacy_database_migrates_once_with_its_slides_and_titles(self):
        legacy = self.path.with_name("legacy.sqlite3")
        original = self.store.state.model_copy(update={"title": "Служба из старой базы"})
        with closing(sqlite3.connect(legacy)) as database, database:
            database.execute("CREATE TABLE state (id INTEGER PRIMARY KEY, document TEXT NOT NULL)")
            database.execute("INSERT INTO state VALUES (1, ?)", (original.model_dump_json(exclude={"library"}),))
        with closing(Store(legacy)) as upgraded:
            selection = upgraded.state.library
            self.assertEqual(upgraded.state.title, original.title)
            self.assertEqual(upgraded.state.plan, original.plan)
            self.assertEqual(len(selection.presentations), 1)
            self.assertEqual(upgraded.db.execute("PRAGMA user_version").fetchone()[0], SCHEMA_VERSION)
        with closing(Store(legacy)) as reopened:
            self.assertEqual(reopened.state.library, selection)

    def test_service_changes_preserve_live_frame_and_reuse_shared_slides(self):
        initial = self.store.state.library
        self.apply("arm", value=True)
        self.apply("publish", targets=["stage"], slide_id="welcome")
        blank = self.library("create_plan", title="Репетиция")
        self.assertFalse(blank.plan)
        self.assertEqual(output_frame(blank, "stage").material.title, "Добро пожаловать")
        self.assertEqual(output_frame(blank, "stage").next_slide.title, "Молитва")

        created = self.library("create_presentation", title="Объявления", add_to_plan=True)
        selection = created.library
        material = {"title": "Объявление", "text": "Начинаем в девять", "kind": "text"}
        slide = self.apply("add", section="Начало", material=material).plan[0]
        attached = self.library("insert_presentation", plan_id=selection.plan_id, presentation_id=initial.presentation_id)
        self.library("open_presentation", presentation_id=selection.presentation_id, item_id=selection.item_id)
        live = self.apply("publish", targets=["stage"], slide_id=slide.id)
        self.assertEqual(output_frame(live, "stage").next_slide.id, "welcome")

        moved = self.library("move_plan_item", plan_id=selection.plan_id, item_id=attached.library.item_id,
                             direction=-1)
        self.assertEqual(moved.library.items[0].presentation_id, initial.presentation_id)
        removed = self.library("remove_plan_item", plan_id=selection.plan_id, item_id=selection.item_id)
        self.assertEqual(removed.plan[0].id, "welcome")
        self.assertEqual(output_frame(removed, "stage").material.title, "Объявление")
        edited = self.apply("rename", title="Общее начало")
        self.assertEqual(edited.title, "Общее начало")
        across = self.library("select_plan", plan_id=initial.plan_id)
        self.assertEqual(across.title, "Общее начало")
        self.assertEqual(len(across.library.presentations), 2)
        self.assertEqual(across.library.presentations[1].count, 1)

    def test_v8_upgrade_assigns_one_persistent_draft_scope_per_library(self):
        original = self.store.state
        self.store.db.executescript("""
            UPDATE state SET document=json_remove(document, '$.library_id');
            PRAGMA user_version=8;
        """)
        self.store.close()
        with closing(Store(self.path)) as upgraded:
            scope = upgraded.state.library_id
            self.assertTrue(scope)
            self.assertEqual(upgraded.state.library, original.library)
            self.assertEqual(upgraded.state.plan, original.plan)
            self.assertEqual(upgraded.db.execute("PRAGMA user_version").fetchone()[0], SCHEMA_VERSION)
        with closing(Store(self.path)) as reopened:
            self.assertEqual(reopened.state.library_id, scope)
        with closing(Store(self.path.with_name("other.sqlite3"))) as other:
            self.assertNotEqual(scope, other.state.library_id)

    def test_draft_copy_is_atomic_independent_and_does_not_switch_the_desk(self):
        self.apply("arm", value=True)
        self.apply("screen", surface="audience", value=True)
        before = self.apply("publish", targets="program", slide_id="welcome")
        slides = [s.model_copy(deep=True) for s in before.plan]
        slides[0].text = "Черновая версия"
        draft = dict(kind="save_draft_copy", id=before.library.presentation_id, title="Вторая версия", slides=slides)
        with self.assertRaises(InvalidCommand):
            self.apply("library", operation=dict(draft, slides=[slides[0], slides[0]]))
        self.assertEqual(self.store.state, before)
        command = self.command("library", operation=draft)
        after, applied = self.store.apply(command)
        self.assertTrue(applied)
        self.assertFalse(self.store.apply(command)[1])
        self.assertEqual(after.library.item_id, before.library.item_id)
        self.assertEqual(after.library.presentation_id, before.library.presentation_id)
        self.assertEqual(after.library.items, before.library.items)
        self.assertEqual(after.plan, before.plan)
        self.assertEqual(after.outputs, before.outputs)
        self.assertEqual(after.program, before.program)
        self.assertEqual(len(after.library.presentations), len(before.library.presentations) + 1)
        copy = self.library("open_presentation", presentation_id=after.library.presentations[-1].id)
        self.assertEqual(copy.plan[0].text, slides[0].text)
        self.assertTrue({s.id for s in copy.plan}.isdisjoint(s.id for s in slides))

    def test_save_deck_checks_original_and_preserves_program_and_repeated_items(self):
        view = self.store.state.library
        self.library("insert_presentation", plan_id=view.plan_id, presentation_id=view.presentation_id)
        self.apply("arm", value=True)
        live = self.apply("publish", targets="program", slide_id="welcome")
        before = live.plan
        slides = [before[1].model_copy(update={"text": "Новая строка"}),
                  before[0].model_copy(update={"text": "Другой текст"}),
                  before[0].model_copy(update={"id": uuid4().hex}), *before[2:]]
        data = dict(presentation_id=view.presentation_id, before=before, slides=slides)
        write = self.command("save_deck", **data)
        saved, changed = self.store.apply(write)
        self.assertTrue(changed)
        self.assertEqual(saved.plan, slides)
        self.assertEqual(saved.program, live.program)
        self.assertEqual(saved.outputs, live.outputs)
        self.assertEqual(saved.library.items, live.library.items)
        self.assertEqual(saved.program.base_next.id, "prayer")
        self.assertFalse(self.store.apply(write)[1])
        for wrong in (data, dict(data, before=slides, presentation_id="wrong")):
            with self.assertRaises(Conflict):
                self.apply("save_deck", **wrong)
        with self.assertRaises(InvalidCommand):
            self.apply("save_deck", **dict(data, before=slides, slides=[slides[1], slides[1]]))
        self.assertEqual(saved.revision, self.store.state.revision)
        self.assertEqual(saved.plan, self.store.state.plan)
        restored = self.library("open_presentation", presentation_id=view.presentation_id, item_id=view.item_id)
        self.assertEqual(restored.plan, slides)

    def test_invalid_reimport_preserves_previous_translation(self):
        verse = {"reference": "Бытие 1:1", "text": "В начале сотворил Бог небо и землю."}
        self.store.import_translation(Translation(translation="Репетиция", verses=[verse]))
        duplicate = {**verse, "reference": "Бытие 1 1"}
        with self.assertRaises(InvalidCommand):
            self.store.import_translation(Translation(translation="Репетиция", verses=[verse, duplicate]))
        self.assertEqual(self.store.search("сотворил"), [{**verse, "translation": "Репетиция"}])
