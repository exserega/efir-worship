import asyncio
import json
import os
from pathlib import Path
from tempfile import TemporaryDirectory
from time import sleep, time
from unittest import TestCase
from uuid import uuid4

from backend.domain import output_frame
from backend.media_actions import ShelfChange, change_shelf
from backend.media_options import MediaOptions
from backend.media_playback import deadline
from backend.store import Store
from backend.transitions import InvalidCommand
from test_media import COMMAND, PNG, apply, stream


class PreferencesTest(TestCase):
    def setUp(self):
        folder = TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.path = Path(folder.name) / "prefs.sqlite3"
        self.store = Store(self.path)
        self.addCleanup(lambda: self.store.close())
        self.logo = asyncio.run(self.store.media.import_stream("Логотип.png", stream(PNG), len(PNG)))
        video = b"\0\0\0\x18ftypmp42" + bytes(64)
        self.clip = asyncio.run(self.store.media.import_stream("Ролик.mp4", stream(video), len(video)))

    def prefs(self, **values):
        current = self.store.state.preferences.model_dump(mode="json")
        return apply(self.store, "save_preferences", preferences={**current, **values})

    def live(self):
        apply(self.store, "arm", value=True)
        apply(self.store, "publish", targets="program", slide_id="welcome")
        apply(self.store, "show_note", layer="message", text="Объявление")

    def restart(self, *, age=0, resume_epoch=None):
        self.store.close()
        if age:
            os.utime(self.path, (time() - age,) * 2)
        self.store = Store(self.path, resume_epoch=resume_epoch)
        return self.store.state

    def test_last_picture_returns_only_during_the_same_service(self):
        self.live()
        apply(self.store, "background", targets="program", asset_id=self.logo.id)
        fresh = self.restart(age=2 * 3600 - 60)
        self.assertFalse(fresh.armed)
        self.assertEqual(fresh.program.base_id, "welcome")
        self.assertEqual(fresh.program.layers.message, "Объявление")
        self.assertEqual(fresh.program.media.asset.id, self.logo.id)
        old = self.restart(age=2 * 3600 + 60)
        self.assertIsNone(old.program.base)
        self.assertIsNone(old.program.media)
        self.assertEqual(old.program.layers.message, "")

    def test_old_program_keeps_only_the_logo(self):
        self.prefs(logo_asset_id=self.logo.id)
        apply(self.store, "clear_to_logo")
        self.live()
        old = self.restart(age=7 * 86400)
        self.assertIsNone(old.program.base_id)
        self.assertEqual(old.program.layers.message, "")
        self.assertEqual(old.program.media.asset.id, self.logo.id)

    def test_crash_resume_ignores_file_age(self):
        self.live()
        state = self.restart(age=7 * 86400, resume_epoch=self.store.state.epoch)
        self.assertTrue(state.armed)
        self.assertEqual(state.program.base_id, "welcome")
        self.assertEqual(state.outputs["audience"].base_id, "welcome")
        self.assertEqual(state.program.layers.message, "Объявление")
        self.assertIsNone(self.restart(age=7 * 86400).program.base)

    def test_old_state_without_preferences_reads_defaults(self):
        document = json.loads(self.store.state.model_dump_json())
        document.pop("preferences")
        with self.store.db:
            self.store.db.execute("UPDATE state SET document = ? WHERE id = 1", (json.dumps(document),))
        self.store.close()
        self.store = Store(self.path)
        prefs = self.store.state.preferences
        self.assertIsNone(prefs.logo_asset_id)
        self.assertEqual(prefs.logo_targets, ["audience"])
        self.assertFalse(prefs.startup_service or prefs.startup_audience or prefs.startup_stage)
        self.assertIsNone(prefs.propresenter_port)

    def test_old_preferences_without_audience_shape(self):
        document = json.loads(self.store.state.model_dump_json())
        document["preferences"].pop("audience_shape", None)
        document["preferences"]["startup_stage"] = True
        with self.store.db:
            self.store.db.execute("UPDATE state SET document = ? WHERE id = 1", (json.dumps(document),))
        self.store.close()
        self.store = Store(self.path)
        self.assertEqual(self.store.state.preferences.audience_shape, "16:9")
        self.assertTrue(self.store.state.preferences.startup_stage)

    def test_audience_shape_on_desk_and_output(self):
        for shape in ("16:10", "4:3", "16:9", "8:3"):
            state = self.prefs(audience_shape=shape)
            self.assertEqual(state.preferences.audience_shape, shape)
            self.assertEqual(output_frame(state, "audience").audience_shape, shape)
        self.store.close()
        self.store = Store(self.path)
        self.assertEqual(self.store.state.preferences.audience_shape, "8:3")

    def test_background_leaves_the_camera_visible_in_obs(self):
        self.live()
        picture = {"targets": "program", "asset_id": self.logo.id, "fit": "cover"}
        state = apply(self.store, "background", **picture)
        self.assertEqual(output_frame(state, "audience").media.asset.id, self.logo.id)
        self.assertIsNone(output_frame(state, "obs").media)
        self.assertEqual(output_frame(state, "obs").material.id, "welcome")
        held = apply(self.store, "freeze", targets=["obs"], value=True)
        self.assertIsNone(output_frame(held, "obs").media)
        apply(self.store, "freeze", targets=["obs"], value=False)
        chosen = self.prefs(obs_background=True)
        self.assertEqual(output_frame(chosen, "obs").media.asset.id, self.logo.id)
        self.prefs(obs_background=False)
        # A picture or a clip in the foreground is the message itself, so the stream gets it.
        shown = apply(self.store, "background", **picture, clip=True)
        self.assertEqual(output_frame(shown, "obs").media.asset.id, self.logo.id)

    def test_save_preferences_persists_and_survives_restart(self):
        self.prefs(logo_asset_id=self.logo.id, logo_targets=["audience", "stage"],
                   startup_audience=True, propresenter_port=61818)
        self.store.close()
        self.store = Store(self.path)
        prefs = self.store.state.preferences
        self.assertEqual(prefs.logo_asset_id, self.logo.id)
        self.assertEqual(prefs.logo_targets, ["audience", "stage"])
        self.assertTrue(prefs.startup_audience)
        self.assertEqual(prefs.propresenter_port, 61818)

    def test_logo_must_be_existing_image(self):
        with self.assertRaises(InvalidCommand):
            self.prefs(logo_asset_id=self.clip.id)
        with self.assertRaises(InvalidCommand):
            self.prefs(logo_asset_id="0" * 32)
        self.assertIsNone(self.store.state.preferences.logo_asset_id)

    def test_invalid_values_are_rejected_by_schema(self):
        current = self.store.state.preferences.model_dump(mode="json")
        for bad in ({"logo_targets": []}, {"logo_targets": ["obs"]}, {"propresenter_port": 70000},
                    {"audience_shape": "21:9"}, {"audience_shape": 1080}, {"audience_shape": None}):
            with self.assertRaises(ValueError):
                COMMAND.validate_python({"id": "00000000-0000-0000-0000-000000000001", "epoch": "e",
                                         "revision": 0, "action": "save_preferences",
                                         "preferences": {**current, **bad}})

    def test_clear_to_logo_shows_logo_only_on_chosen_screens(self):
        self.prefs(logo_asset_id=self.logo.id)
        self.live()
        apply(self.store, "background", targets="program", asset_id=self.clip.id)
        apply(self.store, "overlay", targets="program", material={
            "kind": "scripture", "title": "Бытие 1:1", "text": "В начале сотворил Бог небо и землю.",
        })
        apply(self.store, "show_prop", asset_id=self.logo.id)
        state = apply(self.store, "clear_to_logo")
        for output in (state.program, *state.outputs.values()):
            self.assertIsNone(output.base)
            self.assertIsNone(output.overlay)
            self.assertIsNone(output.base_id)
            self.assertIsNone(output.base_presentation_id)
            self.assertIsNone(output.base_next)
            self.assertEqual(output.layers.message, "")
            self.assertIsNone(output.layers.prop)
        hall, stage, obs = (output_frame(state, surface) for surface in ("audience", "stage", "obs"))
        self.assertEqual(hall.media.asset.id, self.logo.id)
        self.assertEqual(hall.media.fit, "contain")
        self.assertIsNone(stage.media)
        self.assertIsNone(obs.media)
        self.assertEqual(state.program.media.asset.id, self.logo.id)

    def test_logo_on_stage_when_chosen(self):
        self.prefs(logo_asset_id=self.logo.id, logo_targets=["stage"])
        self.live()
        active_stage, inactive_stage = uuid4(), uuid4()
        for screen in (active_stage, inactive_stage):
            apply(self.store, "stage_edit", operation={"kind": "create", "screen": screen, "name": str(screen)})
        apply(self.store, "stage_edit", operation={"kind": "switch", "screen": active_stage, "value": True})
        timer = uuid4()
        apply(self.store, "save_timer", timer_id=timer, name="Проповедь", seconds=600)
        apply(self.store, "stage_edit", operation={"kind": "timer", "screen": inactive_stage, "timer_id": timer})

        state = apply(self.store, "clear_to_logo")

        self.assertIsNone(output_frame(state, "audience").media)
        # Зал не выбран для логотипа, поэтому программа тоже его не получает: иначе
        # последующее включение зала командой screen скопировало бы в него логотип.
        self.assertIsNone(state.program.media)
        for screen in (None, active_stage):
            frame = output_frame(state, "stage", screen)
            self.assertEqual(frame.media.asset.id, self.logo.id)
            self.assertEqual(frame.media.fit, "contain")
            self.assertIsNone(frame.material)
        self.assertEqual(output_frame(state, "stage", inactive_stage).mode, "offline")
        self.assertIsNone(state.stages[1].output.media)
        self.assertEqual(state.stages[1].output.layers.timers["stage"].id, timer)

    def test_logo_ignores_media_show_options(self):
        self.prefs(logo_asset_id=self.logo.id)
        change_shelf(self.store, ShelfChange(
            id=uuid4(), kind="save", view="all", key=self.logo.id, asset_id=self.logo.id,
            name=self.logo.name, previous_name=self.logo.name,
            options=MediaOptions(delay=5, duration=2, end="clear"),
        ))
        self.live()

        state = apply(self.store, "clear_to_logo")

        cue = state.program.media
        self.assertIsNotNone(cue)
        self.assertIsNone(cue.asset.options)
        self.assertIsNone(deadline(cue))

    def test_second_press_keeps_existing_logo_cue(self):
        self.prefs(logo_asset_id=self.logo.id)
        self.live()
        first = apply(self.store, "clear_to_logo")
        cue = first.program.media
        self.assertIsNotNone(cue)
        sleep(0.01)

        second = apply(self.store, "clear_to_logo")

        self.assertEqual(second.program.media, cue)

    def test_black_and_hold_keep_priority(self):
        self.prefs(logo_asset_id=self.logo.id, logo_targets=["audience", "stage"])
        self.live()
        apply(self.store, "black", targets=["audience"], value=True)
        apply(self.store, "freeze", targets=["audience", "stage"], value=True)
        state = apply(self.store, "clear_to_logo")
        hall = output_frame(state, "audience")
        self.assertEqual(hall.mode, "black")
        self.assertIsNone(hall.media)
        frozen = output_frame(state, "stage")
        self.assertEqual(frozen.mode, "frozen")
        self.assertEqual(frozen.material.title, "Добро пожаловать")
        self.assertIsNone(frozen.media)

        apply(self.store, "black", targets=["audience"], value=False)
        self.assertEqual(output_frame(self.store.state, "audience").mode, "frozen")
        state = apply(self.store, "freeze", targets=["audience", "stage"], value=False)
        for surface in ("audience", "stage"):
            self.assertEqual(output_frame(state, surface).media.asset.id, self.logo.id)

    def test_without_logo_screens_become_empty(self):
        state = self.store.state
        slides = [slide.model_dump(mode="json") for slide in state.plan]
        slides[0]["actions"] = {"delay": 5}
        apply(self.store, "save_deck", presentation_id=state.library.presentation_id, before=state.plan, slides=slides)
        self.live()
        self.assertIsNotNone(self.store.state.advance_ms)
        apply(self.store, "background", targets="program", asset_id=self.clip.id)

        state = apply(self.store, "clear_to_logo")

        self.assertIsNone(state.advance_ms)
        for surface in ("audience", "stage", "obs"):
            frame = output_frame(state, surface)
            self.assertIsNone(frame.material)
            self.assertIsNone(frame.media)
            self.assertEqual(frame.layers.message, "")

    def test_stage_timer_survives(self):
        self.prefs(logo_asset_id=self.logo.id)
        self.live()
        timer = uuid4()
        apply(self.store, "save_timer", timer_id=timer, name="Проповедь", seconds=600)
        for surface in ("stage", "audience", "obs"):
            apply(self.store, "route_timer", surface=surface, timer_id=timer)
        apply(self.store, "timer_control", timer_id=timer, operation="start")
        running = output_frame(self.store.state, "stage").layers.timers["stage"]
        self.assertIsNotNone(running.ends_at_ms)

        state = apply(self.store, "clear_to_logo")

        self.assertEqual(output_frame(state, "stage").layers.timers, {"stage": running})
        self.assertEqual(state.program.layers.timers, {"stage": running})
        self.assertEqual(output_frame(state, "audience").layers.timers, {})
        self.assertEqual(output_frame(state, "obs").layers.timers, {})

    def test_repeat_with_same_id_is_safe(self):
        self.prefs(logo_asset_id=self.logo.id)
        self.live()
        command = COMMAND.validate_python({"id": uuid4(), "epoch": self.store.state.epoch,
                                           "revision": self.store.state.revision, "action": "clear_to_logo"})
        first, changed = self.store.apply(command)
        self.assertEqual(first.program.media.asset.id, self.logo.id)
        self.store.media.source(self.logo.id).unlink()
        again, repeated = self.store.apply(command)
        self.assertTrue(changed)
        self.assertFalse(repeated)
        self.assertEqual(first, again)

    def test_missing_logo_allows_other_preferences_and_clears_with_warning(self):
        for removal in ("file", "shelf"):
            with self.subTest(removal=removal):
                logo = asyncio.run(self.store.media.import_stream("Эмблема.png", stream(PNG), len(PNG)))
                self.prefs(logo_asset_id=logo.id, startup_stage=False)
                if removal == "file":
                    self.store.media.source(logo.id).unlink()
                else:
                    change_shelf(self.store, ShelfChange(id=uuid4(), kind="delete", view="all", key=logo.id,
                                                        asset_id=logo.id))
                self.live()
                before = self.prefs(startup_stage=True)
                self.assertTrue(before.preferences.startup_stage)
                self.assertEqual(before.preferences.logo_asset_id, logo.id)

                state = apply(self.store, "clear_to_logo")

                self.assertIsNone(state.program.base)
                self.assertIsNone(state.program.media)
                self.assertIsNone(output_frame(state, "audience").media)
                self.assertIn("Логотип не найден в медиатеке", state.slide_warning)
                self.assertIn("Выберите логотип в настройках", state.slide_warning)
