import asyncio
import json
import os
import shutil
import sqlite3
from contextlib import closing
from datetime import datetime
from pathlib import Path
from tempfile import TemporaryDirectory
from time import monotonic
from unittest import TestCase
from unittest.mock import patch
from urllib.parse import urlsplit

from starlette.datastructures import State as AppState

from backend.data_api import backup, backup_folder, describe
from backend.catalog.api import Catalog
from backend.main import app, default_port
from backend.store import Store
from test_media import PNG, apply, stream


NOW = datetime(2026, 12, 16, 9, 30, 5)
ORIGIN = "http://127.0.0.1:8784"


class DataTest(TestCase):
    def setUp(self):
        folder = self.enterContext(TemporaryDirectory())
        self.store = self.enterContext(closing(Store(Path(folder) / "Данные #1" / "efir.sqlite3")))
        self.enterContext(patch.dict(os.environ))
        for name in ("EFIR_AGAPE_BRANCH", "EFIR_AGAPE_PROJECT", "EFIR_AGAPE_FILE",
                     "EFIR_AGAPE_CREDENTIALS", "EFIR_PROPRESENTER_PORT"):
            os.environ.pop(name, None)
        self.catalog = Catalog(self.store, self.store.path)
        self.enterContext(patch.object(app, "state", AppState({"store": self.store, "catalog": self.catalog})))

    def request(self, method, url, origin=None, body=b""):
        async def run():
            app.state.propresenter = asyncio.Lock()
            target = urlsplit(url)
            headers = [(b"host", b"127.0.0.1:8784"), (b"content-type", b"application/json")]
            if origin is not None:
                headers.append((b"origin", origin.encode()))
            scope = dict(type="http", method=method, path=target.path, query_string=target.query.encode(),
                         scheme="http", headers=headers)
            messages = []

            async def receive():
                return {"type": "http.request", "body": body}

            async def send(message):
                messages.append(message)

            await app(scope, receive, send)
            return messages[0]["status"], json.loads(messages[1]["body"])

        return asyncio.run(run())

    def test_describe_reports_paths_and_sizes(self):
        self.assertEqual(describe(self.store).media.bytes, 0)
        asyncio.run(self.store.media.import_stream("Кадр.png", stream(PNG), len(PNG)))
        info = describe(self.store)
        self.assertEqual(Path(info.database.path), self.store.path)
        wal = Path(f"{self.store.path}-wal")
        self.assertGreater(wal.stat().st_size, 0)
        self.assertEqual(info.database.bytes, self.store.path.stat().st_size + wal.stat().st_size)
        self.assertEqual(Path(info.media.path), self.store.media.directory)
        self.assertGreaterEqual(info.media.bytes, len(PNG))
        self.assertEqual(Path(info.backups), backup_folder(self.store))
        self.assertEqual(self.request("GET", "/api/data"), (200, info.model_dump()))

    def test_backup_is_consistent_copy_next_to_database(self):
        apply(self.store, "save_preferences", preferences={"propresenter_port": 61818})
        place = backup(self.store.path, backup_folder(self.store), NOW)
        target = Path(place.path)
        self.assertEqual(target.name, "efir-20261216-093005.sqlite3")
        self.assertEqual(target.parent, self.store.path.with_name("efir.sqlite3.backups"))
        self.assertEqual(place.bytes, target.stat().st_size)
        with closing(sqlite3.connect(target)) as copy:
            self.assertEqual(copy.execute("PRAGMA integrity_check").fetchone()[0], "ok")
            document = copy.execute("SELECT document FROM state WHERE id = 1").fetchone()[0]
        self.assertEqual(json.loads(document), self.store.state.model_dump(mode="json"))

    def test_backups_at_the_same_time_keep_both_snapshots(self):
        folder = backup_folder(self.store)
        first = Path(backup(self.store.path, folder, NOW).path)
        contents = first.read_bytes()
        apply(self.store, "save_preferences", preferences={"propresenter_port": 61818})
        second = Path(backup(self.store.path, folder, NOW).path)
        self.assertNotEqual(first, second)
        self.assertEqual(first.read_bytes(), contents)
        self.assertNotEqual(second.read_bytes(), contents)

    def test_failed_backup_leaves_no_incomplete_copy(self):
        source = self.store.path.with_name("invalid.sqlite3")
        source.write_bytes(b"invalid database")
        folder = backup_folder(self.store)
        with self.assertRaises(sqlite3.Error):
            backup(source, folder, NOW)
        self.assertEqual(list(folder.iterdir()), [])

    def test_local_origin_is_required_for_data_actions(self):
        for path in ("/api/data/backup", "/api/data/reveal?target=database", "/api/data/settle"):
            for origin in (None, "http://example.org"):
                with self.subTest(path=path, origin=origin):
                    self.assertEqual(self.request("POST", path, origin)[0], 403)
        self.assertFalse(backup_folder(self.store).exists())

    def test_settle_makes_the_main_file_complete_and_recent(self):
        apply(self.store, "library", operation=dict(kind="create_presentation", title="Новая песня"))
        path = self.store.path
        old = 1_600_000_000
        os.utime(path, (old, old))
        self.assertEqual(self.request("POST", "/api/data/settle", ORIGIN), (200, True))
        self.assertEqual(Path(f"{path}-wal").stat().st_size, 0)
        self.assertGreater(path.stat().st_mtime, old)
        copy = path.with_name("copy.sqlite3")
        shutil.copyfile(path, copy)
        with closing(sqlite3.connect(copy)) as db:
            document = db.execute("SELECT document FROM state").fetchone()[0]
            self.assertEqual(json.loads(document), self.store.state.model_dump(mode="json"))
        with closing(Store(copy)) as reopened:
            self.assertIn("Новая песня", [p.title for p in reopened.state.library.presentations])

    def test_settle_does_not_wait_for_a_stuck_reader(self):
        timeout = self.store.db.execute("PRAGMA busy_timeout").fetchone()[0]
        with closing(sqlite3.connect(self.store.path)) as reader:
            reader.execute("BEGIN")
            reader.execute("SELECT document FROM state").fetchone()
            apply(self.store, "arm", value=True)
            started = monotonic()
            self.assertEqual(self.request("POST", "/api/data/settle", ORIGIN), (200, False))
            self.assertLess(monotonic() - started, 4)  # SQLite itself waits five seconds
        self.assertEqual(self.store.db.execute("PRAGMA busy_timeout").fetchone()[0], timeout)
        self.assertEqual(self.request("POST", "/api/data/settle", ORIGIN), (200, True))

    def test_only_full_disk_is_reported_as_507(self):
        command = json.dumps(dict(id="afc6f932-0997-4e93-88b4-204ff972b4ac", action="arm", value=True,
                                  epoch=self.store.state.epoch, revision=0)).encode()
        db = self.store.db
        pages = db.execute("PRAGMA page_count").fetchone()[0]
        db.execute(f"PRAGMA max_page_count={pages}")
        db.execute("""
            CREATE TEMP TRIGGER fill_disk BEFORE INSERT ON commands BEGIN
                INSERT INTO commands VALUES ('too-big', zeroblob(16 * 1024 * 1024));
            END
        """)
        self.assertEqual(self.request("POST", "/api/commands", ORIGIN, command),
                         (507, {"detail": "На диске нет места. Освободите место и повторите команду."}))
        self.assertFalse(self.store.state.armed)
        self.assertEqual(db.execute("SELECT count(*) FROM commands").fetchone()[0], 0)
        db.execute("DROP TRIGGER fill_disk")
        error = sqlite3.OperationalError()
        error.sqlite_errorcode = sqlite3.SQLITE_BUSY
        with patch.object(self.store, "apply", side_effect=error):
            with self.assertRaises(sqlite3.OperationalError):
                self.request("POST", "/api/commands", ORIGIN, command)

    def test_backup_route_returns_file_details(self):
        status, body = self.request("POST", "/api/data/backup", ORIGIN)
        self.assertEqual(status, 200)
        self.assertEqual(set(body), {"path", "bytes"})
        path = Path(body["path"])
        self.assertEqual(path.parent, backup_folder(self.store))
        self.assertEqual(body["bytes"], path.stat().st_size)

    def test_reveal_uses_only_fixed_paths(self):
        asyncio.run(self.store.media.import_stream("Кадр.png", stream(PNG), len(PNG)))
        url = "/api/data/reveal?target="
        with patch("backend.data_api.os", wraps=os) as platform, patch("backend.data_api.subprocess.Popen") as launch:
            platform.name = "nt"
            platform.environ = {"SystemRoot": str(self.store.path.parent)}
            explorer = str(self.store.path.parent / "explorer.exe")
            self.assertEqual(self.request("POST", url + "backups", ORIGIN)[0], 404)
            self.assertEqual(self.request("POST", url + "unlisted", ORIGIN)[0], 422)
            launch.assert_not_called()
            backup_folder(self.store).mkdir()
            for target, arguments in (
                ("database", ["/select,", str(self.store.path)]),
                ("media", [str(self.store.media.directory)]),
                ("backups", [str(backup_folder(self.store))]),
            ):
                with self.subTest(target=target):
                    self.assertEqual(self.request("POST", url + target, ORIGIN), (200, True))
                    launch.assert_called_with([explorer, *arguments])

    def test_catalog_status_reports_only_the_active_scope(self):
        self.assertEqual(self.request("GET", "/api/catalog/status"),
                         (200, dict(configured=False, syncing=False, failed=False, synced_at=None)))
        self.catalog.scope = "active"
        self.catalog.configured = True
        self.catalog.syncing = True
        self.catalog.error = True
        stamp = "2026-12-16T09:30:05+00:00"
        with self.store.db:
            self.store.db.executemany("INSERT INTO agape_sync VALUES (?, ?)",
                                      [("active", stamp), ("other", "2026-12-17T09:30:05+00:00")])
        self.assertEqual(self.request("GET", "/api/catalog/status"),
                         (200, dict(configured=True, syncing=True, failed=True, synced_at=stamp)))

    def test_prop_default_port_and_environment_fallback(self):
        self.assertEqual(default_port(self.store), 50001)
        os.environ["EFIR_PROPRESENTER_PORT"] = "51001"
        self.assertEqual(default_port(self.store), 51001)
        apply(self.store, "save_preferences", preferences={"propresenter_port": 61818})
        self.assertEqual(default_port(self.store), 61818)

    def test_describe_reports_latest_backup_time(self):
        self.assertIsNone(describe(self.store).last_backup)
        first = Path(backup(self.store.path, backup_folder(self.store), NOW).path)
        second = Path(backup(self.store.path, backup_folder(self.store), NOW.replace(minute=45)).path)
        os.utime(first, (1_800_000_000, 1_800_000_000))
        os.utime(second, (1_800_000_600, 1_800_000_600))
        self.assertEqual(describe(self.store).last_backup.timestamp(), 1_800_000_600)
        status, body = self.request("GET", "/api/data")
        self.assertEqual(status, 200)
        self.assertEqual(datetime.fromisoformat(body["last_backup"]).timestamp(), 1_800_000_600)

    def test_prop_port_reports_effective_port_without_connecting(self):
        with patch("backend.main.ProPresenter.status", autospec=True) as probe:
            self.assertEqual(self.request("GET", "/api/propresenter/port"), (200, {"port": 50001}))
            os.environ["EFIR_PROPRESENTER_PORT"] = "51001"
            self.assertEqual(self.request("GET", "/api/propresenter/port"), (200, {"port": 51001}))
            apply(self.store, "save_preferences", preferences={"propresenter_port": 61818})
            self.assertEqual(self.request("GET", "/api/propresenter/port"), (200, {"port": 61818}))
            apply(self.store, "save_preferences", preferences={"propresenter_port": None})
            os.environ["EFIR_PROPRESENTER_PORT"] = "incorrect"
            self.assertEqual(self.request("GET", "/api/propresenter/port")[0], 500)
            probe.assert_not_called()

    def test_prop_status_uses_saved_port_and_explicit_override(self):
        apply(self.store, "save_preferences", preferences={"propresenter_port": 61818})
        os.environ["EFIR_PROPRESENTER_PORT"] = "incorrect"
        url = "/api/propresenter"
        with patch("backend.main.ProPresenter.status", autospec=True, return_value={}) as probe:
            self.assertEqual(self.request("GET", url), (200, {"port": 61818}))
            self.assertEqual(probe.call_args.args[0].port, 61818)
            self.assertEqual(self.request("GET", url + "?port=51002"), (200, {"port": 51002}))
            self.assertEqual(probe.call_args.args[0].port, 51002)
            apply(self.store, "save_preferences", preferences={"propresenter_port": None})
            self.assertEqual(self.request("GET", url)[0], 500)
            self.assertEqual(probe.call_count, 2)
