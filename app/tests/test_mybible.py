import asyncio
from contextlib import closing
from io import BytesIO
import json
from pathlib import Path
import sqlite3
from tempfile import TemporaryDirectory
from unittest import TestCase
from unittest.mock import AsyncMock, patch
from urllib.parse import urlencode
from zipfile import ZIP_DEFLATED, ZipFile

from starlette.datastructures import State

from backend.main import app
from backend.mybible import convert
from backend.store import Store
from test_media import apply


def module(*rows, description="Пробный"):
    with closing(sqlite3.connect(":memory:")) as db:
        db.execute("CREATE TABLE info(name TEXT, value TEXT)")
        db.execute("CREATE TABLE verses(book_number NUMERIC, chapter NUMERIC, verse NUMERIC, text TEXT)")
        if description is not None:
            db.execute("INSERT INTO info VALUES ('description', ?)", (description,))
        db.executemany("INSERT INTO verses VALUES (?, ?, ?, ?)", rows)
        return db.serialize()


def archive(files):
    data = BytesIO()
    with ZipFile(data, "w", ZIP_DEFLATED) as source:
        for name, content in files.items():
            source.writestr(name, content)
    return data.getvalue()


class MyBibleTest(TestCase):
    def test_module_skips_notes_empty_verses_and_other_books(self):
        data = module(
            (500, 3, 16, "<pb/><t>В<i>на</i>чале<S>7225</S><m>число</m> <J>было</J><f>[1]</f>,</t>"
                         "<br/><h>заголовок</h><n><i>сноска</i></n><e>слово</e> &amp; <b>мир</b>."),
            (500, 3, 17, " <f>сноска</f>&nbsp;"),
            (500, 3, 18, None),
            (500, 3, 19, " А\n  Б&nbsp;В &lt;i&gt;Г&lt;/i&gt; "),
            (170, 1, 1, "Другая книга"),
        )
        result = convert(data, "Книга.SQLite3")
        self.assertEqual(result.translation, "Пробный")
        self.assertEqual([(v.reference, v.text) for v in result.verses], [
            ("Иоанна 3:16", "Вначале было, слово & мир."), ("Иоанна 3:19", "А Б В Г"),
        ])
        self.assertEqual(convert(data, "Книга.sqlite3", " Я" + "а" * 110).translation, "Я" + "а" * 99)

    def test_zip_uses_only_translation_and_its_filename(self):
        data = module((10, 1, 1, "Начало"), description=None)
        extras = {"Книга." + kind + ".SQLite3": b"other"
                  for kind in ("Commentaries", "dictionary", "crossreferences")}
        zipped = archive({**extras, "папка/Книга.sQLite3": data})
        self.assertEqual(convert(zipped, "Модули.ZIP").translation, "Книга")
        for files in (extras, {"a.sqlite3": data, "b.sqlite3": data}):
            with self.assertRaisesRegex(ValueError, "ровно один"):
                convert(archive(files), "Модули.zip")

    def test_reject_large_database(self):
        data = module((10, 1, 1, "Начало"))
        with patch("backend.mybible.MAX_DATABASE_SIZE", len(data) - 1):
            with self.assertRaisesRegex(ValueError, "300 МиБ"):
                convert(archive({"a.SQLite3": data}), "a.zip")

    def test_invalid_database_and_view(self):
        with closing(sqlite3.connect(":memory:")) as db:
            db.execute("CREATE TABLE other(value TEXT)")
            with self.assertRaisesRegex(ValueError, "MyBible"):
                convert(db.serialize(), "чужая.sqlite3")
            db.execute("CREATE TABLE info(name, value)")
            db.execute("CREATE VIEW verses AS SELECT 10 book_number, 1 chapter, 1 verse, 'А' text FROM other")
            with self.assertRaisesRegex(ValueError, "MyBible"):
                convert(db.serialize(), "вид.sqlite3")
        for data, extension in ((b"", ".sqlite3"), (b"broken", ".sqlite3"),
                                (b"SQLite format 3\0" + bytes(1024), ".sqlite3"), (b"broken", ".zip")):
            with self.assertRaisesRegex(ValueError, "MyBible|ZIP"):
                convert(data, "файл" + extension)

    def test_empty_and_duplicates(self):
        row = (10, 1, 1, "Начало")
        with self.assertRaisesRegex(ValueError, "нет стихов"):
            convert(module((10, 1, 1, "<pb/>")), "a.sqlite3")
        with self.assertRaisesRegex(ValueError, "Повторная ссылка"):
            convert(module(row, row), "a.sqlite3")


class ImportApiTest(TestCase):
    def setUp(self):
        folder = self.enterContext(TemporaryDirectory())
        self.store = self.enterContext(closing(Store(Path(folder) / "test.sqlite3")))
        self.semantic = AsyncMock()
        state = State({"store": self.store, "semantic": self.semantic})
        self.enterContext(patch.object(app, "state", state))
        self.data = module((10, 1, 1, "Начало"))

    def post(self, data, *, origin=b"http://localhost", filename="Книга.sqlite3", **params):
        route = "module" if filename else "import"
        headers = [(b"host", b"localhost"), (b"origin", origin)]
        if filename:
            params["filename"] = filename
        else:
            headers.append((b"content-type", b"application/json"))
        scope = dict(type="http", method="POST", path="/api/bible/" + route, headers=headers,
                     scheme="http", query_string=urlencode(params).encode())
        parts = [data[:16], data[16:]]
        messages = []

        async def receive():
            return {"type": "http.request", "body": parts.pop(0), "more_body": bool(parts)}

        async def send(message):
            messages.append(message)

        asyncio.run(app(scope, receive, send))
        return messages[0]["status"], json.loads(messages[1]["body"])

    def test_import_and_confirmation_for_both_formats(self):
        zipped = archive({"a.sqlite3": self.data})
        self.assertEqual(self.post(zipped, filename="a.zip", translation="А"), (200, {"translation": "А", "count": 1}))
        other = module((10, 1, 2, "Далее"), description="А")
        payload = json.dumps(dict(translation="А", verses=[dict(reference="Бытие 1:2", text="Далее")])).encode()
        for data, name in ((other, "a.sqlite3"), (payload, None)):
            self.assertEqual(self.post(data, filename=name, replace=False), (200, {"translation": "А", "exists": True}))
        self.semantic.invalidate.assert_awaited_once()
        self.assertTrue(self.store.exact_verses("Бытие 1:1", "А"))
        self.assertEqual(self.post(other, replace=True)[0], 200)
        self.assertFalse(self.store.exact_verses("Бытие 1:1", "А"))
        self.assertTrue(self.store.exact_verses("Бытие 1:2", "А"))
        self.assertEqual(self.semantic.invalidate.await_count, 2)

    def test_access_size_and_invalid_content(self):
        self.assertEqual(self.post(self.data, origin=b"http://example.org")[0], 403)
        self.assertEqual(self.post(b"broken")[0], 400)
        with patch("backend.bible_import_api.MAX_FILE_SIZE", len(self.data) - 1):
            self.assertEqual(self.post(self.data)[0], 413)
        apply(self.store, "arm", value=True)
        self.assertEqual(self.post(self.data)[0], 409)
        self.assertEqual(self.store.translations(), [])
        self.semantic.invalidate.assert_not_awaited()

    def test_screens_enabled_during_upload(self):
        async def parse(*args):
            apply(self.store, "arm", value=True)
            return convert(self.data, "Книга.sqlite3")

        with patch("backend.bible_import_api.to_thread", parse):
            self.assertEqual(self.post(self.data)[0], 409)
        self.assertEqual(self.store.translations(), [])
        self.semantic.invalidate.assert_not_awaited()
