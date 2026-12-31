"""Пакетная проверка оригиналов на временной базе."""
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import TestCase
from uuid import uuid4

from pydantic import TypeAdapter, ValidationError

from backend.domain import Command, Slide
from backend.presentation_versions import read_history
from backend.store import Store
from backend.transitions import InvalidCommand


class SongCareTests(TestCase):
    def setUp(self):
        tmp = TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.store = Store(Path(tmp.name) / "проверка.sqlite3")
        self.addCleanup(self.store.close)
        self.schema = TypeAdapter(Command)
        self.library_id = self.store.state.library_id
        self.deck = [Slide(id=str(i), kind="song", section="Куплет", title="Слова", text="Два  слова")
                     for i in range(2)]
        self.first = self.create("Первая")
        self.second = self.create("Вторая", add_to_plan=True)

    def send(self, action, **params):
        state = self.store.state
        cmd = self.schema.validate_python(dict(id=uuid4(), epoch=state.epoch, revision=state.revision,
                                              action=action, **params))
        updated, applied = self.store.apply(cmd)
        self.assertTrue(applied)
        self.assertFalse(self.store.apply(cmd)[1])
        return updated

    def create(self, title, add_to_plan=False):
        state = self.send("library", operation=dict(kind="create_presentation", title=title,
                                                    add_to_plan=add_to_plan))
        pid = state.library.presentation_id
        self.send("save_deck", presentation_id=pid, before=[], slides=self.deck)
        return pid

    def edit(self, pid):
        after = [s.model_copy(update={"text": "Два слова"}) for s in self.deck]
        return dict(presentation_id=pid, before=[s.model_dump() for s in self.deck], slides=after)

    def clean(self, *songs, library_id=None):
        return self.send("library", operation=dict(kind="clean_songs", songs=songs,
                                                   library_id=library_id or self.library_id))

    def history(self, pid):
        return read_history(self.store.db, self.library_id, pid)

    def test_active_including_mixed(self):
        from backend.song_care import from_archive
        self.send("library", operation=dict(kind="delete_presentation", id=self.first))
        title = self.deck[0].model_copy(update={"kind": "title"})
        self.store.library.create_presentation("Без песен", [title])
        mixed = self.store.library.create_presentation("Сборник", [title, self.deck[1]])
        self.store.db.commit()
        version = self.store.library.content_version
        result = from_archive(self.store.path, self.library_id, version)
        self.assertEqual(result.library_id, self.library_id)
        self.assertEqual(result.catalog_version, version)
        songs = {s.id: s.slides for s in result.songs}
        self.assertNotIn(self.first, songs)
        self.assertEqual(songs[mixed], [title, self.deck[1]])
        self.assertTrue(all(any(s.kind == "song" for s in deck) for deck in songs.values()))

    def test_versions_selection_live_and_replay(self):
        self.send("arm", value=True)
        self.send("screen", surface="audience", value=True)
        live = self.send("publish", targets="program", slide_id="0")
        updated = self.clean(self.edit(self.first), self.edit(self.second))
        self.assertEqual(updated.program, live.program)
        self.assertEqual(updated.outputs, live.outputs)
        self.assertEqual(updated.library.catalog_version, live.library.catalog_version + 1)
        for key in ("plan_id", "presentation_id", "item_id"):
            self.assertEqual(getattr(updated.library, key), getattr(live.library, key))
        self.assertEqual(updated.plan, self.edit(self.second)["slides"])
        for pid in (self.first, self.second):
            history = self.history(pid)
            self.assertEqual(history.previous, self.deck)
            self.assertEqual(history.current, updated.plan)
            self.assertEqual(len(history.versions), 2)

    def test_stale_before_rolls_back_batch(self):
        second = self.edit(self.second)
        second["before"][1]["label"] = "Поздняя правка"
        original = self.store.state
        history = self.history(self.first)
        with self.assertRaisesRegex(InvalidCommand, "Песня «Вторая» изменилась. Обновите проверку."):
            self.clean(self.edit(self.first), second)
        self.assertEqual(self.history(self.first), history)
        self.assertEqual(self.store.state, original)
        self.assertEqual(self.store.library.content_version, original.library.catalog_version)

    def test_closed_song_does_not_replace_open_one(self):
        before = self.store.state
        result = self.clean(self.edit(self.first))
        self.assertEqual(result.library.catalog_version, before.library.catalog_version + 1)
        self.assertEqual(result.library.item_id, before.library.item_id)
        self.assertEqual(result.library.presentation_id, self.second)
        self.assertEqual(result.plan, before.plan)
        self.assertEqual(self.history(self.first).current, self.edit(self.first)["slides"])

    def test_reject_invalid_batch(self):
        edit = self.edit(self.first)
        a, b = edit["slides"]
        for slides in ([b, a], [a], [a, a], [a, b.model_copy(update={"id": "3"})],
                       [s.model_copy(update={"hotkey": "A"}) for s in (a, b)]):
            with self.assertRaises(InvalidCommand):
                self.clean(dict(edit, slides=slides))
        with self.assertRaises(InvalidCommand):
            self.clean(edit, library_id="other")
        for count in (0, 51):
            with self.assertRaises(ValidationError):
                self.clean(*([edit] * count))
