"""Firestore без сети. Изменение текста влияет и на вставки в старых списках."""
from datetime import datetime
from unittest import TestCase
from unittest.mock import patch

from backend.catalog.agape import read_documents


class Collection:
    def __init__(self, *docs):
        self.docs = docs
        self.requests = []

    def select(self, fields):
        self.requests.append(fields)
        return self

    def where(self, **kwargs):
        return self

    def stream(self, **kwargs):
        return self.docs


class Doc:
    exists = True

    def __init__(self, key, **data):
        self.id = key
        self.data = data
        self.reference = self
        self.update_time = datetime(2026, 12, 1)

    def to_dict(self):
        return self.data

    def collection(self, name):
        return self.children


class Source:
    def __init__(self, **collections):
        self.collections = collections
        self.downloads = []

    def collection(self, name):
        return self.collections.get(name, Collection())

    def get_all(self, refs, **kwargs):
        self.downloads.append([ref.id for ref in refs])
        return refs


class ChangesTest(TestCase):
    def test_changes_and_full_reconciliation(self):
        a = Doc("a", name="Один", lyrics="Куплет:\nСтрока")
        b = Doc("b", name="Два", lyrics="Припев:\nСтарые слова")
        parent = Doc("p", type="shared", branchId="test", name="План")
        other = Doc("q", type="shared", branchId="other", name="Другой филиал")
        private = Doc("r", type="personal", branchId="test", name="Личный")
        first = Doc("a", order=0, attachedBlocks=[
            dict(sourceSongUuid="b", blockType="Припев", blockIndex=0)])
        parent.children = Collection(first, Doc("b", order=1))
        db = Source(songs_v2=Collection(a,b), setlists=Collection(parent,other,private))
        index = {}

        def read():
            result = read_documents(db, "test", lambda *args: args, index)
            self.assertEqual([item.id for item in result.lists], ["p"])
            return result

        with patch("backend.catalog.changes.time", return_value=100000):
            original = read()
            self.assertEqual(read(), original)
            self.assertEqual(db.downloads, [])
            self.assertEqual(len(parent.children.requests), 2)
            b.update_time = datetime(2026,12,2)
            b.data["lyrics"] = "Припев:\nНовый текст"
            c = Doc("c", name="Три", lyrics="Слова")
            db.collections["songs_v2"] = Collection(a,b,c)
            db.collections["events_v2"] = Collection(Doc("e", setlistId="p", title="Вечер"))
            result = read()
            self.assertEqual(db.downloads, [["b","c"]])
            self.assertTrue(next(s for s in result.songs if s.variant).text.endswith("Новый текст"))
            self.assertEqual(result.lists[0].events, ["Вечер"])
            self.assertEqual(len(parent.children.requests), 3)
            parent.update_time = datetime(2026,12,3)
            parent.data["isArchived"] = True
            first.data["order"] = 2
            updated = read().lists[0]
            self.assertTrue(updated.archived)
            self.assertEqual(updated.items[0].song, "b")
            self.assertEqual(len(parent.children.requests), 4)
        # Чужой клиент исправил вложенную позицию, не тронув родителя.
        parent.children = Collection(Doc("c", order=1))
        with patch("backend.catalog.changes.time", return_value=100001):
            self.assertEqual(read().lists[0].items[0].song, "c")
            parent.data.update(songCountVersion=1, songCount=2)
            with self.assertRaises(ValueError):
                read()
