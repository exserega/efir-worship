from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import TestCase
from uuid import uuid4

from pydantic import TypeAdapter, ValidationError

from backend.domain import Command, State, output_frame
from backend.store import Store
from backend.transitions import InvalidCommand

schema = TypeAdapter(Command)


class StageLayoutTest(TestCase):
    def setUp(self):
        tmp = TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.path = Path(tmp.name) / "screens.db"
        self.store = Store(self.path)
        self.addCleanup(lambda: self.store.close())
        self.a, self.b = uuid4(), uuid4()
        self.stage("create", screen=self.a, name="Вокал")
        self.stage("create", screen=self.b, name="Проповедь")
        self.layout = dict(id=uuid4(), name="Песня", background="#000000", blocks=[
            dict(id=uuid4(), source="current", x=0, y=0, width=1920, height=500,
                 size=90, font="Montserrat", align="center", color="#FFFFFF", bold=True),
        ])

    def send(self, action, **params):
        state = self.store.state
        self.store.apply(schema.validate_python(dict(
            action=action, id=uuid4(), epoch=state.epoch, revision=state.revision, **params,
        )))

    def stage(self, kind, **params):
        self.send("stage_edit", operation=dict(kind=kind, **params))

    def frame(self, screen=None):
        return output_frame(self.store.state, "stage", screen)

    def test_separate_assignments_persist_without_starting_output(self):
        self.stage("save", template=self.layout, apply=True, screen=self.a)
        self.stage("assign", template_id=self.layout["id"])
        self.stage("preset", screen=self.b, mode="timer", next_slide=False)
        self.send("publish", slide_id="verse-1", targets="program")
        self.send("screen", surface="audience", value=True)
        self.send("screen", surface="stage", value=True)
        original = output_frame(self.store.state, "audience")
        for key in (self.a, self.b):
            self.stage("switch", screen=key, value=True)
        self.assertEqual(self.frame(self.a).material, original.material)
        self.assertIsNone(self.frame(self.b).material)
        self.assertEqual(self.frame(self.a).next_slide.id, self.store.state.plan[3].id)
        update = {**self.layout, "name": "Изменён"}
        self.stage("save", template=update, previous=self.layout, apply=True, screen=self.a)
        self.assertEqual(self.frame().layers.template.name, "Песня")
        self.assertEqual(self.frame(self.a).layers.template.name, "Изменён")
        self.assertIsNone(self.frame(self.b).layers.template)
        self.assertEqual(output_frame(self.store.state, "audience").material, original.material)
        self.assertIsNone(output_frame(self.store.state, "audience").layers.template)
        with self.assertRaises(InvalidCommand):
            self.stage("save", template=update, previous=self.layout)
        with self.assertRaises(InvalidCommand):
            self.stage("delete", template_id=update["id"])
        self.store.close()
        self.store = Store(self.path)
        self.assertFalse(self.store.state.armed)
        self.assertEqual(self.store.state.stage_templates[0].name, "Изменён")
        self.assertEqual(self.frame(self.a).mode, "offline")
        self.send("screen", surface="audience", value=True)
        self.assertEqual(self.frame(self.a).mode, "offline")
        self.stage("switch", screen=self.a, value=True)
        self.assertEqual(self.frame(self.a).layers.template.name, "Изменён")

    def test_additional_stage_alone_freeze_black_clear_and_remove(self):
        self.stage("switch", screen=self.b, value=True)
        self.stage("save", template=self.layout, apply=True, screen=self.b)
        self.assertEqual(self.frame().mode, "offline")
        self.assertEqual(output_frame(self.store.state, "audience").mode, "offline")
        self.send("publish", slide_id="welcome", targets="program")
        self.send("freeze", targets=[], include_stages=True, value=True)
        self.send("publish", slide_id="verse-1", targets="program")
        self.assertEqual(self.frame(self.b).mode, "frozen")
        self.assertIsNotNone(self.frame(self.b).layers.clock_ms)
        self.assertEqual(self.frame(self.b).material.title, self.store.state.plan[0].title)
        self.send("black", targets=[], include_stages=True, value=True)
        self.assertEqual(self.frame(self.b).mode, "black")
        self.assertIsNone(self.frame(self.b).layers.template)
        self.send("black", targets=[], include_stages=True, value=False)
        self.send("freeze", targets=[], include_stages=True, value=False)
        self.send("clear", targets="program")
        self.assertTrue(self.frame(self.b).layers.hidden)
        self.send("publish", slide_id="welcome", targets="program")
        self.assertFalse(self.frame(self.b).layers.hidden)
        with self.assertRaises(InvalidCommand):
            self.stage("remove", screen=self.b)
        self.stage("switch", screen=self.b, value=False)
        self.stage("remove", screen=self.b)
        self.assertFalse(self.store.state.armed)
        self.assertEqual(self.frame(self.b).mode, "offline")
        self.stage("delete", template_id=self.layout["id"])

    def test_independent_timers_and_legacy_state(self):
        document = self.store.state.model_dump()
        del document["stages"], document["stage_templates"]
        self.assertEqual(State.model_validate(document).stages, [])
        timer = uuid4()
        self.send("save_timer", timer_id=timer, seconds=120, name="Служение")
        self.stage("timer", screen=self.a, timer_id=timer)
        self.stage("timer", screen=self.b, timer_id=None, follow_audience=True)
        for key in (self.a, self.b):
            self.stage("switch", screen=key, value=True)
        self.assertFalse(self.frame(self.b).layers.timers)
        self.send("route_timer", surface="audience", timer_id=timer)
        self.assertEqual(self.frame(self.b).layers.timers["stage"].id, timer)
        self.send("route_timer", surface="audience", timer_id=None)
        self.assertEqual(self.frame(self.a).layers.timers["stage"].id, timer)
        self.assertFalse(self.frame(self.b).layers.timers)
        self.send("timer_control", timer_id=timer, operation="delete")
        self.assertFalse(self.frame(self.a).layers.timers)

    def test_invalid_assignment_is_atomic_and_rectangles_are_bounded(self):
        with self.assertRaises(InvalidCommand):
            self.stage("save", template=self.layout, apply=True, screen=uuid4())
        self.assertFalse(self.store.state.stage_templates)
        self.layout["blocks"][0]["x"] = 1
        with self.assertRaises(ValidationError):
            self.stage("save", template=self.layout)
