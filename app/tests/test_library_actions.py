from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import TestCase
from uuid import uuid4

from pydantic import TypeAdapter

from backend.domain import Command
from backend.store import Store
from backend.transitions import InvalidCommand


class ActionsTest(TestCase):
    def setUp(self):
        tmp = TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.store = Store(Path(tmp.name) / "actions.sqlite3")
        self.addCleanup(self.store.close)
        self.commands = TypeAdapter(Command)
        self.store.state.program.base = self.store.state.plan[0]
        self.store.state.program.base_next = self.store.state.plan[1]
        self.before = self.store.state.model_copy(deep=True)

    def run_action(self, kind, **args):
        state = self.store.state
        command = self.commands.validate_python(dict(id=uuid4(), epoch=state.epoch, revision=state.revision,
            action="library", operation=dict(kind=kind, **args)))
        updated, ok = self.store.apply(command)
        self.assertTrue(ok)
        self.assertFalse(self.store.apply(command)[1])
        self.assertEqual(self.before.program, updated.program)
        self.assertEqual(self.before.outputs, updated.outputs)
        return updated.library

    def test_repeat_transfer_and_delete(self):
        base = self.before.library
        pid = base.presentation_id
        view = self.run_action("catalog_add", mode="append", plan_id=base.plan_id,
                               entries=[dict(presentation=pid)])
        second = view.items[1].id
        target = self.run_action("duplicate_plan",id=base.plan_id,title="Вечер").plans[-1]
        self.assertEqual(target.count,2)
        with self.assertRaises(InvalidCommand):
            self.run_action("transfer_item",plan_id=base.plan_id,item_id=second,destination="missing")
        view = self.run_action("transfer_item",plan_id=base.plan_id,item_id=second,destination=target.id)
        self.assertEqual(view.items,base.items)
        self.assertEqual(view.item_id,base.item_id)
        self.assertEqual(self.store.library.items(target.id)[-1]["id"],second)
        with self.assertRaises(InvalidCommand):
            self.run_action("delete_presentation",id=pid)
        self.run_action("delete_plan",id=target.id)
        empty = self.run_action("delete_plan",id=base.plan_id)
        self.assertEqual(len(empty.plans),1)
        self.assertEqual(empty.items,[])
        self.assertEqual(empty.presentations[0].uses,0)
        self.assertFalse(self.run_action("delete_presentation",id=pid).presentations)

    def test_folders_and_resize_copy(self):
        folder = self.run_action("create_folder", title="Служба").folders[0]
        self.run_action("create_folder",title="Дети")
        with self.assertRaises(InvalidCommand):
            self.run_action("rename_folder",id=folder.id,title="  дети  ")
        base = self.before.library
        entry = dict(title="Утро", frames=[dict(section="Куплет",text="Текст")])
        view = self.run_action("catalog_add",mode="append",plan_id=base.plan_id,new_plan="Новый",
                               entries=[entry])
        original = view.presentation_id
        self.run_action("move_presentation",presentation_id=original,folder_id=folder.id)
        copied = self.run_action("duplicate_presentation",id=original,item_id=view.item_id,title="Копия")
        pid = copied.items[1].presentation_id
        self.assertNotEqual(pid,original)
        self.assertEqual(copied.presentations[-1].folder_id,folder.id)
        self.run_action("resize_presentation",id=pid,width=1280,height=720)
        old = self.store.state.plan[0]
        self.run_action("open_presentation",presentation_id=pid,item_id=copied.items[1].id)
        slide = self.store.state.plan[0]
        self.assertNotEqual(slide.id,old.id)
        layout = slide.style.composition
        self.assertEqual(old.style.composition.width,1920)
        self.assertEqual(layout.width,1280)
        self.assertAlmostEqual(layout.primary.y + layout.primary.height/2,360)
        self.assertAlmostEqual(layout.primary.size,old.style.composition.primary.size*2/3)
        view = self.run_action("delete_folder",id=folder.id)
        self.assertTrue(all(p.folder_id is None for p in view.presentations))
