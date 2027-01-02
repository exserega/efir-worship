"""The desk starts on an unknown computer and answers only its own pages."""
import asyncio
import mimetypes
import os
from pathlib import Path
from runpy import run_path
import sqlite3
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import Mock, patch

from backend import main, supervisor
from backend.origin import permitted_origin


class LocalAccessTest(unittest.TestCase):
    def test_registry_cannot_change_script_and_style_types(self):
        with (TemporaryDirectory() as folder, patch.dict(os.environ, EFIR_FRONTEND_DIST=folder),
              patch.dict(mimetypes.types_map, {".js": "text/plain", ".css": "text/plain"})):
            assets = Path(folder) / "assets"
            assets.mkdir()
            app = run_path(main.__file__)["app"]
            static = next(route.app for route in app.routes if getattr(route, "path", "") == "/assets")
            for name, mime in [("desk.js", "text/javascript"), ("pcm-worklet.js", "text/javascript"),
                               ("desk.css", "text/css")]:
                (assets / name).touch()
                response = asyncio.run(static.get_response(name, {"method": "GET", "headers": []}))
                self.assertEqual(response.headers["content-type"].split(";")[0], mime)

    def test_other_sites_cannot_frame_the_desk(self):
        with TemporaryDirectory() as folder, patch.object(main, "DIST", Path(folder)):
            (Path(folder) / "index.html").write_text("<!doctype html>", encoding="utf-8")
            headers = asyncio.run(main.frontend()).headers
        self.assertEqual(headers["content-security-policy"], "frame-ancestors 'self'")
        self.assertEqual(headers["x-frame-options"], "SAMEORIGIN")
        self.assertEqual(headers["cache-control"], "no-store")

    def test_requests_from_other_sites_are_refused(self):
        desk = {"host": "127.0.0.1:8772"}
        for headers, allowed in [
            ({}, True),
            ({"origin": "http://127.0.0.1:8772"}, True),
            ({"sec-fetch-site": "same-origin"}, True),
            ({"sec-fetch-site": "none"}, True),
            ({"origin": "https://example.org"}, False),
            ({"origin": "http://127.0.0.1:9000"}, False),
            ({"sec-fetch-site": "cross-site"}, False),
        ]:
            with self.subTest(headers=headers):
                self.assertEqual(permitted_origin({**desk, **headers}), allowed)

    def test_desk_starts_without_a_bundled_bible(self):
        async def start():
            async with main.lifespan(main.app):
                return main.app.state.store.translations()

        with (TemporaryDirectory(ignore_cleanup_errors=True) as folder,
              patch.dict(os.environ, EFIR_DB_PATH=str(Path(folder) / "efir.sqlite3")),
              patch.object(main, "install_translations", side_effect=sqlite3.OperationalError("database or disk is full")),
              self.assertLogs(level="ERROR")):
            self.assertEqual(asyncio.run(start()), [])

    def test_first_start_follows_the_language_of_the_system(self):
        for name, expected in [("ru_RU.UTF-8", "ru"), ("kk_KZ.UTF-8", "ru"), ("en_US.UTF-8", "en"), ("de_DE", "en"), ("", "en")]:
            with (self.subTest(name=name), patch.object(supervisor.os, "name", "posix"),
                  patch.dict(supervisor.os.environ, {"LC_ALL": "", "LANG": name})):
                self.assertEqual(supervisor.system_language(), expected)
        self.assertIn(supervisor.system_language(), {"en", "ru"})


class SupervisorTest(unittest.TestCase):
    def serve(self, codes, ready=True):
        self.starts = []
        self.now = 0
        results = iter(codes)

        def start(command, cwd, env):
            self.starts.append((self.now, env.get("EFIR_RESUME_EPOCH")))
            child = Mock(returncode=next(results))
            child.poll.side_effect = [None, child.returncode]
            return child

        def sleep(seconds):
            self.now += seconds

        with (patch.dict(os.environ, {}, clear=True), patch.object(supervisor.subprocess, "Popen", start),
              patch.object(supervisor, "tie_to_this_process"), patch.object(supervisor, "answers", return_value=ready),
              patch.object(supervisor, "live_epoch", side_effect=["a", "b", "c", "d"]),
              patch.object(supervisor, "time") as clock, patch.object(supervisor.sys, "stderr")):
            clock.sleep.side_effect = sleep
            clock.monotonic.side_effect = lambda: self.now
            return supervisor.serve(["fake"], "localhost", 0, Path("unused"))

    def test_four_crashes_pause_then_resume_normally(self):
        self.assertEqual(self.serve([1, 1, 1, 1, 1, 0]), 0)
        self.assertEqual(self.starts, [(0, None), (1, "a"), (2, "b"), (3, "c"), (14, None), (15, "d")])

    def test_failed_start_and_normal_exit_do_not_restart(self):
        self.assertEqual(self.serve([4], ready=False), 4)
        self.assertEqual(self.starts, [(0, None)])
        self.assertEqual(self.serve([0]), 0)
        self.assertEqual(self.starts, [(0, None)])


if __name__ == "__main__":
    unittest.main()
