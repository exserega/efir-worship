import asyncio
import json
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import TestCase

from backend.audio_folders import FolderEdit, change_folders
from backend.media import MediaError
from backend.media_actions import audio_entries
from backend.media_playlists import AUDIO_IMPORT, operator_playlists
from backend.store import Store
from test_media import stream


class FolderTest(TestCase):
    def setUp(self):
        tmp = TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.path = Path(tmp.name) / "audio.sqlite3"
        self.store = Store(self.path)
        self.addCleanup(lambda: self.store.close())
        self.asset = asyncio.run(self.store.media.import_stream(
            "Песня.flac", stream(b"fLaC" + bytes(64)), 68, scope="audio")).id
        self.original = json.dumps([dict(id="source", name="Импорт",
            entries=[dict(key="track", name="Песня", asset_id=self.asset)])])
        with self.store.db as db:
            db.execute("INSERT INTO media_playlist_sources VALUES (?,?)", (AUDIO_IMPORT, self.original))

    def change(self, action, **fields):
        change_folders(self.store.db, FolderEdit(action=action, **fields))
        return operator_playlists(self.store.db, "audio")

    def test_local_tree_survives_reopen_and_deletion_keeps_files(self):
        source, = self.change("create", folder="source", name="Вечер")
        child = source.children[0].id
        self.change("move", folder="source", target=child, entry="track", asset=self.asset)
        source, copy = self.change("duplicate", folder="source", name="Копия")
        self.assertFalse(source.entries)
        self.assertNotEqual(child, copy.children[0].id)
        self.assertEqual(copy.children[0].entries[0].asset_id, self.asset)
        self.change("before", folder=copy.id, target="source")
        self.change("rename", folder="source", name="Утро")
        self.store.close()
        self.store = Store(self.path)
        self.assertEqual([g.name for g in operator_playlists(self.store.db, "audio")], ["Копия", "Утро"])
        self.change("delete", folder="source")
        self.assertEqual(self.change("delete", folder=copy.id), [])
        self.assertEqual(self.store.db.execute("SELECT document FROM media_playlist_sources WHERE source=?",
                         (AUDIO_IMPORT,)).fetchone()[0], self.original)
        self.assertIn(self.asset, audio_entries(self.store.db, "audio"))
        self.assertEqual(operator_playlists(self.store.db), [])

    def test_stale_or_duplicate_move_does_not_remove_original(self):
        source, second = self.change("create", name="Новая")
        with self.assertRaises(MediaError):
            self.change("create", name="  новая ")
        with self.assertRaises(MediaError):
            self.change("move", folder=source.id, entry="stale", target=second.id, asset=self.asset)
        self.change("add", target=second.id, asset=self.asset)
        with self.assertRaises(MediaError):
            self.change("move", folder=source.id, entry="track", target=second.id, asset=self.asset)
        self.assertEqual(audio_entries(self.store.db, "audio/source"), {"track": self.asset})
        self.assertEqual(audio_entries(self.store.db, "audio/" + second.id), {self.asset: self.asset})
