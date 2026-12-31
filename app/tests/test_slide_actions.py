"""Отдельные проверки привязок, журнала и автоматического показа слайдов."""

from contextlib import closing
import sqlite3
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import TestCase
from unittest.mock import patch
from uuid import uuid4

from pydantic import TypeAdapter, ValidationError

from backend.domain import Command, Slide, output_frame
from backend.stage_control import InvalidCommand
from backend.store import Conflict, Store

schema = TypeAdapter(Command)


class SlideActionsTest(TestCase):
    def setUp(self):
        root = TemporaryDirectory()
        self.addCleanup(root.cleanup)
        self.path = Path(root.name) / "slides.db"
        self.store = Store(self.path)
        self.addCleanup(self.store.close)
        self.now = 1_800_000_000_000
        clock = patch("backend.store.time_ns", side_effect=lambda: self.now * 1_000_000)
        clock.start()
        self.addCleanup(clock.stop)
        self.send("arm", value=True)

    def send(self, action, **params):
        s = self.store.state
        cmd = schema.validate_python(dict(id=uuid4(), epoch=s.epoch, revision=s.revision, action=action, **params))
        self.store.apply(cmd)
        return cmd

    def bind(self, **changes):
        state = self.store.state
        slides = [s.model_dump() for s in state.plan]
        for key, update in changes.items():
            next(s for s in slides if s["id"] == key).update(update)
        return self.send("save_deck", presentation_id=state.library.presentation_id, before=state.plan, slides=slides)

    def take(self, slide="welcome", targets="program"):
        return self.send("publish", targets=targets, slide_id=slide, owner=uuid4())

    def test_ticker_from_current_slide_preserves_snapshot_across_takes(self):
        self.take()
        original = self.store.state.program.base.text
        self.bind(welcome={"text": "Новая версия", "view": {"ticker": {"speed": 170}}})
        self.assertIsNone(self.store.state.program.layers.slide_ticker)
        start = dict(slide_id="welcome", presentation_id=self.store.state.library.presentation_id)
        self.send("start_slide_ticker", **start)
        cue = self.store.state.program.layers.slide_ticker
        self.assertEqual((cue.text, cue.speed), (original, 170))
        self.assertIsNone(output_frame(self.store.state, "stage").layers.slide_ticker)
        self.now += 3000
        self.take("verse-1")
        self.assertEqual(output_frame(self.store.state, "audience").layers.slide_ticker, cue)
        with self.assertRaises(InvalidCommand):
            self.send("start_slide_ticker", **start)
        self.send("freeze", targets=["audience"], value=True)
        self.send("stop_slide_ticker", targets="program")
        self.assertEqual(self.store.state.program.base_id, "verse-1")
        self.assertIsNone(output_frame(self.store.state, "obs").layers.slide_ticker)
        self.assertEqual(output_frame(self.store.state, "audience").layers.slide_ticker, cue)
        self.send("freeze", targets=["audience"], value=False)
        self.take()
        self.assertEqual(self.store.state.program.layers.slide_ticker.text, "Новая версия")
        self.send("clear_slide", targets="program")
        self.assertIsNone(self.store.state.program.layers.slide_ticker)
        self.take()
        self.take("verse-1")
        self.bind(welcome={"view": {}})
        self.take()
        self.assertIsNone(self.store.state.program.layers.slide_ticker)

    def test_ticker_isolated_by_destination_and_duration(self):
        self.bind(welcome={"view": {"ticker": {"keep": False}, "destination": "obs"}})
        self.take()
        self.assertIsNone(output_frame(self.store.state, "audience").layers.slide_ticker)
        self.assertIsNotNone(output_frame(self.store.state, "obs").layers.slide_ticker)
        self.take("verse-1")
        self.assertIsNone(output_frame(self.store.state, "obs").layers.slide_ticker)

    def test_multiple_actions_run_only_once_on_take(self):
        timer, macro = uuid4(), uuid4()
        self.send("save_timer", timer_id=timer, seconds=60, name="Молитва")
        self.send("save_macro", macro=dict(id=macro, name="Убрать", layers=["message", "slide"]))
        self.take("chorus")
        self.send("show_note", layer="message", text="До")
        before = self.store.state.program
        self.bind(welcome=dict(hotkey="D", label="Повтор", actions=dict(timer=timer, operation="restart",
                  macro=macro, stage="lyrics", message="После", stage_note="Начать", audio="audio/set", delay=5)))
        self.assertEqual(before, self.store.state.program)
        self.take(targets=["obs"])
        self.assertEqual(before, self.store.state.program)
        self.assertIsNone(self.store.state.timers[0].ends_at_ms)
        cmd = self.take()
        s = self.store.state
        self.assertEqual(s.timers[0].ends_at_ms, self.now + 60_000)
        self.assertEqual(s.advance_ms, self.now + 5000)
        self.assertEqual(s.program.base_id, "welcome")
        self.assertEqual(s.slide_audio.owner, cmd.owner)
        self.assertEqual(s.outputs["stage"].layers.stage_mode, "lyrics")
        self.assertEqual(output_frame(s, "audience").layers.message, "После")
        self.assertEqual(output_frame(s, "stage").layers.stage_note, "Начать")
        self.now += 500
        self.assertFalse(self.store.apply(cmd)[1])
        self.assertEqual(s.revision, self.store.state.revision)
        with self.assertRaises(Conflict):
            self.store.apply(cmd.model_copy(update={"slide_id": "prayer"}))

    def test_autoplay_loops_only_current_deck_and_manual_take_stops_it(self):
        slides = self.store.state.plan
        self.bind(**{s.id: dict(disabled=True) for s in slides[1:-1]})
        first, last = slides[0].id, slides[-1].id
        options = dict(seconds=2, loop=True)
        self.send("publish", targets="program", slide_id=first, autoplay=options)
        self.assertEqual(self.store.state.advance_ms, self.now + 2000)
        for expected in [last, first, last]:
            self.now += 2000
            self.assertTrue(self.store.advance_timed_layers(self.now))
            self.assertEqual(self.store.state.program.base_id, expected)
        self.take(first)
        self.assertIsNone(self.store.state.autoplay)
        self.assertFalse(self.store.advance_timed_layers(self.now + 3000))
        self.send("publish", targets="program", slide_id=first, autoplay=dict(seconds=1))
        self.now += 1000
        self.assertTrue(self.store.advance_timed_layers(self.now))
        self.assertEqual(self.store.state.program.base_id, last)
        self.assertIsNone(self.store.state.advance_ms)
        self.assertIsNone(self.store.state.autoplay)
        with self.assertRaises(ValidationError):
            self.send("publish", targets="program", slide_id=first, autoplay=dict(seconds=0))

    def test_autoplay_stays_in_deck_with_following_song_and_runs_audio_cue(self):
        current = self.store.state.library
        self.send("library", operation=dict(kind="create_presentation", title="Другая песня", add_to_plan=True))
        self.send("add", section="Куплет", material=dict(kind="song", title="Другая песня", text="Новая строка"))
        other = self.store.state.plan[0].id
        self.send("library", operation=dict(kind="open_presentation", item_id=current.item_id,
                                            presentation_id=current.presentation_id))
        first, previous, last = (self.store.state.plan[i].id for i in (0, -2, -1))
        self.bind(**{last: dict(actions=dict(delay=30, audio="stop"))})
        for loop in (False, True):
            owner = uuid4()
            self.send("publish", targets="program", slide_id=previous, owner=owner, autoplay=dict(seconds=2, loop=loop))
            self.now += 2000
            self.assertTrue(self.store.advance_timed_layers(self.now))
            state = self.store.state
            self.assertEqual(state.program.base_id, last)
            self.assertEqual(state.program.base_next.id, first if loop else other)
            self.assertEqual(state.slide_audio.owner, owner)
            self.assertEqual(state.slide_audio.source, "stop")
            self.now += 2000
            self.assertEqual(self.store.advance_timed_layers(self.now), loop)
            self.assertEqual(self.store.state.program.base_id, first if loop else last)

    def test_autoplay_never_resumes_after_restart(self):
        self.send("publish", targets="program", slide_id="welcome", autoplay=dict(seconds=3, loop=True))
        self.store.close()
        with closing(Store(self.path)) as replay:
            self.assertIsNone(replay.state.autoplay)
            self.assertIsNone(replay.state.advance_ms)
            self.assertFalse(replay.advance_timed_layers(self.now + 4000))

    def test_skip_manual_and_timed_advance(self):
        self.bind(welcome=dict(actions=dict(delay=2)), prayer=dict(disabled=True),
                  **{"verse-1": dict(actions=dict(delay=1, message="Песня", audio="abc"))})
        first = self.take()
        self.assertEqual(output_frame(self.store.state, "stage").next_slide.id, "verse-1")
        with self.assertRaises(InvalidCommand):
            self.take("prayer")
        self.assertFalse(self.store.advance_timed_layers(self.now + 1999))
        self.now += 2000
        self.assertTrue(self.store.advance_timed_layers(self.now))
        self.assertFalse(self.store.advance_timed_layers(self.now))
        self.assertEqual(self.store.state.program.base_id, "verse-1")
        self.assertEqual(self.store.state.program.layers.message, "Песня")
        self.assertEqual(self.store.state.slide_audio.owner, first.owner)
        self.send("cancel_advance")
        self.assertFalse(self.store.advance_timed_layers(self.now + 1200))
        for action, args in [("freeze", dict(value=True, targets=["stage"])),
                             ("clear_slide", dict(targets="program")), ("arm", dict(value=False))]:
            self.take()
            self.send(action, **args)
            self.assertIsNone(self.store.state.advance_ms)

    def test_edits_keep_program_and_stop_pending_take(self):
        self.bind(welcome=dict(actions=dict(delay=3)), closing=dict(actions=dict(delay=1)))
        self.take()
        program = self.store.state.program
        self.bind(prayer=dict(text="Исправлено", disabled=True))
        self.assertEqual(program, self.store.state.program)
        self.assertFalse(self.store.advance_timed_layers(self.now + 3000))
        self.take("closing")
        self.assertIsNone(self.store.state.advance_ms)

    def test_missing_reference_keeps_words_and_warns(self):
        self.bind(welcome=dict(actions=dict(delay=1)),
                  prayer=dict(actions=dict(timer=uuid4(), macro=uuid4(), prop=uuid4(), media="deleted",
                                           message="Добро пожаловать")))
        self.take()
        self.assertTrue(self.store.advance_timed_layers(self.now + 1000))
        state = self.store.state
        self.assertEqual(state.program.base_id, "prayer")
        self.assertEqual(state.outputs["audience"].layers.message, "Добро пожаловать")
        for name in ("фон", "макрос", "таймер", "оверлей"):
            self.assertIn(name, state.slide_warning)
        self.assertIsNone(state.program.media)
        self.send("step")
        self.assertEqual(self.store.state.program.base_id, "verse-1")
        self.assertEqual(self.store.state.slide_warning, "")

    def test_failed_advance_stops_with_reason_and_busy_base_is_retried(self):
        self.bind(welcome=dict(actions=dict(delay=1)))
        self.take()
        with patch.object(self.store, "apply", side_effect=sqlite3.OperationalError("locked")):
            with self.assertRaises(sqlite3.OperationalError):
                self.store.advance_timed_layers(self.now + 1000)
        self.assertIsNotNone(self.store.state.advance_ms)
        with patch.object(self.store, "apply", side_effect=ValueError("сбой")), self.assertLogs(level="ERROR"):
            self.assertTrue(self.store.advance_timed_layers(self.now + 1000))
        self.assertIsNone(self.store.state.advance_ms)
        self.assertIn("остановлен", self.store.state.slide_warning)

    def test_verse_explains_stopped_autoplay(self):
        verse = dict(kind="scripture", title="Иоанна 3:16", text="Ибо так", reference="Иоанна 3:16")
        self.take()
        self.send("overlay", targets="program", material=verse)
        self.assertEqual(self.store.state.slide_warning, "")
        self.bind(welcome=dict(actions=dict(delay=1)))
        self.take()
        self.send("overlay", targets="program", material=verse)
        self.assertIsNone(self.store.state.advance_ms)
        self.assertIn("стих", self.store.state.slide_warning)

    def test_destination_and_held_frame(self):
        self.bind(welcome=dict(view=dict(destination="stage", transition="fade")))
        self.take()
        self.assertIsNone(output_frame(self.store.state, "audience").material)
        self.assertIsNotNone(output_frame(self.store.state, "stage").material)
        self.send("freeze", value=True, targets=["audience"])
        owner = self.store.state.library.presentation_id
        self.assertEqual(self.store.state.outputs["audience"].held_presentation_id, owner)
        self.take("prayer")
        self.assertIsNone(output_frame(self.store.state, "audience").material)
        self.assertEqual(output_frame(self.store.state, "stage").material.title, "Молитва")
        self.send("freeze", value=False, targets=["audience"])
        self.assertIsNone(self.store.state.outputs["audience"].held_presentation_id)

    def test_prop_routing_and_selected_clear(self):
        group = self.store.state.prop_collections[0].id
        prop = uuid4()
        block = dict(id=uuid4(), source="text", x=100, y=300, width=200, height=100, text="Титр",
                     size=70, font="Arial", color="#ffffff", bold=True, align="left")
        self.send("prop_edit", operation=dict(kind="save", prop=dict(
            id=prop, name="Ведущий", blocks=[block], collections=[group], targets=["obs"])))
        self.bind(welcome=dict(actions=dict(prop=prop, message="Зал", stage_note="Сцена")),
                  prayer=dict(actions=dict(clear=["prop", "message"])))
        self.take()
        self.assertEqual(output_frame(self.store.state, "obs").layers.props[0].prop.id, prop)
        self.assertFalse(output_frame(self.store.state, "audience").layers.props)
        self.take("prayer")
        self.assertFalse(output_frame(self.store.state, "obs").layers.props)
        self.assertFalse(output_frame(self.store.state, "audience").layers.message)
        self.assertEqual(output_frame(self.store.state, "stage").layers.stage_note, "Сцена")

    def test_restart_keeps_settings_without_resuming_auto_take(self):
        self.bind(welcome=dict(actions=dict(delay=1, audio="abc"), hotkey="A", label="Вступление"))
        self.take()
        self.store.close()
        with closing(Store(self.path)) as replay:
            self.assertIsNone(replay.state.advance_ms)
            self.assertIsNone(replay.state.slide_audio)
            self.assertFalse(replay.advance_timed_layers(self.now + 5000))
            self.assertEqual(replay.state.plan[0].actions.delay, 1)
            self.assertEqual(replay.state.plan[0].hotkey, "A")

    def test_compatibility_keys_and_copy(self):
        slide = self.store.state.plan[0]
        self.assertNotIn("actions", slide.model_dump())
        self.assertNotIn("view", slide.model_dump())
        for key in ["B", "F", "AB"]:
            with self.assertRaises(ValidationError):
                Slide(**slide.model_dump(), hotkey=key)
        with self.assertRaises(InvalidCommand):
            self.bind(welcome=dict(hotkey="A"), prayer=dict(hotkey="A"))
        self.bind(welcome=dict(hotkey="A", actions=dict(message="Текст")))
        self.send("duplicate", slide_id="welcome")
        self.assertFalse(self.store.state.plan[1].hotkey)
        self.assertEqual(self.store.state.plan[1].actions.message, "Текст")
