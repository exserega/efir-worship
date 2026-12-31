"""Корзина на временной базе, включая обновление и повтор удаления."""
from pathlib import Path
from sqlite3 import IntegrityError
from tempfile import TemporaryDirectory
from unittest import TestCase
from uuid import uuid4

from pydantic import TypeAdapter

from backend.catalog.api import local_songs
from backend.domain import Command
from backend.library_trash import contents
from backend.presentation_versions import read_history
from backend.song_search import SongSearch
from backend.store import Store
from backend.transitions import InvalidCommand


class TrashTests(TestCase):
    def setUp(self):
        tmp = TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.path = Path(tmp.name) / "test.sqlite3"
        self.store = Store(self.path)
        self.addCleanup(lambda: self.store.close())
        self.commands = TypeAdapter(Command)
        self.pid = self.store.state.library.presentation_id
        self.plan = self.store.state.library.plan_id

    def restart(self):
        self.store.close()
        self.store = Store(self.path)

    def run_operation(self, kind, **fields):
        state = self.store.state
        cmd = self.commands.validate_python(dict(id=uuid4(), epoch=state.epoch, revision=state.revision,
            action="library", operation=dict(kind=kind, **fields)))
        updated, ok = self.store.apply(cmd)
        self.assertTrue(ok)
        self.assertFalse(self.store.apply(cmd)[1])
        self.assertEqual(updated.program, state.program)
        self.assertEqual(updated.outputs, state.outputs)
        return updated.library

    def detach(self):
        for item in self.store.state.library.items:
            self.run_operation("remove_plan_item", item_id=item.id, plan_id=self.plan)
        self.assertFalse(contents(self.store.db))
        self.run_operation("open_presentation", presentation_id=self.pid)

    def history(self):
        return read_history(self.store.db, self.store.state.library_id, self.pid)

    def test_upgrade_restart_hidden_original_and_return(self):
        self.run_operation("rename_presentation", id=self.pid, title="Собрание")
        before = self.history()
        self.store.db.executescript("DROP VIEW active_presentations; DROP TABLE presentation_trash; PRAGMA user_version=10;")
        self.restart()
        self.assertEqual(self.history(), before)
        self.run_operation("insert_presentation", presentation_id=self.pid, plan_id=self.plan)
        with self.assertRaises(InvalidCommand):
            self.run_operation("delete_presentation", id=self.pid)
        self.detach()
        folder = self.run_operation("create_folder", title="Утро").folders[0]
        self.run_operation("move_presentation", presentation_id=self.pid, folder_id=folder.id)
        self.store.state.program.base, self.store.state.program.base_next = self.store.state.plan[:2]
        index = SongSearch(self.path)
        index.refresh(self.store.library.content_version)
        self.assertIn(self.pid, index.catalog)
        self.assertTrue(any(row["id"] == self.pid for row in local_songs(self.path)))
        removed = self.run_operation("delete_presentation", id=self.pid)
        self.assertIsNone(removed.presentation_id)
        self.assertFalse(self.store.state.plan)
        self.assertFalse(removed.presentations)
        self.assertEqual(removed.folders[0].count, 0)
        self.restart()
        index.refresh(self.store.library.content_version)
        self.assertNotIn(self.pid, index.catalog)
        self.assertFalse(local_songs(self.path))
        with self.assertRaises(InvalidCommand):
            self.history()
        with self.assertRaises(InvalidCommand):
            self.run_operation("insert_presentation", plan_id=self.plan, presentation_id=self.pid)
        with self.assertRaises(InvalidCommand):
            self.run_operation("rename_presentation", id=self.pid, title="Чужая правка")
        item, = contents(self.store.db)
        self.assertEqual((item.folder, item.versions), ("Утро", 2))
        view = self.run_operation("restore_presentation", entry=item.entry)
        self.assertEqual(view.presentations[0].id, self.pid)
        self.assertEqual(view.folders[0].count, 1)
        self.assertIsNone(view.presentation_id)
        self.assertEqual(view.items, [])
        self.assertEqual(self.history(), before)
        index.refresh(self.store.library.content_version)
        self.assertIn(self.pid, index.catalog)
        self.assertTrue(local_songs(self.path))

    def test_deleted_folder_stale_entry_and_same_name(self):
        self.detach()
        title = self.store.state.title
        folder = self.run_operation("create_folder", title="Дети").folders[0]
        self.run_operation("move_presentation", presentation_id=self.pid, folder_id=folder.id)
        self.run_operation("delete_presentation", id=self.pid)
        old, = contents(self.store.db)
        self.run_operation("restore_presentation", entry=old.entry)
        self.run_operation("delete_presentation", id=self.pid)
        self.run_operation("delete_folder", id=folder.id)
        other = self.run_operation("create_presentation", title=title, add_to_plan=False)
        with self.assertRaises(InvalidCommand):
            self.run_operation("restore_presentation", entry=old.entry)
        new, = contents(self.store.db)
        self.assertIsNone(new.folder)
        result = self.run_operation("restore_presentation", entry=new.entry)
        self.assertEqual(other.presentation_id, result.presentation_id)
        self.assertEqual({p.id for p in result.presentations}, {other.presentation_id, self.pid})
        self.assertTrue(all(p.folder_id is None for p in result.presentations))

    def test_failed_delete_keeps_material_and_link(self):
        self.detach()
        self.store.db.execute("INSERT INTO song_links VALUES ('s','e','v',?)", (self.pid,))
        self.store.db.executescript("""CREATE TRIGGER fail BEFORE INSERT ON commands
            BEGIN SELECT RAISE(ABORT, 'test'); END""")
        before = self.history()
        with self.assertRaises(IntegrityError):
            self.run_operation("delete_presentation", id=self.pid)
        self.assertFalse(contents(self.store.db))
        self.assertEqual(self.history(), before)
        self.assertEqual(self.store.db.execute("SELECT presentation_id FROM song_links").fetchone()[0], self.pid)
