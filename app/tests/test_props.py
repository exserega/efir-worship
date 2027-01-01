"""Контракт библиотеки и показ поверх независимых выходов."""

import asyncio
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from uuid import uuid4

from pydantic import TypeAdapter

from backend.domain import Command, output_frame
from backend.store import Store
from backend.transitions import InvalidCommand
from test_media import PNG, stream


class PropsTest(unittest.TestCase):
    def setUp(self):
        work = TemporaryDirectory()
        self.addCleanup(work.cleanup)
        self.path = Path(work.name) / "test.db"
        self.store = Store(self.path)
        self.addCleanup(lambda: self.store.close())
        self.group = self.store.state.prop_collections[0].id

    def send(self, action, **values):
        state = self.store.state
        cmd = TypeAdapter(Command).validate_python(dict(
            action=action, epoch=state.epoch, revision=state.revision, id=uuid4(), **values))
        self.store.apply(cmd)
        self.assertFalse(self.store.apply(cmd)[1])

    def op(self, kind, **values):
        self.send("prop_edit", operation=dict(kind=kind, **values))

    def add(self, targets, seconds=0, source="text", asset_id=None):
        block = dict(id=uuid4(), source=source, x=100, y=300, width=200, height=100, text="Титр",
                     size=70, font="Montserrat", color="#ffffff", bold=True, align="left", asset_id=asset_id)
        item = dict(id=uuid4(), name="Ведущий", blocks=[block], collections=[self.group],
                    targets=targets, seconds=seconds)
        self.op("save", prop=item)
        return item["id"]

    def cues(self, target):
        return output_frame(self.store.state, target).layers.props

    def test_independent_outputs_snapshots_and_clear(self):
        logo = self.add(["audience", "obs"])
        name = self.add(["obs"])
        for item in [logo, name]:
            self.op("show", id=item, collection=self.group)
        for target in ("audience", "stage", "obs"):
            self.send("screen", surface=target, value=True)
        for slide in ("welcome", "verse-1"):
            self.send("publish", targets="program", slide_id=slide)
        self.assertEqual([c.prop.id for c in self.cues("obs")], [logo, name])
        self.assertEqual([c.prop.id for c in self.cues("audience")], [logo])
        self.assertFalse(self.cues("stage") or self.cues("scripture"))
        old = self.store.state.props[0]
        self.op("save", prop={**old.model_dump(), "name": "Другой"}, previous=old)
        self.assertEqual(self.cues("obs")[0].prop.name, old.name)
        with self.assertRaises(InvalidCommand):
            self.op("delete", id=logo)
        self.send("freeze", targets=["obs"], value=True)
        self.op("hide", id=logo)
        self.assertEqual(len(self.cues("obs")), 2)
        self.assertFalse(self.cues("audience"))
        self.send("black", targets=["obs"], value=True)
        self.assertFalse(self.cues("obs"))
        self.send("black", targets=["obs"], value=False)
        self.send("freeze", targets=["obs"], value=False)
        self.assertEqual(self.cues("obs")[0].prop.id, name)
        self.send("show_prop", asset_id=None)
        self.assertFalse(self.cues("obs"))
        self.assertEqual(self.store.state.program.base_id, "verse-1")

    def test_collections_media_and_restart(self):
        with self.assertRaises(InvalidCommand):
            self.add(["obs"], source="image", asset_id=uuid4().hex)
        logo = asyncio.run(self.store.media.import_stream("лого.png", stream(PNG), len(PNG)))
        first = self.add(["audience"], source="image", asset_id=logo.id)
        second = self.add(["obs"])
        self.op("collection", collection=dict(id=self.group, name="Пение", single=True))
        for item in (first, second):
            self.op("show", id=item, collection=self.group)
        self.assertEqual([c.prop.id for c in self.store.state.program.layers.props], [second])
        group = uuid4()
        self.op("collection", collection=dict(id=group, name="Вечер"))
        old = self.store.state.props[1]
        self.op("save", previous=old, prop={**old.model_dump(), "collections":[group]})
        self.store.close()
        self.store = Store(self.path)
        self.assertFalse(self.store.state.armed)
        self.assertEqual(self.store.state.props[0].blocks[0].asset_id, logo.id)
        self.assertEqual(self.store.state.props[1].collections, [group])
        self.op("delete_collection", id=group)
        self.assertEqual(self.store.state.props[1].collections, [self.group])

    def test_deadline_pause_freeze_and_macro(self):
        item = self.add(["obs"], seconds=30)
        self.send("screen", surface="obs", value=True)
        self.op("show", id=item, collection=self.group)
        deadline = self.cues("obs")[0].ends_ms
        self.op("pause", id=item)
        self.assertFalse(self.store.advance_timed_layers(deadline+5000))
        self.op("resume", id=item)
        deadline = self.cues("obs")[0].ends_ms
        self.send("freeze", targets=["obs"], value=True)
        self.assertFalse(self.store.advance_timed_layers(deadline-1))
        self.assertTrue(self.store.advance_timed_layers(deadline))
        self.assertFalse(self.store.advance_timed_layers(deadline+1))
        self.assertTrue(self.cues("obs"))
        self.send("freeze", targets=["obs"], value=False)
        self.assertFalse(self.cues("obs"))
        self.op("show", id=item, collection=self.group)
        macro = uuid4()
        self.send("save_macro", macro=dict(id=macro, name="Очистка", layers=["prop"]))
        self.send("run_macro", macro_id=macro)
        self.assertFalse(self.cues("obs"))
