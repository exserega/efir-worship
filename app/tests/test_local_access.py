"""The desk starts on an unknown computer."""
import asyncio
import os
from pathlib import Path
import sqlite3
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

from backend import main


class LocalAccessTest(unittest.TestCase):
    def test_desk_starts_without_a_bundled_bible(self):
        async def start():
            async with main.lifespan(main.app):
                return main.app.state.store.translations()

        with (TemporaryDirectory(ignore_cleanup_errors=True) as folder,
              patch.dict(os.environ, EFIR_DB_PATH=str(Path(folder) / "efir.sqlite3")),
              patch.object(main, "install_translations", side_effect=sqlite3.OperationalError("database or disk is full")),
              self.assertLogs(level="ERROR")):
            self.assertEqual(asyncio.run(start()), [])


if __name__ == "__main__":
    unittest.main()
