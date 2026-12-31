"""Каталог с сервера Agape без сети. Ответ проверяется целиком до сохранения."""
from copy import deepcopy
import json
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import TestCase
from unittest.mock import patch

from backend.catalog import server
from backend.catalog.agape import fetch

ANSWER = {
    "format": 1, "branch": "test",
    "songs": [
        {"id": "a", "name": "Один", "defaultKey": "D", "phrasesV1": None,
         "lyrics": [{"lyrics": "Куплет:"}, {"lyrics": "Строка", "chords": "D G"}]},
        {"id": "b", "name": "Два", "defaultKey": "G", "phrasesV1": None, "lyrics": "Припев:\nСвет"},
    ],
    "lists": [{"id": "p", "name": "Воскресенье", "archived": False, "updatedAt": "2026-12-23T17:35:43+00:00",
               "items": [
                   {"id": "second", "songUuid": "b", "key": "A", "attachedBlocks": []},
                   {"id": "a", "songUuid": "a", "key": None, "attachedBlocks": [
                       {"id": "x", "sourceSongUuid": "b", "sourceSongName": "Два", "blockType": "Припев",
                        "blockIndex": 0, "sourceKey": "G"}]}]}],
    "events": [{"setlistId": "p", "title": "Служение", "date": "2026-12-27T05:00:00Z"}],
}
PROFILE = {"type": "agape_server", "project_id": "example", "url": "https://agape.example/v1/catalog", "token": "k" * 43}


class Response:
    def __init__(self, status, body):
        self.status, self.body = status, body

    def read(self, size):
        return self.body[:size]


class AgapeServerTest(TestCase):
    def fetch(self, answer, status=200, **changes):
        with TemporaryDirectory() as directory, patch.object(server, "HTTPSConnection") as connection:
            path = Path(directory) / "agape.json"
            path.write_text(json.dumps(PROFILE | changes), encoding="utf-8")
            connection.return_value.getresponse.return_value = Response(status, json.dumps(answer).encode())
            self.connection = connection
            return fetch(path, "test", "example", None, {})

    def test_lists_keep_ids_order_events_and_inserts(self):
        result = self.fetch(ANSWER)
        plan, = result.lists
        self.assertEqual([item.position_id for item in plan.items], ["second", "a"])
        self.assertEqual([item.key for item in plan.items], ["A", ""])
        self.assertEqual(plan.events, ["Служение · 2026-12-27"])
        self.assertEqual(plan.items[1].original_song, "a")
        mixed = next(song for song in result.songs if song.id == plan.items[1].song)
        self.assertTrue(mixed.variant)
        self.assertTrue(mixed.text.endswith("Свет"))
        request = self.connection.return_value.request.call_args
        self.assertEqual(request.args, ("GET", "/v1/catalog"))
        self.assertEqual(request.kwargs["headers"], {"Authorization": "Bearer " + PROFILE["token"]})

    def test_bad_answers_are_rejected(self):
        for change in ({"branch": "other"}, {"format": 2}, {"songs": []}):
            with self.subTest(change), self.assertRaises(ValueError):
                self.fetch(deepcopy(ANSWER) | change)
        with self.assertRaises(ValueError):
            self.fetch(ANSWER, status=401)

    def test_key_is_sent_only_over_https_for_expected_project(self):
        for change in ({"url": "http://agape.example/v1/catalog"}, {"token": "x\r\nHost: other"},
                       {"project_id": "other"}):
            with self.subTest(change), self.assertRaises(ValueError):
                self.fetch(ANSWER, **change)
            self.connection.assert_not_called()
