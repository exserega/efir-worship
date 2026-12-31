"""Показ из редактора на одном выходе без сохранения черновика."""
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import TestCase
from uuid import uuid4

from pydantic import TypeAdapter

from backend.domain import Command, output_frame
from backend.store import Conflict, Store
from backend.transitions import InvalidCommand

schema = TypeAdapter(Command)


class EditorTakeTest(TestCase):
    def setUp(self):
        tmp = TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.store = Store(Path(tmp.name) / "preview.db")
        self.addCleanup(self.store.close)
        self.slide = self.store.state.plan[0].model_copy(update={"text": "Черновик"})
        self.presentation = self.store.state.library.presentation_id

    def command(self, action="editor_take", **params):
        state = self.store.state
        data = dict(id=uuid4(), epoch=state.epoch, revision=state.revision, action=action)
        if action == "editor_take":
            data.update(surface="audience", slide=self.slide, presentation_id=self.presentation, refresh=False)
        if action in ("editor_clear", "editor_stop_clear"):
            data.update(surface="audience", slide_id=self.slide.id, presentation_id=self.presentation)
        return schema.validate_python({**data, **params})

    def test_independent_take_and_refresh(self):
        original = self.store.state
        first = self.command()
        taken, applied = self.store.apply(first)
        self.assertTrue(applied)
        self.assertFalse(self.store.apply(first)[1])
        self.assertEqual(output_frame(taken, "audience").material.text, "Черновик")
        self.assertEqual(output_frame(taken, "stage").mode, "offline")
        self.assertEqual(output_frame(taken, "obs").mode, "offline")
        self.assertEqual(original.plan, taken.plan)
        self.assertEqual(original.program, taken.program)
        stale = self.command(refresh=True)
        stage, _ = self.store.apply(self.command(surface="stage"))
        with self.assertRaises(Conflict):
            self.store.apply(stale)
        with self.assertRaises(Conflict):
            self.store.apply(first.model_copy(update={"surface": "stage"}))
        self.slide = self.slide.model_copy(update={"text": "Правка"})
        after, _ = self.store.apply(self.command(refresh=True))
        self.assertEqual(output_frame(after, "audience").material.text, "Правка")
        self.assertEqual(after.outputs["stage"], stage.outputs["stage"])
        self.assertEqual(after.program, original.program)
        self.assertEqual(after.plan, original.plan)
        self.assertEqual(after.outputs["obs"], taken.outputs["obs"])
        self.assertEqual(after.outputs["audience"].base_next, taken.outputs["audience"].base_next)

    def test_remove_only_current_audience_snapshot(self):
        for options in ({}, {"surface": "stage"}):
            self.store.apply(self.command(**options))
        before = self.store.state
        with self.assertRaises(ValueError):
            self.command("editor_clear", surface="stage")
        for params in ({"presentation_id": "other"}, {"slide_id": before.plan[1].id}):
            with self.assertRaises(InvalidCommand):
                self.store.apply(self.command("editor_clear", **params))
        remove = self.command("editor_clear")
        after, _ = self.store.apply(remove)
        self.assertIsNone(output_frame(after, "audience").material)
        self.assertTrue(after.outputs["audience"].enabled)
        self.assertIsNone(after.outputs["audience"].base_id)
        self.assertIsNone(after.outputs["audience"].base_presentation_id)
        self.assertEqual(after.program, before.program)
        self.assertEqual(after.plan, before.plan)
        for name in ("stage", "obs"):
            self.assertEqual(after.outputs[name], before.outputs[name])
        self.assertFalse(self.store.apply(remove)[1])
        with self.assertRaises(InvalidCommand):
            self.store.apply(self.command("editor_clear"))

    def test_stop_advance_and_remove_audience_in_one_revision(self):
        state = self.store.state
        deck = [slide.model_dump() for slide in state.plan]
        deck[0]["actions"] = {"delay": 5}
        self.store.apply(self.command("save_deck", presentation_id=self.presentation, before=state.plan, slides=deck))
        self.store.apply(self.command("arm", value=True))
        before, _ = self.store.apply(self.command("publish", targets="program", slide_id=self.slide.id))
        self.assertIsNotNone(before.advance_ms)
        with self.assertRaises(InvalidCommand):
            self.store.apply(self.command("editor_stop_clear", slide_id="wrong"))
        with self.assertRaises(InvalidCommand):
            self.store.apply(self.command("editor_clear"))
        self.assertEqual(before, self.store.state)
        stop = self.command("editor_stop_clear")
        after, _ = self.store.apply(stop)
        self.assertEqual(after.revision, before.revision + 1)
        self.assertIsNone(after.advance_ms)
        self.assertIsNone(after.outputs["audience"].base)
        self.assertEqual(after.program, before.program)
        for name in ("stage", "obs"):
            self.assertEqual(after.outputs[name], before.outputs[name])
        self.assertFalse(self.store.advance_timed_layers(before.advance_ms + 1))
        self.assertFalse(self.store.apply(stop)[1])

    def test_refresh_rejects_wrong_slide_and_inactive_output(self):
        with self.assertRaises(InvalidCommand):
            self.store.apply(self.command(refresh=True))
        self.store.apply(self.command())
        current = self.store.state
        for change in [dict(presentation_id="other"), dict(slide=current.plan[1], refresh=True),
                       dict(surface="stage", refresh=True), dict(slide=self.slide.model_copy(update={"disabled": True}))]:
            with self.assertRaises(InvalidCommand):
                self.store.apply(self.command(**change))
        self.assertEqual(current, self.store.state)

    def test_no_bypass_of_black_or_hold(self):
        self.store.apply(self.command())
        for mode in ("black", "freeze"):
            before, _ = self.store.apply(self.command(mode, targets=["audience"], value=True))
            with self.assertRaises(InvalidCommand):
                self.store.apply(self.command("editor_clear"))
            for refresh in (False, True):
                with self.assertRaises(InvalidCommand):
                    self.store.apply(self.command(refresh=refresh))
            self.assertEqual(self.store.state, before)
            self.store.apply(self.command(mode, targets=["audience"], value=False))

    def test_refresh_after_console_publish(self):
        self.store.apply(self.command("arm", value=True))
        original, _ = self.store.apply(self.command("publish", targets="program", slide_id=self.slide.id))
        result, _ = self.store.apply(self.command(surface="stage", refresh=True))
        self.assertEqual(output_frame(result, "stage").material.text, "Черновик")
        for key in ("obs", "audience"):
            self.assertEqual(original.outputs[key], result.outputs[key])
        self.assertEqual(original.program, result.program)
