import asyncio
import json
from pathlib import Path
from tempfile import TemporaryDirectory
from types import SimpleNamespace
from unittest import TestCase
from uuid import uuid4

from fastapi import HTTPException, Request
from pydantic import TypeAdapter, ValidationError

from backend.domain import Command, Translation
from backend.store import Store
from backend.transitions import InvalidCommand
from backend.verse_list import ReferenceQuery, references
from scripture.listing import parse_list


class ListParserTest(TestCase):
    def test_written_addresses(self):
        john = ("Иоанна", 3, 16, 16)
        romans = ("Римлянам", 8, 28, 30)
        cor = ("1 Коринфянам", 13, 4, 7)
        for text, expected in [
            ("Места на воскресенье: Ин 3:16; Рим 8:28-30, 1 Кор 13:4-7 спасибо", [john, romans, cor]),
            ("Ин3:16 и Рим.8.28–30\n1Кор.13:4—7", [john, romans, cor]),
            ("1. Ин 3:16\n2) Рим 8:28–30\n3. 1-е Кор. 13:4-7", [john, romans, cor]),
            ("1 Ин 3:16; 2-е Ин 1:1", [("1 Иоанна", 3, 16, 16), ("2 Иоанна", 1, 1, 1)]),
            ("Ин. 3, 16; 4:2", [john, ("Иоанна", 4, 2, 2)]),
            ("Ин 3:16,18 и Пс 22", [john, ("Иоанна", 3, 18, 18), ("Псалом", 22, None, None)]),
            ("Ин 3:16-18,20", [("Иоанна", 3, 16, 18), ("Иоанна", 3, 20, 20)]),
            ("Ин 3:16,18,20", [john, ("Иоанна", 3, 18, 18), ("Иоанна", 3, 20, 20)]),
            ("Пс 22, 1Кор 13:4–7", [("Псалом", 22, None, None), cor]),
            ("Ин 3:16 и 4:2", [john, ("Иоанна", 4, 2, 2)]),
            ("Ин 3:16; 27.12 в 10:00\nИоанна 3:16", [john]),
            ("Встреча 27.12 в 10:00", []),
            ("Иисус Навин 1:8", [("Иисус Навин", 1, 8, 8)]),
        ]:
            with self.subTest(text=text):
                self.assertEqual([(p.book, p.chapter, p.first, p.last) for p in parse_list(text)], expected)

    def test_unresolved_and_limit(self):
        for text in ("Кор 3:4", "Неизв. 1:2", "Ин 3:16-4:2", "Цар 2:4"):
            with self.subTest(text=text):
                item, = parse_list(text)
                self.assertIsNone(item.book)
                self.assertEqual(item.source, text)
        places = parse_list("; ".join(f"Ин 3:{i}" for i in range(1, 50)))
        self.assertEqual([p.first for p in places], list(range(1, 41)))


class VerseListTest(TestCase):
    def setUp(self):
        folder = TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.store = Store(Path(folder.name) / "test.sqlite3")
        self.addCleanup(self.store.close)
        for name, book, numbers in (("А", "От Иоанна", [1, 2, 3, 5]), ("Б", "Иоанна", [1, 2])):
            verses = [dict(reference=f"{book} 3:{n}", text=f"{name} {n}") for n in numbers]
            verses.append(dict(reference="Псалтирь 22:1", text="Псалом"))
            self.store.import_translation(Translation(translation=name, verses=verses))
        self.op = dict(kind="create_passages", translation="А", parallel="Б",
                       plan_id=self.store.state.library.plan_id, passages=[
                           dict(title="Начало", book="От Иоанна", chapter=3, first=1, last=2),
                           dict(title="Песня", book="Псалтирь", chapter=22, first=1, last=1),
                       ])

    def lookup(self, text, origin=b"http://localhost"):
        app = SimpleNamespace(state=SimpleNamespace(store=self.store))
        request = Request(dict(type="http", app=app, headers=[(b"host", b"localhost"), (b"origin", origin)]))
        return asyncio.run(references(ReferenceQuery(text=text, translation="А", parallel="Б"), request))["items"]

    def test_preview(self):
        a, b, c, d, e = self.lookup("Ин 3:1-2,3; Пс 22; Ин 3:3-5; Хх 9:2")
        self.assertEqual(a, dict(source="Ин 3:1-2", reference="От Иоанна 3:1–2", book="От Иоанна",
                                 chapter=3, first=1, last=2, text="А 1", problem=None))
        self.assertEqual(b["problem"], "Нет пары во втором переводе")
        self.assertEqual((c["book"], c["first"], c["last"], c["problem"]), ("Псалтирь", 1, 1, None))
        self.assertEqual(d["problem"], "Нет в переводе")
        self.assertEqual(e["problem"], "Не распознано")

    def test_limits_and_origin(self):
        with self.assertRaises(HTTPException) as error:
            self.lookup("Ин 3:1", b"https://other.invalid")
        self.assertEqual(error.exception.status_code, 403)
        with self.assertRaises(ValidationError):
            self.lookup("x" * 6001)
        for count in (0, 41):
            with self.assertRaises(ValidationError):
                self.batch(passages=self.op["passages"][:1] * count)

    def command(self, action, **fields):
        state = self.store.state
        return TypeAdapter(Command).validate_python(dict(id=uuid4(), epoch=state.epoch, revision=state.revision,
                                                        action=action, **fields))

    def batch(self, **changes):
        return self.command("library", operation={**self.op, **changes})

    def test_append_during_service_and_replay(self):
        self.store.apply(self.command("arm", value=True))
        before, _ = self.store.apply(self.command("publish", targets="program", slide_id="welcome"))
        command = self.batch()
        after, changed = self.store.apply(command)
        self.assertTrue(changed)
        self.assertFalse(self.store.apply(command)[1])
        self.assertEqual(after.program, before.program)
        self.assertEqual(after.outputs, before.outputs)
        self.assertEqual(after.plan, before.plan)
        self.assertEqual(after.library.item_id, before.library.item_id)
        self.assertEqual(after.library.items[:-2], before.library.items)
        rows = [self.store.library.presentation(i.presentation_id) for i in after.library.items[-2:]]
        self.assertEqual([r["title"] for r in rows], ["Начало", "Песня"])
        slides = json.loads(rows[0]["slides"])
        self.assertEqual([s["text"] for s in slides], ["А 1", "А 2"])
        self.assertEqual([s["parallel_text"] for s in slides], ["Б 1", "Б 2"])

    def test_rollback_and_wrong_plan(self):
        before = self.store.state.model_dump()
        with self.assertRaisesRegex(InvalidCommand, "Сменился план"):
            self.store.apply(self.batch(plan_id="other"))
        self.op["passages"][1]["last"] = 2
        with self.assertRaises(InvalidCommand):
            self.store.apply(self.batch())
        self.assertEqual(before, self.store.state.model_dump())
        view = self.store.state.library
        self.assertEqual(view, self.store.library.view(view.plan_id, view.presentation_id, view.item_id))
