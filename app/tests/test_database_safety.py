"""Копии, восстановление базы и продолжение показа после сбоя сервера."""

from contextlib import closing
from datetime import datetime, timedelta
import os
from pathlib import Path
import shutil
import sqlite3
import socket
import subprocess
import sys
from tempfile import TemporaryDirectory
import time
from unittest import TestCase, skipUnless
from unittest.mock import patch
from urllib.request import urlopen
from uuid import uuid4

from pydantic import TypeAdapter

from backend.database_backup import KEEP, backup, backups_of, protect
from backend.database_repair import HEALTHY, LOST, REPAIRABLE, healthy, main, newest_copy, restore
from backend.domain import Command, State
from backend.store import COMMANDS_KEPT, SCHEMA_VERSION, Store
from backend.supervisor import live_epoch
from backend.usage_api import find_usage

schema = TypeAdapter(Command)
APP = Path(__file__).resolve().parents[1]


class DatabaseSafetyTest(TestCase):
    def setUp(self):
        self.path = Path(self.enterContext(TemporaryDirectory(ignore_cleanup_errors=True))) / "Служба" / "efir.sqlite3"
        self.enterContext(patch.dict(os.environ, EFIR_DB_PATH=str(self.path)))
        self.reopen()

    def reopen(self, **options):
        with closing(Store(self.path, **options)) as store:
            return store.state

    def send(self, store, action, **params):
        s = store.state
        store.apply(schema.validate_python(dict(id=uuid4(), epoch=s.epoch, revision=s.revision, action=action, **params)))

    def copies(self, label="auto"):
        return sorted(backups_of(self.path).glob(f"efir-{label}-*.sqlite3"))

    def break_state(self):
        with closing(sqlite3.connect(self.path)) as db, db:
            db.execute("UPDATE state SET document = substr(document, 1, 500)")

    def crashed_library(self):
        target = self.path.parent / "Копия" / self.path.name
        target.parent.mkdir()
        with closing(Store(self.path)) as store:
            self.send(store, "library", operation=dict(kind="create_presentation", title="Новая песня"))
            self.send(store, "show_note", layer="message", text="Начинаем")
            for suffix in ("", "-wal", "-shm"):
                shutil.copyfile(f"{self.path}{suffix}", f"{target}{suffix}")
        return target

    def test_backup_replaces_library_even_with_a_foreign_journal(self):
        with closing(Store(self.path)) as store:
            self.send(store, "publish", targets="program", slide_id="welcome")
            copy = backup(self.path, self.path.parent, datetime.now())
        target = self.crashed_library()
        shutil.copyfile(copy, target)
        os.utime(target, (time.time() - 7 * 86400,) * 2)
        with closing(Store(target)) as store:
            self.assertNotIn("Новая песня", [p.title for p in store.state.library.presentations])
            self.assertIsNone(store.state.program.base)
        saved, = target.parent.glob("efir.sqlite3-wal.*.old")
        self.assertGreater(saved.stat().st_size, 0)

    def test_recent_journal_keeps_the_picture_even_if_the_main_file_is_old(self):
        target = self.crashed_library()
        os.utime(target, (time.time() - 7 * 86400,) * 2)
        with closing(Store(target)) as store:
            self.assertIn("Новая песня", [p.title for p in store.state.library.presentations])
            self.assertEqual(store.state.program.layers.message, "Начинаем")
        self.assertFalse(list(target.parent.glob("efir.sqlite3-wal.*.old")))
        os.utime(target, (time.time() - 7 * 86400,) * 2)
        with closing(Store(target)) as store:
            self.assertEqual(store.state.program.layers.message, "")

    def test_empty_journal_is_not_archived(self):
        with closing(Store(self.path)) as store:
            self.send(store, "publish", targets="program", slide_id="welcome")
        copy = backup(self.path, self.path.parent, datetime.now())
        os.utime(copy, (time.time() - 7 * 86400,) * 2)
        Path(f"{copy}-wal").touch()
        with closing(Store(copy)) as store:
            self.assertIsNone(store.state.program.base)
        self.assertFalse(list(copy.parent.glob(f"{copy.name}-wal.*.old")))

    def test_supervisor_epoch_restores_the_live_picture_even_after_a_week(self):
        with closing(Store(self.path)) as store:
            self.send(store, "arm", value=True)
            self.send(store, "publish", targets="program", slide_id="chorus")
        os.utime(self.path, (time.time() - 7 * 86400,) * 2)
        state = self.reopen(resume_epoch=live_epoch(self.path))
        self.assertTrue(state.armed)
        self.assertEqual(state.outputs["audience"].base_id, "chorus")
        os.utime(self.path, (time.time() - 7 * 86400,) * 2)
        self.assertIsNone(self.reopen().program.base)

    def test_publish_reuses_reserved_pages_and_journal_on_full_disk(self):
        with closing(Store(self.path)) as store:
            db = store.db
            page_size = db.execute("PRAGMA page_size").fetchone()[0]
            free = db.execute("PRAGMA freelist_count").fetchone()[0] * page_size
            wal = Path(f"{self.path}-wal")
            size = wal.stat().st_size
            self.assertGreaterEqual(free, 8 * 1024 ** 2)
            self.assertGreaterEqual(size, 8 * 1024 ** 2)
            pages = db.execute("PRAGMA page_count").fetchone()[0]
            self.assertEqual(db.execute(f"PRAGMA max_page_count={pages}").fetchone()[0], pages)
            with self.assertRaises(sqlite3.OperationalError) as full, db:
                db.execute("INSERT INTO commands VALUES ('too-big', zeroblob(?))", (free + page_size,))
            self.assertEqual(full.exception.sqlite_errorcode, sqlite3.SQLITE_FULL)
            self.send(store, "arm", value=True)
            for index in range(500):
                slide = "welcome" if index % 2 else "chorus"
                self.send(store, "publish", targets="program", slide_id=slide)
                self.assertEqual(store.state.outputs["audience"].base_id, slide)
            self.assertEqual(store.state.revision, 501)
            self.assertEqual(wal.stat().st_size, size)
            self.assertEqual(db.execute("PRAGMA page_count").fetchone()[0], pages)

    def test_repeated_reservation_does_not_grow_the_database(self):
        size = self.path.stat().st_size
        self.assertGreaterEqual(size, 8 * 1024 ** 2)
        for _ in range(10):
            self.reopen()
            self.assertEqual(self.path.stat().st_size, size)

    def test_interrupted_reservation_does_not_change_backup_or_store_schema(self):
        def tables(db):
            return db.execute("SELECT name, sql FROM sqlite_schema ORDER BY name").fetchall()

        with closing(sqlite3.connect(self.path)) as db:
            original = tables(db)
            self.assertNotIn("efir_reserve", [name for name, _ in original])
            db.execute("CREATE TABLE efir_reserve (space BLOB)")
        self.reopen()
        for path in (self.path, *self.copies()):
            with closing(sqlite3.connect(path)) as db:
                self.assertEqual(tables(db), original)
        self.assertEqual(len(self.copies()), 1)

    def test_no_room_for_reservation_leaves_connection_usable(self):
        from backend.store import reserve_space

        with closing(sqlite3.connect(":memory:")) as db:
            db.execute("PRAGMA max_page_count=4")
            with self.assertLogs(level="ERROR"):
                reserve_space(db)
            self.assertIsNone(db.execute("SELECT name FROM sqlite_schema WHERE name='efir_reserve'").fetchone())
            db.execute("CREATE TABLE songs (title TEXT)")

    def test_start_copies_once_and_keeps_manual_copies(self):
        self.assertFalse(backups_of(self.path).exists())
        self.reopen()
        self.reopen()
        self.assertEqual(len(self.copies()), 1)
        manual = backups_of(self.path) / "efir-20200101-000000.sqlite3"
        manual.write_bytes(self.copies()[0].read_bytes())
        for day in range(1, KEEP + 4):
            now = datetime.now() + timedelta(days=day)
            protect(self.path, SCHEMA_VERSION, now)
            os.utime(self.copies()[-1], (now.timestamp(),) * 2)
        self.assertEqual(len(self.copies()), KEEP)
        self.assertTrue(manual.exists())

    def test_schema_change_requires_copy(self):
        def previous():
            with closing(sqlite3.connect(self.path)) as db, db:
                db.execute("DROP TABLE desk_settings")
                db.execute("PRAGMA user_version=14")
        previous()
        with patch("backend.database_backup.shutil.disk_usage") as usage:
            usage.return_value.free = 0
            with self.assertRaisesRegex(RuntimeError, "копию"):
                self.reopen()
        with closing(sqlite3.connect(self.path)) as db:
            self.assertEqual(db.execute("PRAGMA user_version").fetchone()[0], 14)
        self.reopen()
        with closing(sqlite3.connect(self.copies("v14")[0])) as db:
            self.assertEqual(db.execute("PRAGMA user_version").fetchone()[0], 14)
        with closing(sqlite3.connect(self.path)) as db:
            self.assertEqual(db.execute("SELECT count(*) FROM desk_settings").fetchone()[0], 0)

    def test_low_space_does_not_stop_ordinary_start(self):
        with patch("backend.database_backup.shutil.disk_usage") as usage, self.assertLogs(level="ERROR"):
            usage.return_value.free = 0
            self.reopen()
        self.assertEqual(self.copies(), [])

    def test_damaged_state_keeps_songs_added_after_copy(self):
        self.reopen()
        with closing(Store(self.path)) as store:
            self.send(store, "library", operation=dict(kind="create_presentation", title="Новая песня", add_to_plan=True))
        self.assertEqual(main(["check"]), HEALTHY)
        self.break_state()
        self.assertEqual(main(["check"]), REPAIRABLE)
        restore(self.path)
        state = self.reopen()
        self.assertIn("восстановлено", state.slide_warning)
        self.assertIn("Новая песня", [p.title for p in state.library.presentations])
        self.assertTrue(list((backups_of(self.path) / "damaged").rglob("*.sqlite3")))

    def test_damaged_file_returns_whole_copy(self):
        self.reopen()
        self.path.write_bytes(b"\0" * 8192)
        self.assertEqual(main(["check"]), REPAIRABLE)
        self.assertEqual(main(["restore"]), 0)
        self.assertTrue(healthy(self.path))
        self.assertIn("восстановлена", self.reopen().slide_warning)

    def test_library_of_a_newer_version_is_left_alone(self):
        self.reopen()
        older, = self.copies()
        with closing(sqlite3.connect(self.path)) as db, db:
            db.execute(f"PRAGMA user_version = {SCHEMA_VERSION + 1}")
            db.execute("UPDATE state SET document = json_set(document, '$.plan[0].kind', 'hologram')")
        before = self.path.read_bytes()
        self.assertEqual(main(["check"]), HEALTHY)
        self.assertEqual(main(["restore"]), 1)
        self.assertEqual(self.path.read_bytes(), before)
        with self.assertRaisesRegex(RuntimeError, "более новой версией"):
            Store(self.path)

        newer = older.with_name("efir-auto-29991231-000000.sqlite3")
        newer.write_bytes(before)
        self.assertEqual(newest_copy(self.path), older)

    def test_no_copy_is_reported(self):
        self.break_state()
        self.assertEqual(main(["check"]), LOST)
        self.assertEqual(main(["restore"]), 1)

    def test_old_commands_are_dropped(self):
        with closing(sqlite3.connect(self.path)) as db, db:
            db.executemany("INSERT INTO commands VALUES (?, '{}')", [(str(i),) for i in range(COMMANDS_KEPT + 50)])
        self.reopen()
        with closing(sqlite3.connect(self.path)) as db:
            self.assertEqual(db.execute("SELECT count(*), max(cast(id AS INTEGER)) FROM commands").fetchone(),
                             (COMMANDS_KEPT, COMMANDS_KEPT + 49))

    def test_usage_lists_slides(self):
        with closing(Store(self.path)) as store:
            macro = uuid4()
            slides = [s.model_dump() for s in store.state.plan]
            slides[1]["actions"] = slides[3]["actions"] = {"macro": macro}
            self.send(store, "save_deck", presentation_id=store.state.library.presentation_id,
                      before=store.state.plan, slides=slides)
            self.assertEqual([u.slides for u in find_usage(store.db, "macro", str(macro))], [[2, 4]])
            self.assertEqual(find_usage(store.db, "timer", str(macro)), [])

    def test_word_line_break_becomes_line(self):
        document = self.reopen().model_dump(mode="json")
        document["plan"][0]["text"] = "Раз\vдва\x1eтри"
        self.assertEqual(State.model_validate(document).plan[0].text, "Раз\nдва три")

    @skipUnless(os.name == "nt", "Проверяется завершение процесса Windows")
    def test_crashed_server_returns_picture(self):
        with closing(Store(self.path)) as store:
            self.send(store, "arm", value=True)
            self.send(store, "publish", targets="program", slide_id="prayer")
        with socket.socket() as probe:
            probe.bind(("127.0.0.1", 0))
            port = probe.getsockname()[1]
        address = f"http://127.0.0.1:{port}/api/state"
        guard = subprocess.Popen([sys.executable, "-m", "backend.supervisor", "--port", str(port)], cwd=APP,
                                 stderr=subprocess.DEVNULL, stdout=subprocess.DEVNULL)
        self.addCleanup(guard.wait)
        self.addCleanup(guard.kill)

        def answer(previous=None):
            deadline = time.monotonic() + 30
            while time.monotonic() < deadline:
                try:
                    with urlopen(address, timeout=1) as response:
                        state = State.model_validate_json(response.read())
                    if state.epoch != previous:
                        return state
                except OSError:
                    pass
                time.sleep(0.1)
            self.fail("Сервер не ответил")

        first = answer()
        # Обычный запуск безопасен: экран пустой, пока оператор не начнёт показ.
        self.assertEqual((first.armed, first.outputs["audience"].base), (False, None))
        from urllib.request import Request
        for action in (dict(action="arm", value=True), dict(action="publish", targets="program", slide_id="chorus")):
            state = answer()
            body = schema.dump_json(schema.validate_python(
                dict(id=uuid4(), epoch=state.epoch, revision=state.revision, **action)))
            urlopen(Request(address.replace("state", "commands"), body, {"Content-Type": "application/json"})).close()
        time.sleep(1.5)  # Сторож опрашивает порт раз в 0,2 с и должен увидеть удачный запуск.
        listening = subprocess.run(["netstat", "-ano", "-p", "TCP"], capture_output=True, text=True, errors="replace").stdout
        pid = next(line.split()[-1] for line in listening.splitlines() if f"127.0.0.1:{port} " in line and " 0.0.0.0:0 " in line)
        os.kill(int(pid), 9)
        again = answer(state.epoch)
        self.assertTrue(again.armed)
        self.assertEqual(again.outputs["audience"].base_id, "chorus")
