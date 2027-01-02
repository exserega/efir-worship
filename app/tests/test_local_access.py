"""The desk starts on an unknown computer and answers only its own pages."""
import asyncio
import mimetypes
import os
from pathlib import Path
from runpy import run_path
import sqlite3
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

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


if __name__ == "__main__":
    unittest.main()
