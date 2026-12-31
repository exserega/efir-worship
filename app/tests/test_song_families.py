import asyncio
from pathlib import Path
import sqlite3
from tempfile import TemporaryDirectory
from unittest import TestCase
from unittest.mock import patch

from backend.catalog.api import Catalog
from backend.catalog.apply_groups import apply
from backend.catalog.cache import Snapshot, save_snapshot
from backend.catalog.families import sources
from backend.database_lease import DatabaseInUse
from backend.store import Store


class FamilyTest(TestCase):
    def setUp(self):
        directory = TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.path = Path(directory.name) / "test.sqlite3"
        self.snapshot = Snapshot.model_validate_json((Path(__file__).parent / "fixtures/agape.json").read_bytes())
        store = Store(self.path)
        try:
            save_snapshot(store.db, "test", "test", self.snapshot)
            known = sources(store.db, "test")
            members = [dict(key=k, fingerprint=known[k], label="") for k in ["a:1", "a:2",
                       next(k for k in known if k.startswith("l:"))]]
            self.plan = dict(version=1, library=store.state.library_id, scope="test", groups=[members])
            store.db.executescript("DROP TABLE song_family_members; PRAGMA user_version=12;")
            with self.assertRaises(DatabaseInUse):
                apply(self.path, self.plan)
        finally:
            store.close()

    def test_atomic_and_undo(self):
        with self.assertRaises(ValueError):
            apply(self.path, dict(self.plan, library="unrelated"))
        with self.assertRaises(ValueError):
            apply(self.path, dict(self.plan, groups=self.plan["groups"] * 2))
        db = sqlite3.connect(self.path)
        self.addCleanup(db.close)
        self.assertEqual(db.execute("PRAGMA user_version").fetchone()[0], 12)
        apply(self.path, self.plan)
        apply(self.path, self.plan)
        self.assertEqual(db.execute("SELECT count(*) FROM song_family_members").fetchone()[0], 3)
        apply(self.path, self.plan, undo=True)
        self.assertEqual(db.execute("SELECT count(*) FROM song_family_members").fetchone()[0], 0)

    @patch.dict("os.environ", {}, clear=True)
    def test_independent_sources(self):
        apply(self.path, self.plan)
        store = Store(self.path)
        self.addCleanup(store.close)
        catalog = Catalog(store, self.path)

        def read():
            return asyncio.run(catalog.view())

        initial = read()
        self.assertEqual([len(g) for g in initial["groups"]], [3])
        self.assertEqual(len(initial["songs"]), 2)
        self.assertEqual(len(initial["local"]), 1)
        self.snapshot.songs[1].text += "!"
        save_snapshot(store.db, "test", "test", self.snapshot)
        self.assertEqual([len(g) for g in read()["groups"]], [2])
        self.snapshot.songs[0].text += "!"
        save_snapshot(store.db, "test", "test", self.snapshot)
        self.assertFalse(read()["groups"])
        self.assertEqual(initial["lists"], read()["lists"])
        self.assertEqual(initial["local"], read()["local"])
