"""«Дальше», «Назад» и «Вернуть как было» на временной базе."""

from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import TestCase
from unittest.mock import patch
from uuid import uuid4

from pydantic import TypeAdapter

from backend.domain import Command
from backend.stage_control import InvalidCommand
from backend.store import Conflict, Store

schema = TypeAdapter(Command)


class ShowStepTest(TestCase):
    def setUp(self):
        root = TemporaryDirectory()
        self.addCleanup(root.cleanup)
        self.path = Path(root.name) / "show.db"
        self.store = Store(self.path)
        self.addCleanup(lambda: self.store.close())
        self.now = 1_800_000_000_000
        clock = patch("backend.store.time_ns", side_effect=lambda: self.now * 1_000_000)
        clock.start()
        self.addCleanup(clock.stop)
        self.send("arm", value=True)

    @property
    def state(self):
        return self.store.state

    def build(self, action, **params):
        s = self.state
        return schema.validate_python(dict(id=uuid4(), epoch=s.epoch, revision=s.revision, action=action, **params))

    def send(self, action, **params):
        command = self.build(action, **params)
        self.store.apply(command)
        return command

    def take(self, slide):
        self.send("publish", targets="program", slide_id=slide)

    def shown(self):
        return self.state.program.base_id

    def add_song(self, title, *texts, disabled=()):
        self.send("library", operation=dict(kind="create_presentation", title=title, add_to_plan=True))
        active = self.state.library
        slides = [dict(id=f"{title}-{i}", section="Куплет", kind="song", title=title, text=text, disabled=i in disabled)
                  for i, text in enumerate(texts)]
        self.send("save_deck", presentation_id=active.presentation_id, before=self.state.plan, slides=slides)
        return active.item_id

    def open_item(self, item):
        row = next(i for i in self.state.library.items if i.id == item)
        self.send("library", operation=dict(kind="open_presentation", item_id=item, presentation_id=row.presentation_id))

    def verse(self, reference="Иоанна 3:16"):
        self.send("overlay", targets="program", material=dict(
            kind="scripture", title=reference, reference=reference, text="Ибо так возлюбил Бог мир"))

    def test_steps_inside_song_and_across_plan(self):
        first = self.state.library.item_id
        second = self.add_song("Вторая", "Раз", "Два", "Три", disabled=(0,))
        self.open_item(first)
        self.take("genesis")
        self.send("step")
        self.assertEqual(self.shown(), "closing")
        self.assertEqual(self.state.outputs["audience"].base_id, "closing")
        command = self.send("step", owner=uuid4())
        self.assertEqual((self.shown(), self.state.library.item_id), ("Вторая-1", second))
        revision = self.state.revision
        self.assertFalse(self.store.apply(command)[1])
        self.assertEqual((self.shown(), self.state.revision), ("Вторая-1", revision))
        self.send("step")
        with self.assertRaisesRegex(InvalidCommand, "последний"):
            self.send("step")
        self.assertEqual(self.shown(), "Вторая-2")
        self.send("step", direction=-1)
        self.send("step", direction=-1)
        self.assertEqual((self.shown(), self.state.library.item_id), ("closing", first))

    def test_step_follows_program_when_other_song_is_open(self):
        first = self.state.library.item_id
        self.take("welcome")
        self.add_song("Вторая", "Раз")
        self.assertNotEqual(self.state.library.item_id, first)
        self.send("step")
        self.assertEqual((self.shown(), self.state.library.item_id), ("prayer", first))

    def test_step_needs_shown_slide_and_fresh_revision(self):
        with self.assertRaisesRegex(InvalidCommand, "нет слайда"):
            self.send("step")
        self.take("welcome")
        stale = self.build("step")
        self.send("step")
        with self.assertRaises(Conflict):
            self.store.apply(stale)
        self.assertEqual(self.shown(), "prayer")

    def test_step_continues_after_slide_is_cleared(self):
        self.take("prayer")
        following = self.state.program.base_next
        self.send("clear_slide", targets="program")
        self.assertIsNone(self.shown())
        self.assertEqual((self.state.program.base_next, self.state.step_from.slide_id), (following, "prayer"))
        self.send("step")
        self.assertEqual((self.shown(), self.state.step_from), ("verse-1", None))
        self.send("clear_slide", targets="program")
        self.send("step", direction=-1)
        self.assertEqual(self.shown(), "prayer")
        self.send("clear", targets="program")
        self.assertIsNone(self.state.program.base_next)
        with self.assertRaisesRegex(InvalidCommand, "нет слайда"):
            self.send("step")

    def test_cleared_song_continues_from_other_open_song(self):
        song = self.add_song("Песня", "Раз", "Два")
        self.open_item(song)
        self.take("Песня-0")
        self.send("clear_slide", targets="program")
        self.open_item(self.state.library.items[0].id)
        self.send("step")
        self.assertEqual((self.shown(), self.state.library.item_id), ("Песня-1", song))

    def test_restore_swaps_last_two_pictures(self):
        with self.assertRaisesRegex(InvalidCommand, "нечего"):
            self.send("restore_show")
        self.take("verse-1")
        self.verse()
        self.assertEqual(self.state.restore, "Ты ведёшь нас сквозь тишину,")
        self.send("restore_show")
        self.assertIsNone(self.state.program.overlay)
        self.assertIsNone(self.state.outputs["obs"].overlay)
        self.assertEqual((self.shown(), self.state.restore), ("verse-1", "Иоанна 3:16"))
        self.send("restore_show")
        self.assertEqual(self.state.program.overlay.reference, "Иоанна 3:16")

    def test_restore_returns_everything_after_clear(self):
        self.take("chorus")
        self.send("show_note", layer="message", text="Родителей просят подойти")
        timer = uuid4()
        self.send("save_timer", timer_id=timer, name="Проповедь", seconds=600)
        self.send("route_timer", timer_id=timer, surface="stage")
        self.send("timer_control", timer_id=timer, operation="start")
        self.send("clear", targets="program")
        self.assertEqual(self.state.program.layers.timers, {})
        self.now += 5000
        self.send("adjust_timer", timer_id=timer, delta_seconds=60)
        self.send("restore_show")
        program = self.state.program
        self.assertEqual((program.base_id, program.layers.message), ("chorus", "Родителей просят подойти"))
        self.assertEqual(program.layers.timers["stage"], self.state.timers[0])
        self.assertEqual(self.state.outputs["stage"].base_id, "chorus")

    def test_restore_returns_plan_position_unless_operator_moved(self):
        first = self.state.library.item_id
        second = self.add_song("Вторая", "Раз", "Два")
        self.open_item(first)
        self.take("closing")
        self.send("step")
        self.send("restore_show")
        self.assertEqual((self.shown(), self.state.library.item_id), ("closing", first))
        self.send("restore_show")
        self.assertEqual((self.shown(), self.state.library.item_id), ("Вторая-0", second))
        third = self.add_song("Третья", "Раз")
        self.send("restore_show")
        self.assertEqual((self.shown(), self.state.library.item_id), ("closing", third))

    def test_quiet_commands_keep_restore_point_and_screens_reset_it(self):
        self.take("welcome")
        self.take("prayer")
        self.take("prayer")
        self.send("black", targets=["audience"], value=True)
        self.send("rename", title="Другое название")
        self.send("restore_show")
        self.assertEqual(self.shown(), "welcome")
        self.assertTrue(self.state.outputs["audience"].black)
        self.send("screen", surface="obs", value=False)
        self.assertEqual(self.state.restore, "")
        with self.assertRaisesRegex(InvalidCommand, "нечего"):
            self.send("restore_show")

    def test_frozen_output_keeps_held_picture(self):
        self.take("welcome")
        self.send("freeze", targets=["audience"], value=True)
        self.take("prayer")
        self.send("restore_show")
        audience = self.state.outputs["audience"]
        self.assertEqual((audience.frozen, audience.held_base_id, audience.base_id), (True, "welcome", "welcome"))

    def test_autoplay_does_not_move_restore_point(self):
        self.take("closing")
        self.send("publish", targets="program", slide_id="welcome", autoplay=dict(seconds=5))
        self.now += 5000
        self.assertTrue(self.store.advance_timed_layers(self.now))
        self.assertEqual(self.shown(), "prayer")
        self.send("restore_show")
        self.assertEqual(self.shown(), "closing")
        self.assertIsNone(self.state.advance_ms)

    def test_restart_forgets_restore_point(self):
        self.take("welcome")
        self.take("prayer")
        self.assertTrue(self.state.restore)
        self.store.close()
        self.store = Store(self.path)
        self.assertEqual(self.state.restore, "")
        with self.assertRaises(InvalidCommand):
            self.send("restore_show")
