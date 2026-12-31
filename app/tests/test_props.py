"""Контракт библиотеки и показ поверх независимых выходов."""

import asyncio
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from uuid import uuid4

from pydantic import TypeAdapter, ValidationError

from backend.domain import Command, output_frame
from backend.prop_models import Prop, QR_COLLECTION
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

    def qr(self, **design):
        return dict(id=uuid4(), name="Перевод", blocks=[], collections=[QR_COLLECTION], targets=["audience"],
                    qr={"url":"https://example.org/translate/", "mode":"plain", **design})

    def test_qr_replaces_only_its_own_slide_and_preserves_held_frame(self):
        logo = self.add(["audience", "obs"])
        self.op("show", id=logo, collection=self.group)
        for surface in ("audience", "obs", "stage"):
            self.send("screen", surface=surface, value=True)
        self.send("publish", targets="program", slide_id="welcome")
        first, second = self.qr(), self.qr(position=5)
        for slide in [first, second]:
            self.op("save", prop=slide)
        self.assertFalse(self.store.state.prop_collections[-1].single)
        self.op("show", id=first["id"], collection=QR_COLLECTION)
        with self.assertRaises(InvalidCommand):
            self.op("show", id=second["id"], collection=QR_COLLECTION)
        with self.assertRaises(InvalidCommand):
            self.op("show", id=second["id"], collection=QR_COLLECTION, replace_qr=logo)
        self.send("freeze", targets=["audience"], value=True)
        self.op("show", id=second["id"], collection=QR_COLLECTION, replace_qr=first["id"])
        self.assertEqual([c.prop.id for c in self.cues("audience")], [logo, first["id"]])
        self.assertEqual([c.prop.id for c in self.cues("obs")], [logo])
        self.assertFalse(self.cues("stage"))
        self.send("black", targets=["audience"], value=True)
        self.assertFalse(self.cues("audience"))
        self.send("black", targets=["audience"], value=False)
        self.send("freeze", targets=["audience"], value=False)
        self.assertEqual([c.prop.id for c in self.cues("audience")], [logo, second["id"]])
        self.op("hide", id=second["id"])
        self.assertEqual([c.prop.id for c in self.cues("audience")], [logo])
        self.assertEqual(self.store.state.program.base_id, "welcome")
        self.store.close()
        self.store = Store(self.path)
        self.assertEqual(self.store.state.props[-1].qr.position, 5)

    def test_qr_keeps_its_destination_and_rejects_session_links(self):
        for url in ("https://example.org/?c=1/", "file:///demo/", "https://user@example.org/"):
            with self.assertRaises(ValidationError):
                Prop.model_validate(self.qr(url=url))
        for changes in ({"targets":["obs"]}, {"collections":[self.group]}, {"transition":"fade"}):
            with self.assertRaises(ValidationError):
                Prop.model_validate({**self.qr(), **changes})
        self.op("save", prop=self.qr())
        with self.assertRaises(InvalidCommand):
            self.op("collection", collection=dict(id=QR_COLLECTION, name="Слайды", single=True))
        with self.assertRaises(InvalidCommand):
            self.op("delete_collection", id=QR_COLLECTION)
        self.store.state.prop_collections[-1].single = True
        with self.assertRaises(InvalidCommand):
            self.op("show", id=self.store.state.props[-1].id, collection=QR_COLLECTION)

    def test_qr_ready_picture_is_required_and_never_overwrites_published_copy(self):
        slide = self.qr(mode="ready")
        with self.assertRaises(ValidationError):
            Prop.model_validate(slide)
        image = asyncio.run(self.store.media.import_stream("перевод.png", stream(PNG), len(PNG)))
        slide["blocks"] = [dict(id=uuid4(), source="image", x=0, y=0, width=1920, height=1080, size=30,
                                font="Segoe UI", color="#ffffff", bold=True, align="left", asset_id=image.id)]
        self.op("save", prop=slide)
        self.op("show", id=slide["id"], collection=QR_COLLECTION)
        old = self.store.state.props[0]
        self.op("save", prop={**slide, "name": "Изменение"}, previous=old)
        self.assertEqual(self.store.state.program.layers.props[0].prop.name, "Перевод")
        self.op("hide", id=slide["id"])
        (self.store.media.directory / image.id).unlink()
        with self.assertRaises(InvalidCommand):
            self.op("show", id=slide["id"], collection=QR_COLLECTION)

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
