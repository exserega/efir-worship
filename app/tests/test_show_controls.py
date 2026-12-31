from tempfile import TemporaryDirectory
from pathlib import Path
from contextlib import closing
from uuid import uuid4
import unittest

from pydantic import TypeAdapter

from backend.domain import Command, output_frame
from backend.store import Store


class ShowControlsTest(unittest.TestCase):
    def test_frozen_stage_and_macro_preserve_song(self):
        with TemporaryDirectory() as tmp, closing(Store(Path(tmp) / "show.db")) as store:
            def send(action, **data):
                command = TypeAdapter(Command).validate_python(dict(
                    action=action, epoch=store.state.epoch, revision=store.state.revision, id=uuid4(), **data,
                ))
                store.apply(command)

            slide = store.state.plan[0].id
            send("publish", targets="program", slide_id=slide)
            send("show_note", layer="stage_note", text="Куплет ещё раз")
            send("show_note", layer="message", text="Начало в 11:00")
            for surface in ("stage", "audience"):
                send("screen", surface=surface, value=True)
            send("freeze", targets=["stage"], value=True)
            identity = uuid4()
            send("save_macro", macro=dict(id=identity, name="Снять объявления", layers=["message","stage_note"]))
            send("run_macro", macro_id=identity)
            stage = output_frame(store.state, "stage")
            self.assertEqual(stage.layers.stage_note, "Куплет ещё раз")
            self.assertEqual(stage.layers.message, "")
            self.assertEqual(output_frame(store.state, "audience").layers.message, "")
            self.assertEqual(store.state.outputs["audience"].base_id, slide)
            send("freeze", targets=["stage"], value=False)
            self.assertEqual(output_frame(store.state, "stage").layers.stage_note, "")
            send("show_note", layer="message", text="Конец")
            send("black", targets=["audience"], value=True)
            self.assertEqual(output_frame(store.state, "audience").layers.message, "")

    def test_timer_route_follows_screen_enable_and_freezes_display_time(self):
        with TemporaryDirectory() as tmp, closing(Store(Path(tmp) / "countdown.db")) as store:
            def send(action, **data):
                store.apply(TypeAdapter(Command).validate_python(dict(
                    action=action, id=uuid4(), epoch=store.state.epoch, revision=store.state.revision, **data,
                )))

            timer = uuid4()
            send("save_timer", timer_id=timer, name="Отсчёт", seconds=30)
            send("route_timer", surface="stage", timer_id=timer)
            self.assertFalse(output_frame(store.state, "stage").layers.timers)
            send("screen", surface="stage", value=True)
            send("screen", surface="audience", value=True)
            send("timer_control", timer_id=timer, operation="start")
            self.assertFalse(output_frame(store.state, "audience").layers.timers)
            self.assertIsNotNone(output_frame(store.state, "stage").layers.timers["stage"].ends_at_ms)
            send("freeze", targets=["stage"], value=True)
            held = output_frame(store.state, "stage").layers.timers["stage"]
            self.assertIsNone(held.ends_at_ms)
            send("timer_control", timer_id=timer, operation="delete")
            self.assertEqual(output_frame(store.state, "stage").layers.timers["stage"], held)
            send("freeze", targets=["stage"], value=False)
            self.assertFalse(output_frame(store.state, "stage").layers.timers)

    def test_timer_preset_survives_reopen(self):
        with TemporaryDirectory() as tmp:
            path = Path(tmp) / "timer.db"
            with closing(Store(path)) as store:
                identity = uuid4()
                store.apply(TypeAdapter(Command).validate_python(dict(
                    action="save_timer", epoch=store.state.epoch, revision=store.state.revision,
                    id=uuid4(), timer_id=identity, name="Служение", seconds=30,
                )))
            with closing(Store(path)) as store:
                timer = store.state.timers[0]
                self.assertEqual((timer.id, timer.remaining_ms, timer.ends_at_ms), (identity, 30000, None))
