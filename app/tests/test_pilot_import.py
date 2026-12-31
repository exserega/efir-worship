import sqlite3
import tempfile
import unittest
from contextlib import closing
from pathlib import Path
from uuid import uuid4

from backend.store import Store
from backend.library_repository import SLIDES
from pilot.import_song import import_song


class PilotImportTests(unittest.TestCase):
    def test_repeated_cue_retry_and_operator_edits(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "песня.sqlite3"
            Store(path).close()
            cue = {"cue": str(uuid4()), "section": "Припев", "text": "Первая\nВторая"}
            song = {key: str(uuid4()) for key in ("playlist_id", "presentation_id", "arrangement", "item_id")}
            song.update(playlist="Проба", title="Песня", layout="lyrics_1920x720", slides=[cue, cue])
            plan, _ = import_song(path, song)
            import_song(path, song)
            with closing(sqlite3.connect(path)) as db, db:
                items = db.execute("SELECT presentation_id FROM service_items WHERE plan_id=?", (plan,)).fetchall()
                self.assertEqual(len(items), 1)
                row = db.execute("SELECT slides FROM presentations WHERE id=?", items[0]).fetchone()
                first, second = SLIDES.validate_json(row[0])
                self.assertNotEqual(first.id, second.id)
                self.assertEqual(first.text, cue["text"])
                self.assertEqual(first.style.layout, "lyrics_1920x720")
                db.execute("UPDATE presentations SET title='Ручная правка' WHERE id=?", items[0])
            with self.assertRaisesRegex(ValueError, "Сверьте правки"):
                import_song(path, song)
            with closing(sqlite3.connect(path)) as db, db:
                self.assertEqual(db.execute("SELECT title FROM presentations WHERE id=?", items[0]).fetchone()[0],
                                 "Ручная правка")

    def test_retry_does_not_put_trashed_song_back_into_plan(self):
        from backend.library_trash import move_to_trash
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "import.sqlite3"
            Store(path).close()
            song = {key: str(uuid4()) for key in ("playlist_id", "presentation_id", "arrangement", "item_id")}
            song.update(playlist="Проба", title="Песня", layout="lyrics_1920x720",
                        slides=[dict(cue=str(uuid4()), section="Припев", text="Первая строка")])
            plan, _ = import_song(path, song)
            with closing(sqlite3.connect(path)) as db, db:
                pid = db.execute("SELECT presentation_id FROM service_items WHERE plan_id=?", (plan,)).fetchone()[0]
                db.execute("DELETE FROM service_items WHERE plan_id=?", (plan,))
                move_to_trash(db, pid)
            with self.assertRaisesRegex(ValueError, "в корзине"):
                import_song(path, song)
            with closing(sqlite3.connect(path)) as db:
                self.assertIsNone(db.execute("SELECT 1 FROM service_items WHERE plan_id=?", (plan,)).fetchone())
