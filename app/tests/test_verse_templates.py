from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import TestCase
from uuid import uuid4

from pydantic import TypeAdapter, ValidationError

from backend.domain import Command, State, output_frame
from backend.store import Store

schema = TypeAdapter(Command)
verse = dict(reference="Иоанна 3:16", text="Текст стиха", translation="Первый")
style = dict(x=10, y=15, width=80, height=70, font="Montserrat", size=82, bold=False, color="#ffffff",
             align="center", vertical="center", background="#14181f", opacity=80, reference="below",
             reference_size=44, reference_color="#e0be94", show_translation=True)


class VerseTemplatesTest(TestCase):
    def setUp(self):
        tmp = TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.path = Path(tmp.name) / "verse.db"
        self.store = Store(self.path)
        self.addCleanup(lambda: self.store.close())

    def command(self, action, **params):
        state = self.store.state
        return schema.validate_python(dict(id=uuid4(), epoch=state.epoch, revision=state.revision,
                                           action=action, **params))

    def send(self, action, **params):
        return self.store.apply(self.command(action, **params))

    def show(self):
        self.send("overlay", targets="program", material=dict(**verse, title=verse["reference"], kind="scripture"))

    def test_style_is_captured_at_show_and_survives_freeze_and_late_screen(self):
        self.send("save_verse_templates", templates={"audience": style, "obs": dict(style, size=48)})
        self.show()
        self.send("scripture", verse=verse)
        self.send("screen", surface="audience", value=True)
        self.send("freeze", targets=["audience"], value=True)
        self.send("save_verse_templates", templates={"audience": dict(style, size=95)})
        self.send("screen", surface="obs", value=True)
        self.assertEqual(output_frame(self.store.state, "obs").material.verse_templates["obs"].size, 48)
        self.show()
        self.assertFalse(output_frame(self.store.state, "obs").material.verse_templates.get("obs"))
        self.assertEqual(output_frame(self.store.state, "scripture").material.verse_templates["obs"].size, 48)
        self.assertEqual(output_frame(self.store.state, "audience").material.verse_templates["audience"].size, 82)
        self.send("freeze", targets=["audience"], value=False)
        self.assertEqual(output_frame(self.store.state, "audience").material.verse_templates["audience"].size, 95)
        self.send("scripture", verse=None)
        self.assertIsNone(self.store.state.scripture)
        self.assertIsNotNone(self.store.state.program.overlay)

    def test_legacy_state_restart_and_replay(self):
        old = self.store.state.model_dump()
        del old["verse_templates"]
        self.assertEqual(State.model_validate(old).verse_templates, {})
        cmd = self.command("save_verse_templates", templates={"stage": style})
        self.store.apply(cmd)
        self.assertFalse(self.store.apply(cmd)[1])
        self.store.close()
        self.store = Store(self.path)
        self.show()
        self.send("screen", surface="stage", value=True)
        frame = output_frame(self.store.state, "stage")
        self.assertEqual(frame.model_dump(mode="json")["material"]["verse_templates"], {"stage": style})
        self.send("save_verse_templates", templates={})
        self.assertEqual(self.store.state.program.overlay.verse_templates["stage"].size, 82)
        self.show()
        self.assertNotIn("verse_templates", self.store.state.program.overlay.model_dump())

    def test_independent_caption_and_hidden_fill_survive_restart(self):
        box = {key: style[key] for key in ("font", "bold", "color", "align", "vertical", "background", "opacity")}
        box.update(x=5, y=3, width=90, height=10, size=36, background_enabled=False)
        layout = dict(style, reference_box=box, background_enabled=False)
        self.send("save_verse_templates", templates={"audience": layout})
        self.store.close()
        self.store = Store(self.path)
        self.show()
        self.assertEqual(self.store.state.program.overlay.verse_templates["audience"].model_dump(), layout)
        for patch in (dict(x=11), dict(y=91), dict(height=5), dict(background_enabled=0)):
            with self.subTest(patch), self.assertRaises(ValidationError):
                self.command("save_verse_templates", templates={"stage": dict(style, reference_box={**box, **patch})})

    def test_invalid_settings_are_rejected(self):
        for patch in (dict(x=21), dict(y=31), dict(size=0), dict(width=19), dict(opacity=101),
                      dict(font=" "), dict(color="bad"), dict(align="unknown"), dict(size=30.5)):
            with self.subTest(patch), self.assertRaises(ValidationError):
                self.command("save_verse_templates", templates={"stage": {**style, **patch}})
        with self.assertRaises(ValidationError):
            self.command("save_verse_templates", templates={"invalid": style})
        self.assertFalse(self.store.state.verse_templates)
