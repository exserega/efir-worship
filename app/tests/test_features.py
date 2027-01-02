import json
import os
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import IsolatedAsyncioTestCase
from unittest.mock import patch

from backend.main import app
from backend.semantic_search import SemanticSearch


class FeatureTest(IsolatedAsyncioTestCase):
    def setUp(self):
        temporary = TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        self.root = Path(temporary.name)
        env = patch.dict(os.environ, {key: str(self.root) for key in
                         ("PROGRAMFILES", "PROGRAMFILES(X86)", "LOCALAPPDATA", "EFIR_SEMANTIC_MODELS")})
        env.start()
        self.addCleanup(env.stop)
        self.search = SemanticSearch(self.root / "test.sqlite3")
        self.search.python = self.root / "python.exe"

    async def features(self, ndi=None):
        messages = []

        async def send(event):
            messages.append(event)

        scope = dict(type="http", method="GET", path="/api/features", query_string=b"",
                     headers=[(b"host", b"localhost")], scheme="http", http_version="1.1")
        with patch.object(app.state, "semantic", self.search, create=True), \
                patch("backend.main.importlib.util.find_spec", return_value=ndi) as find:
            await app(scope, None, send)
            find.assert_any_call("NDIlib")
        self.assertEqual(messages[0]["status"], 200)
        return json.loads(messages[1]["body"])

    async def test_missing_and_partial_install(self):
        self.assertEqual(await self.features(), dict(meaning=False, ndi=False, web=False))
        self.search.python.touch()
        self.assertFalse((await self.features())["meaning"])
        (self.root / "USER2-small").mkdir()
        self.assertTrue((await self.features())["meaning"])

    async def test_browsers_and_ndi(self):
        for name in ("Microsoft/Edge/Application/msedge.exe", "Google/Chrome/Application/chrome.exe"):
            browser = self.root / name
            browser.parent.mkdir(parents=True)
            browser.touch()
            self.assertEqual(await self.features(object()), dict(meaning=False, ndi=True, web=True))
            browser.unlink()
