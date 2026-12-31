"""Сохранение истории, возврат, перенос и защита опубликованных снимков."""

from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import TestCase
from uuid import uuid4

from pydantic import TypeAdapter

from backend.domain import Command
from backend.presentation_versions import read_history
from backend.store import Store
from backend.transitions import InvalidCommand


class VersionTests(TestCase):
    def setUp(self):
        tmp = TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.path = Path(tmp.name) / "versions.sqlite3"
        self.store = Store(self.path)
        self.addCleanup(lambda: self.store.close())
        self.pid = self.store.state.library.presentation_id
        self.schema = TypeAdapter(Command)

    def send(self, action, **fields):
        state = self.store.state
        cmd = self.schema.validate_python(dict(id=uuid4(), epoch=state.epoch, revision=state.revision,
                                              action=action, **fields))
        updated, applied = self.store.apply(cmd)
        self.assertTrue(applied)
        self.assertFalse(self.store.apply(cmd)[1])
        return updated

    def history(self, number=None):
        return read_history(self.store.db, self.store.state.library_id, self.pid, number)

    def rename(self, title):
        return self.send("library", operation=dict(kind="rename_presentation", id=self.pid, title=title))

    def restore(self, number, head):
        return self.send("library", operation=dict(kind="restore_version", id=self.pid, number=number,
                                                   head=head, library_id=self.store.state.library_id))

    def test_upgrade_previous_library_and_restart(self):
        original = self.store.state
        self.store.db.executescript("DROP TABLE presentation_versions; PRAGMA user_version=9;")
        self.store.close()
        self.store = Store(self.path)
        self.assertEqual(self.store.state.library_id, original.library_id)
        self.assertEqual(self.history().current, original.plan)
        self.assertIsNone(self.history().versions[0].saved_ms)
        self.rename("Новое название")
        self.store.close()
        self.store = Store(self.path)
        history = self.history()
        self.assertEqual(len(history.versions), 2)
        self.assertEqual(history.versions[1].title, original.title)
        self.assertEqual(history.versions[0].summary, "Название")
        self.assertEqual(history.previous, original.plan)
        self.assertEqual(self.restore(1, 2).title, original.title)

    def test_cap_and_noop(self):
        for i in range(35):
            self.rename(f"Песня {i}")
        before = self.history()
        self.rename("Песня 34")
        self.assertEqual(before, self.history())
        self.assertEqual([v.number for v in before.versions], list(range(36, 6, -1)))
        with self.assertRaises(InvalidCommand):
            self.restore(1, 36)
        self.assertEqual(before, self.history())

    def test_restore_across_plans_and_conflict(self):
        self.send("arm", value=True)
        self.send("screen", surface="audience", value=True)
        live = self.send("publish", targets="program", slide_id="welcome")
        deck = [s.model_copy(deep=True) for s in live.plan]
        deck[1].text = "Изменённая строка"
        deck[1].reprise = deck[2].reprise = "shared"
        deck.reverse()
        self.send("save_deck", presentation_id=self.pid, before=live.plan, slides=deck)
        note = self.history().versions[0].summary
        for label in ("Текст", "Связи повторов", "Порядок слайдов"):
            self.assertIn(label, note)
        self.rename("Песня после правки")
        with self.assertRaises(InvalidCommand):
            self.restore(1, 2)
        self.assertEqual(len(self.history().versions), 3)
        other = self.send("library", operation=dict(kind="create_presentation", title="Другая"))
        restored = self.restore(1, 3)
        self.assertEqual(restored.library.item_id, other.library.item_id)
        self.assertEqual(restored.plan, other.plan)
        self.assertEqual(self.history().current, live.plan)
        self.assertIn("Возврат к № 1", self.history().versions[0].summary)
        self.send("library", operation=dict(kind="open_presentation", presentation_id=self.pid,
                                             item_id=live.library.item_id))
        undo = self.restore(3, 4)
        self.assertEqual(undo.plan, deck)
        self.assertEqual(undo.title, "Песня после правки")
        self.assertEqual(undo.program, live.program)
        self.assertEqual(undo.outputs, live.outputs)

    def test_failed_transaction_rolls_back_snapshot(self):
        before = self.history()
        self.store.db.execute("""CREATE TRIGGER reject_write BEFORE INSERT ON commands
                                 BEGIN SELECT RAISE(ABORT, 'write refused'); END""")
        from sqlite3 import IntegrityError
        with self.assertRaises(IntegrityError):
            self.rename("Не записать")
        self.assertEqual(self.history(), before)
