import asyncio
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import IsolatedAsyncioTestCase
from unittest.mock import AsyncMock, Mock

from pydantic import ValidationError

from backend.domain import Translation
from backend.semantic_api import SearchMatch, SemanticQuery
from backend.semantic_search import SearchUnavailable, SemanticSearch, suggestions
from backend.store import Store


class SemanticSearchTests(IsolatedAsyncioTestCase):
    def setUp(self):
        tmp = TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.path = Path(tmp.name) / "test.db"
        self.store = Store(self.path)
        self.addCleanup(self.store.close)
        for name in ("Первый", "Второй"):
            self.store.import_translation(Translation(translation=name, verses=[
                dict(reference=f"Иоанна 3:{i}", text=f"Текст {name} {i}") for i in (16, 17, 18)
            ]))
        self.model = SemanticSearch(self.path)
        self.before = self.store.state.model_dump()

    def tearDown(self):
        self.assertEqual(self.store.state.model_dump(), self.before)

    async def test_exact_missing_and_cancel_bypass_the_model(self):
        self.model.references = AsyncMock()
        exact = await suggestions(self.store, self.model, "Иоанна 3:16", "Второй")
        match = SearchMatch.model_validate(exact[0])
        self.assertEqual((match.evidence, match.verses[0].text), ("exact", "Текст Второй 16"))
        for text in ("Иоанна 3:19", "отмена"):
            self.assertEqual(await suggestions(self.store, self.model, text, None), [])
        self.model.references.assert_not_awaited()

    async def test_result_uses_only_texts_from_selected_translation(self):
        self.model.references = AsyncMock(return_value=["Иоанна 3:17", "Иоанна 3:16", "Иоанна 3:18"])
        phrase = "Что сказано о любви Бога к людям"
        rows = await suggestions(self.store, self.model, phrase, "Первый")
        self.model.references.assert_awaited_once_with(phrase, "Первый")
        matches = [SearchMatch.model_validate(row) for row in rows]
        self.assertEqual([m.reference for m in matches], self.model.references.return_value)
        self.assertTrue(all(len(m.verses) == 1 and m.evidence == "semantic" for m in matches))
        all_versions = await suggestions(self.store, self.model, phrase, None)
        self.assertEqual([v["translation"] for v in all_versions[0]["verses"]], ["Второй", "Первый"])
        with self.assertRaises(SearchUnavailable):
            await suggestions(self.store, self.model, phrase, "Неизвестный")

    async def test_absent_runtime_and_invalid_input(self):
        self.model.python = self.path.parent / "missing"
        with self.assertRaises(SearchUnavailable):
            await suggestions(self.store, self.model, "О любви к людям", None)
        for text in ("   ", "я" * 1601):
            with self.assertRaises(ValidationError):
                SemanticQuery(text=text)
        self.assertEqual(self.store.search("Иоанна 3:16")[0]["reference"], "Иоанна 3:16")

    async def test_broken_pipe_or_stale_index_allows_a_clean_retry(self):
        def worker():
            child = Mock(returncode=None)
            child.wait = AsyncMock()
            child.stdin.drain = AsyncMock()
            child.stdout.readline = AsyncMock()
            return child

        first, second, third = worker(), worker(), worker()
        self.model._start = AsyncMock(side_effect=[first, second, third])
        first.stdout.readline.return_value = b""
        second.stdout.readline.return_value = b'{"error":"index"}'
        third.stdout.readline.return_value = b'{"refs":[]}'
        for child in (first, second):
            with self.assertRaises(SearchUnavailable):
                await self.model.references("поиск", None)
            child.kill.assert_called_once()
        self.assertEqual(await self.model.references("поиск", None), [])
        await self.model.invalidate()
        third.kill.assert_called_once()

    async def test_import_while_searching_discards_stale_reply(self):
        child = Mock(returncode=None)
        child.wait = AsyncMock()
        child.stdin.drain = AsyncMock()
        child.stdout = asyncio.StreamReader()
        self.model.worker = child
        task = asyncio.create_task(self.model.references("фраза", None))
        await asyncio.sleep(0)
        with self.assertRaises(SearchUnavailable):
            await self.model.references("вторая фраза", None)
        invalidation = asyncio.create_task(self.model.invalidate())
        await asyncio.sleep(0)
        child.stdout.feed_data(b'{"refs":[]}\n')
        with self.assertRaises(SearchUnavailable):
            await task
        await invalidation
        self.assertIsNone(self.model.worker)
