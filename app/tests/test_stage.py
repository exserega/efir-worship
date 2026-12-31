from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import TestCase
from uuid import uuid4

from pydantic import TypeAdapter, ValidationError

from backend.domain import Command, State, output_frame
from backend.store import Store
from backend.transitions import InvalidCommand


schema = TypeAdapter(Command)


class StageTest(TestCase):
    def setUp(self):
        root = TemporaryDirectory()
        self.addCleanup(root.cleanup)
        self.store = Store(Path(root.name) / "stage.db")
        self.addCleanup(self.store.close)
        self.send("publish", targets="program", slide_id=self.store.state.plan[0].id)
        for screen in ("audience", "stage", "obs"):
            self.send("screen", surface=screen, value=True)

    def send(self, action, **fields):
        state = self.store.state
        self.store.apply(schema.validate_python(dict(
            action=action, epoch=state.epoch, revision=state.revision, id=uuid4(), **fields,
        )))

    def frame(self, screen="stage"):
        return output_frame(self.store.state, screen)

    def test_stage_mode_never_reformats_led_or_obs_and_freezes(self):
        other = {name: self.frame(name).model_dump(exclude={"revision"}) for name in ("audience", "obs")}
        self.send("stage_layout", mode="lyrics", next_slide=True)
        self.assertEqual(self.frame().next_slide, self.store.state.plan[1])
        self.assertEqual(self.frame().layers.stage_mode, "lyrics")
        self.send("freeze", targets=["stage"], value=True)
        self.send("stage_layout", mode="timer", next_slide=False)
        self.assertEqual(self.frame().layers.stage_mode, "lyrics")
        self.assertIsNotNone(self.frame().material)
        self.send("freeze", targets=["stage"], value=False)
        self.assertIsNone(self.frame().material)
        self.assertIsNone(self.frame().next_slide)
        self.send("stage_layout", mode="slides", next_slide=True)
        self.assertEqual(self.frame().material, self.frame("audience").material)
        self.assertIsNone(self.frame().next_slide)
        for name, expected in other.items():
            self.assertEqual(expected, self.frame(name).model_dump(exclude={"revision"}))
        self.send("screen", surface="stage", value=False)
        self.send("screen", surface="stage", value=True)
        self.assertEqual(self.frame().layers.stage_mode, "slides")
        with self.assertRaises(ValidationError):
            self.send("stage_layout", mode="unknown", next_slide=True)

    def test_edit_timer_preserves_order_and_routing_and_rename_preserves_deadline(self):
        first, second = uuid4(), uuid4()
        for key in (first, second):
            self.send("save_timer", timer_id=key, name="Служение", seconds=300)
        self.send("route_timer", surface="stage", timer_id=first)
        self.send("timer_control", timer_id=first, operation="start")
        deadline = self.frame().layers.timers["stage"].ends_at_ms
        self.send("save_timer", timer_id=first, name="Проповедь", seconds=300)
        self.assertIsNotNone(deadline)
        self.assertEqual(self.frame().layers.timers["stage"].ends_at_ms, deadline)
        self.send("save_timer", timer_id=first, name="Полночь", seconds=300, time_of_day=0)
        updated = self.frame().layers.timers["stage"]
        self.assertEqual((updated.time_of_day, updated.name, updated.ends_at_ms), (0, "Полночь", None))
        self.assertEqual([t.id for t in self.store.state.timers], [first, second])
        self.assertFalse(self.frame("audience").layers.timers)

    def test_follow_timer_and_clear_preserve_config_not_content(self):
        a, b = uuid4(), uuid4()
        for key in (a, b):
            self.send("save_timer", timer_id=key, name="Таймер", seconds=10)
        self.send("route_timer", surface="stage", follow_audience=True, timer_id=None)
        for key in (a, b):
            self.send("route_timer", surface="audience", timer_id=key)
            self.assertEqual(self.frame().layers.timers["stage"].id, key)
        self.send("route_timer", surface="stage", timer_id=a)
        self.assertEqual(self.frame("audience").layers.timers["audience"].id, b)
        self.send("route_timer", surface="audience", timer_id=None)
        self.assertEqual(self.frame().layers.timers["stage"].id, a)
        with self.assertRaises(InvalidCommand):
            self.send("route_timer", surface="obs", timer_id=None, follow_audience=True)
        self.send("stage_layout", mode="lyrics", next_slide=True)
        self.send("show_note", layer="stage_note", text="Ещё раз")
        self.send("show_note", layer="message", text="Объявление")
        self.send("clear", targets="program")
        for screen in ("stage", "audience", "obs"):
            frame = self.frame(screen)
            self.assertEqual(frame.mode, "live")
            self.assertFalse(frame.material or frame.next_slide or frame.layers.timers)
            self.assertFalse(frame.layers.stage_note or frame.layers.message)
        self.assertEqual(self.frame().layers.stage_mode, "lyrics")
        self.assertEqual(len(self.store.state.timers), 2)

    def test_existing_document_and_layout_command(self):
        data = self.store.state.model_dump()
        for layer in (data["program"]["layers"], data["outputs"]["stage"]["layers"]):
            del layer["stage_mode"], layer["follow_audience_timer"]
        self.assertEqual(State.model_validate(data).program.layers.stage_mode, "standard")
        self.send("stage_layout", next_slide=False)
        self.assertIsNone(self.frame().next_slide)
