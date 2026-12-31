from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import TestCase
from unittest.mock import patch
from uuid import uuid4

from pydantic import TypeAdapter, ValidationError

from backend.domain import Command, output_frame
from backend.library_repository import SLIDES
from backend.presentation_versions import revise
from backend.store import Store
from backend.transitions import InvalidCommand


schema = TypeAdapter(Command)


class TextFormatTest(TestCase):
    def setUp(self):
        folder = TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.store = Store(Path(folder.name) / "temporary.sqlite3")
        self.addCleanup(self.store.close)
        self.first = self.store.state.library.presentation_id
        self.plan = self.store.state.library.plan_id

    def command(self, action, **kwargs):
        state = self.store.state
        return schema.validate_python(dict(id=uuid4(), epoch=state.epoch, revision=state.revision,
                                           action=action, **kwargs))

    def apply(self, action, **kwargs):
        return self.store.apply(self.command(action, **kwargs))[0]

    def library(self, kind, **kwargs):
        return self.apply("library", operation=dict(kind=kind, **kwargs))

    def operation(self, scope="playlist", **kwargs):
        state = self.store.state
        view = state.library
        return dict(kind="format_text", scope=scope, library_id=state.library_id, plan_id=view.plan_id,
                    catalog_version=view.catalog_version, presentation_id=view.presentation_id,
                    expected=list(dict.fromkeys(i.presentation_id for i in view.items if i.presentation_id)),
                    slide_id=state.plan[0].id, target=0, properties={"size": 80}) | kwargs

    def slides(self, pid):
        return SLIDES.validate_json(self.store.library.presentation(pid)["slides"])

    def prepare(self):
        self.library("add_extra", plan_id=self.plan, extra=dict(kind="note", title="Объявления"))
        self.second = self.library("create_presentation", title="Вторая", add_to_plan=True).library.presentation_id
        self.apply("add", section="Начало", material=dict(kind="title", title="Заголовок", text="Подпись",
                   style=dict(theme="pine", font="Georgia", align="left", outputs={"stage": {"theme": "ink"}})))
        self.library("insert_presentation", plan_id=self.plan, presentation_id=self.first)

    def test_playlist_repeats_and_plain_decor(self):
        self.prepare()
        self.apply("arm", value=True)
        before = self.apply("publish", targets="program", slide_id="welcome")
        first = self.slides(self.first)
        second = self.slides(self.second)[0]
        cmd = self.command("library", operation=self.operation())
        with patch("backend.format_presentations.revise", wraps=revise) as save:
            after, applied = self.store.apply(cmd)
            self.assertTrue(applied)
            self.assertEqual([c.args[1] for c in save.call_args_list], [self.first, self.second])
            self.assertFalse(self.store.apply(cmd)[1])
        self.assertEqual(after.library.catalog_version, before.library.catalog_version + 1)
        self.assertEqual(after.outputs, before.outputs)
        self.assertEqual(after.program, before.program)
        self.assertEqual(output_frame(after, "stage").next_slide, output_frame(before, "stage").next_slide)
        self.assertEqual(after.library.items, before.library.items)
        self.assertEqual([s for s in self.slides(self.first) if s.kind == "scripture"],
                         [s for s in first if s.kind == "scripture"])
        changed = self.slides(self.second)[0].model_dump()
        self.assertEqual(changed["style"].pop("body_format"), {"size": 80})
        self.assertEqual(changed, second.model_dump())

    def test_partial_effect_and_inline_preserve_geometry_and_hidden(self):
        box = dict(x=110, y=30, width=1700, height=160, size=76, font="Lora", color="#efefef",
                   runs=[dict(start=0, end=3, font="Arial", color="#123456")], rotation=4,
                   effects=dict(outline=dict(enabled=True, color="#345678", amount=35),
                                shadow=dict(enabled=True, color="#789abc", amount=11, blur=44, angle=90),
                                background=dict(enabled=True, color="#123456", amount=50, spread=40)))
        layout = dict(width=1920, height=1080, primary=box, additional=[dict(**box, text="Второй", hidden=True)])
        initial = self.apply("edit", slide_id="welcome", section="Куплет", material=dict(
            title="Песня", kind="song", text="Мир вам", style=dict(composition=layout)))
        op = self.operation("slide", target=-1, properties={"font": "Manrope"}, shadow={"amount": 88})
        after = self.apply("library", operation=op)
        expected = initial.plan[0].model_dump()
        primary = expected["style"]["composition"]["primary"]
        primary["font"] = "Manrope"
        del primary["runs"][0]["font"]
        primary["effects"]["shadow"]["amount"] = 88
        self.assertEqual(after.plan[0].model_dump(), expected)
        self.assertEqual(initial.plan[1:], after.plan[1:])

    def test_rollback_stale_and_unknown_fields(self):
        self.prepare()
        before = self.store.state
        def fail_second(db, pid, title, slides):
            if pid == self.second:
                raise RuntimeError("Нет места")
            revise(db, pid, title, slides)
        with patch("backend.format_presentations.revise", side_effect=fail_second):
            with self.assertRaises(RuntimeError):
                self.apply("library", operation=self.operation())
        self.assertEqual(before.plan, self.slides(self.first))
        self.assertEqual(before.library.catalog_version, self.store.library.content_version)
        for change in ({"expected": [self.first]}, {"catalog_version": 0}, {"library_id": "другая"}):
            with self.assertRaises(InvalidCommand):
                self.apply("library", operation=self.operation(**change))
        for change in ({"properties": {"x": 10}}, {"shadow": {"amount": 101}}, {"properties": {}}):
            with self.assertRaises(ValidationError):
                self.command("library", operation=self.operation(**change))
        self.assertEqual(before, self.store.state)
