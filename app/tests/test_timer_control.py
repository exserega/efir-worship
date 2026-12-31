from contextlib import closing
from datetime import datetime
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import TestCase
from unittest.mock import patch
from uuid import uuid4

from pydantic import TypeAdapter, ValidationError

from backend.domain import Command, State, output_frame
from backend.stage_control import InvalidCommand
from backend.store import Conflict, Store

schema = TypeAdapter(Command)


class TimerTest(TestCase):
    def setUp(self):
        root = TemporaryDirectory()
        self.addCleanup(root.cleanup)
        self.path = Path(root.name) / "timers.db"
        self.store = Store(self.path)
        self.addCleanup(self.store.close)
        self.key = uuid4()
        self.now = 1_800_000_000_000
        self.send("save_timer", name="Таймер", seconds=60)
        self.send("timer_control", operation="start")

    def command(self, action, **params):
        state = self.store.state
        return schema.validate_python(dict(id=uuid4(), epoch=state.epoch, revision=state.revision,
                                           action=action, **params))

    def send(self, action, **params):
        if action in ("save_timer", "timer_control", "adjust_timer", "set_timer_remaining"):
            params["timer_id"] = self.key
        command = self.command(action, **params)
        with patch("backend.store.time_ns", return_value=self.now * 1_000_000):
            self.store.apply(command)
        return command

    @property
    def timer(self):
        return self.store.state.timers[0]

    def test_running_relative_adjustment_and_retries(self):
        end = self.timer.ends_at_ms
        self.now += 12_345
        stale = self.command("adjust_timer", timer_id=self.key, delta_seconds=15)
        sent = self.send("adjust_timer", delta_seconds=15)
        self.assertEqual(self.timer.ends_at_ms, end + 15_000)
        self.assertFalse(self.store.apply(sent)[1])
        with self.assertRaises(Conflict):
            self.store.apply(sent.model_copy(update={"delta_seconds": 12}))
        with self.assertRaises(Conflict):
            self.store.apply(stale)
        self.send("adjust_timer", delta_seconds=-7)
        self.assertEqual(self.timer.ends_at_ms, end + 8_000)
        self.send("timer_control", operation="pause")
        self.assertEqual(self.timer.remaining_ms, 55_655)
        with self.assertRaises(InvalidCommand):
            self.send("adjust_timer", delta_seconds=15)
        self.send("timer_control", operation="start")
        self.send("adjust_timer", delta_seconds=-999)
        self.assertEqual(self.timer.ends_at_ms, self.now)
        with self.assertRaises(InvalidCommand):
            self.send("adjust_timer", delta_seconds=15)
        self.send("timer_control", operation="reset")
        self.assertEqual((self.timer.remaining_ms, self.timer.ends_at_ms), (60_000, None))

    def test_clear_only_timer_layer_on_every_screen(self):
        for surface in ("stage", "audience", "obs"):
            self.send("screen", surface=surface, value=True)
        self.send("publish", targets="program", slide_id="welcome")
        self.send("show_note", layer="message", text="Начало в 11:00")
        self.send("route_timer", surface="stage", timer_id=None, follow_audience=True)
        self.send("route_timer", surface="audience", timer_id=self.key)
        self.send("route_timer", surface="obs", timer_id=self.key)
        extra = uuid4()
        self.send("stage_edit", operation=dict(kind="create", screen=extra, name="Вокал"))
        self.send("stage_edit", operation=dict(kind="timer", screen=extra, timer_id=self.key))
        self.send("freeze", targets=["obs"], value=True)
        before = self.store.state.model_copy(deep=True)
        command = self.send("clear_timers")
        current = self.store.state
        self.assertEqual(current.revision, before.revision + 1)
        self.assertEqual(current.timers, before.timers)
        self.assertEqual(output_frame(current, "obs").layers, output_frame(before, "obs").layers)
        for output in (current.program, *current.outputs.values(), current.stages[0].output):
            self.assertFalse(output.layers.timers)
        self.assertEqual(current.program.base, before.program.base)
        self.assertEqual(current.program.layers.message, before.program.layers.message)
        self.send("freeze", targets=["obs"], value=False)
        self.assertNotIn("obs", output_frame(self.store.state, "obs").layers.timers)
        self.send("route_timer", surface="audience", timer_id=self.key)
        self.assertFalse(self.store.apply(command)[1])
        self.assertEqual(self.store.state.program.layers.timers["stage"], self.timer)
        with self.assertRaises(Conflict):
            self.store.apply(command.model_copy(update={"id": uuid4()}))

    def test_seek_preserves_duration_pause_and_running_state(self):
        self.send("timer_control", operation="reset")
        self.send("set_timer_remaining", remaining_seconds=20)
        self.assertEqual((self.timer.seconds, self.timer.remaining_ms), (60, 20_000))
        self.assertIsNone(self.timer.ends_at_ms)
        self.assertIsNone(self.timer.paused_deadline_ms)
        self.send("timer_control", operation="start")
        self.assertEqual(self.timer.ends_at_ms, self.now + 20_000)
        self.now += 2_333
        stale = self.command("set_timer_remaining", timer_id=self.key, remaining_seconds=30)
        sent = self.send("set_timer_remaining", remaining_seconds=75)
        end = self.now + 75_000
        self.now += 1_000
        self.assertFalse(self.store.apply(sent)[1])
        with self.assertRaises(Conflict):
            self.store.apply(stale)
        with self.assertRaises(Conflict):
            self.store.apply(sent.model_copy(update={"remaining_seconds": 42}))
        self.assertEqual(self.timer.ends_at_ms, end)
        self.send("timer_control", operation="pause")
        self.send("set_timer_remaining", remaining_seconds=42)
        self.assertEqual(self.timer.remaining_ms, 42_000)
        self.assertIsNone(self.timer.ends_at_ms)
        self.assertIsNotNone(self.timer.paused_deadline_ms)
        self.now += 7_000
        self.send("timer_control", operation="start")
        self.assertEqual(self.timer.ends_at_ms, self.now + 42_000)
        self.send("set_timer_remaining", remaining_seconds=0)
        self.assertEqual(self.timer.ends_at_ms, self.now)
        self.send("set_timer_remaining", remaining_seconds=86400)
        self.assertIsNone(self.timer.ends_at_ms)
        self.assertEqual(self.timer.remaining_ms, 86_400_000)
        self.send("timer_control", operation="reset")
        self.assertEqual((self.timer.remaining_ms, self.timer.ends_at_ms), (60_000, None))

    def test_seek_validates_duration_and_rejects_clock(self):
        for value in (-1, 86401, True, 1.5, "12"):
            with self.assertRaises(ValidationError):
                self.send("set_timer_remaining", remaining_seconds=value)
        self.send("save_timer", name="К полуночи", seconds=60, time_of_day=0)
        self.send("timer_control", operation="start")
        before = self.store.state.model_copy(deep=True)
        with self.assertRaises(InvalidCommand):
            self.send("set_timer_remaining", remaining_seconds=90)
        self.assertEqual(self.store.state, before)

    def test_route_follow_and_hold(self):
        for surface in ("stage", "audience", "obs"):
            self.send("screen", surface=surface, value=True)
        self.send("route_timer", surface="stage", timer_id=None, follow_audience=True)
        self.send("route_timer", surface="audience", timer_id=self.key)
        self.send("route_timer", surface="obs", timer_id=self.key)
        self.send("freeze", targets=["obs"], value=True)
        held = output_frame(self.store.state, "obs").layers
        self.send("set_timer_remaining", remaining_seconds=31)
        for surface in ("stage", "audience"):
            timer = output_frame(self.store.state, surface).layers.timers[surface]
            self.assertEqual(timer.ends_at_ms, self.now + 31_000)
        self.assertEqual(output_frame(self.store.state, "obs").layers, held)
        self.send("adjust_timer", delta_seconds=22)
        end = self.timer.ends_at_ms
        self.send("save_timer", seconds=60, name="Песня", style=dict(position="bottom-left", background=True, size=7))
        for surface in ("stage", "audience"):
            timer = output_frame(self.store.state, surface).layers.timers[surface]
            self.assertEqual(timer.ends_at_ms, end)
            self.assertEqual((timer.style.position, timer.style.background, timer.style.size), ("bottom-left", True, 7))
        self.assertEqual(output_frame(self.store.state, "obs").layers, held)
        self.send("freeze", targets=["obs"], value=False)
        self.assertEqual(output_frame(self.store.state, "obs").layers.timers["obs"], self.timer)
        self.send("save_timer", seconds=60, name="Новое имя")
        self.assertEqual(self.timer.style.position, "bottom-left")
        self.store.close()
        with closing(Store(self.path)) as reopened:
            self.assertEqual(reopened.state.timers[0].style.position, "bottom-left")

    def test_free_position_keeps_deadline_and_survives_restart(self):
        self.send("screen", surface="audience", value=True)
        self.send("route_timer", surface="audience", timer_id=self.key)
        end = self.timer.ends_at_ms
        point = {"x": 100, "y": 23.5}
        self.send("save_timer", seconds=60, name="Таймер", style={"offset": point, "size": 6.4})
        live = output_frame(self.store.state, "audience").layers.timers["audience"]
        self.assertEqual(live.ends_at_ms, end)
        self.assertEqual(live.style.offset.model_dump(), point)
        self.send("save_timer", seconds=60, name="Другое имя")
        self.store.close()
        with closing(Store(self.path)) as reopened:
            self.assertEqual(reopened.state.timers[0].style.offset.model_dump(), point)
            self.assertEqual(reopened.state.timers[0].style.size, 6.4)

    def test_position_requires_two_valid_percentages(self):
        self.assertNotIn("offset", self.timer.style.model_dump())
        for point in ({"x": 0}, {"x": -1, "y": 0}, {"x": 0, "y": 101}, {"x": True, "y": 2}):
            with self.assertRaises(ValidationError):
                self.send("save_timer", name="Таймер", seconds=60, style={"offset": point, "size": 6.4})

    def test_clock_and_reset(self):
        self.send("save_timer", name="К полуночи", seconds=60, time_of_day=0)
        self.send("timer_control", operation="start")
        end = self.timer.ends_at_ms
        self.send("adjust_timer", delta_seconds=45)
        self.send("timer_control", operation="pause")
        self.now += 5000
        self.send("timer_control", operation="start")
        self.assertEqual(self.timer.ends_at_ms, end + 45_000)
        self.send("timer_control", operation="reset")
        self.send("timer_control", operation="start")
        self.assertEqual(self.timer.ends_at_ms, end)

    def test_late_start_is_finished_and_long_past_waits_for_tomorrow(self):
        local = datetime.fromtimestamp(self.now / 1000)
        passed = local.hour * 3600 + local.minute * 60 + local.second
        for late, tomorrow in ((30, False), (7200, True)):
            self.send("save_timer", name="Начало", seconds=60, time_of_day=(passed - late) % 86400)
            self.send("timer_control", operation="start")
            expected = self.now - late * 1000 + (86_400_000 if tomorrow else 0)
            self.assertAlmostEqual(self.timer.ends_at_ms, expected, delta=1100)
            self.send("timer_control", operation="reset")

    def test_legacy_state_and_limits(self):
        old = self.store.state.model_dump()
        old["timers"][0].pop("style", None)
        style = State.model_validate(old).timers[0].style
        self.assertEqual((style.position, style.background, style.size), ("top-right", False, 4))
        for invalid in (0, 1000, -1000, 1.5, True):
            with self.assertRaises(ValidationError):
                self.send("adjust_timer", delta_seconds=invalid)
        for invalid in ({"position": "far"}, {"size": 1}, {"size": 11}):
            with self.assertRaises(ValidationError):
                self.send("save_timer", name="Таймер", seconds=60, style=invalid)
