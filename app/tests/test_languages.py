import json
from pathlib import Path
import sqlite3
from tempfile import TemporaryDirectory
from unittest import TestCase
from uuid import uuid4

from pydantic import TypeAdapter, ValidationError

from backend.catalog.agape import parse_song
from backend.catalog.cache import Entry, Setlist, Snapshot, Song, read_cache, save_snapshot
from backend.catalog.rehearse import rehearse
from backend.domain import Command, output_frame
from backend.store import Conflict, Store
from backend.transitions import InvalidCommand


def fixture():
    data = json.loads(Path(__file__).with_name("fixtures").joinpath("phrases-v1.json").read_text(encoding="utf8"))
    return Song.model_validate(parse_song(data["id"], data)["song"])


def slides(song):
    primary = dict(x=40,y=30,width=1840,height=230,font="Arial",size=80,color="#ffffff")
    for index, phrase in enumerate(song.phrasesV1.phrases):
        variants = {}
        for a, text in phrase.texts.items():
            for b, translation in phrase.texts.items():
                extra = [] if a == b else [dict(primary, y=310, text=translation)]
                layout = dict(width=1920,height=720,primary=primary,additional=extra)
                variants[a if a == b else a+"-"+b] = dict(text=text,composition=layout)
        yield dict(id=str(index), song_id="song", section=phrase.section, kind="song", title=song.title,
                   text=phrase.texts["ru"], style=dict(composition=variants["ru-kk"]["composition"]),
                   view=dict(transition="fade"),
                   languages=dict(phrase=phrase,pair="ru-kk",variants=variants,revision=1,
                                  sourceHash=song.phrasesV1.sourceHash))


class Languages(TestCase):
    def setUp(self):
        folder = TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.path = Path(folder.name)/"test.sqlite3"
        self.store = Store(self.path)
        self.addCleanup(lambda: self.store.close())
        self.song = fixture()
        self.listing = Setlist(id="test", branch="branch", updated="1", title="План", type="shared",
                               items=[Entry(song=self.song.id,order=i,position_id=str(i)) for i in [1,2]])
        self.store.library.agape_scope = "scope"
        self.sync()
        entry = dict(external=self.song.id, version=self.song.version, slides=list(slides(self.song)))
        self.add = dict(kind="catalog_add", scope="scope", mode="append", entries=[entry,entry],
                        setlist_id="test", new_plan="План")
        self.library(**self.add)
        self.first, self.second = self.store.state.library.items

    def sync(self):
        save_snapshot(self.store.db, "scope", "branch", Snapshot(songs=[self.song], lists=[self.listing]))

    def cmd(self, action, **fields):
        state = self.store.state
        return TypeAdapter(Command).validate_python(dict(action=action, id=uuid4(), epoch=state.epoch,
                                                          revision=state.revision, **fields))

    def send(self, action, **fields):
        return self.store.apply(self.cmd(action, **fields))[0]

    def library(self, **operation):
        if operation["kind"] == "catalog_add":
            operation["plan_id"] = self.store.state.library.plan_id
        return self.send("library", operation=operation)

    def switch(self, slide="0", order="kk-ru", surface="program"):
        return self.cmd("languages",slide_id=slide,item_id=self.first.id,pair=order,
                        presentation_id=self.first.presentation_id,surface=surface)

    def test_snapshot_and_race(self):
        self.send("arm",value=True)
        before = self.send("publish",targets="program",slide_id="0",autoplay={"seconds":30})
        swap = self.switch()
        changed, applied = self.store.apply(swap)
        self.assertTrue(applied)
        self.assertEqual(changed.advance_ms, before.advance_ms)
        self.assertEqual(changed.program.base.take_id,before.program.base.take_id)
        self.assertEqual(changed.outputs["obs"],before.outputs["obs"])
        self.assertEqual(changed.outputs["stage"].base_next.text,"Бірге ән саламыз")
        self.assertFalse(changed.outputs["stage"].base.style.composition.additional)
        self.assertIsNone(output_frame(changed,"audience").material.languages)
        self.assertFalse(self.store.apply(swap)[1])
        self.store.apply(self.switch(order="ru-en",surface="obs"))
        stale = self.switch(order="ru-kk")
        new = self.send("publish",targets="program",slide_id="1")
        self.assertEqual(new.program.base.text,"Бірге ән саламыз")
        self.assertEqual(new.outputs["obs"].base.style.composition.additional[0].text,"Together we sing")
        with self.assertRaises(Conflict):
            self.store.apply(stale)
        with self.assertRaises(InvalidCommand):
            self.store.apply(self.switch())
        self.assertEqual(new,self.store.state)

    def test_frozen_and_other_open_song(self):
        self.send("arm",value=True)
        self.send("publish",targets="program",slide_id="0")
        self.send("freeze",targets=["audience"],value=True)
        held = output_frame(self.store.state,"audience").material
        self.library(kind="create_presentation",title="Другая")
        self.store.apply(self.switch())
        self.assertEqual(output_frame(self.store.state,"audience").material,held)
        self.send("black",targets=["audience"],value=True)
        self.assertEqual(output_frame(self.store.state,"audience").mode,"black")
        self.send("black",targets=["audience"],value=False)
        self.send("freeze",targets=["audience"],value=False)
        self.assertTrue(output_frame(self.store.state,"audience").material.text.startswith("Өзен"))

    def test_repeat_rename_new_id_restart(self):
        self.library(kind="item_languages",item_id=self.second.id,pair="en-ru")
        self.song.title = "Другое имя"
        other = self.song.model_copy(update={"id":"other"})
        save_snapshot(self.store.db,"scope","branch",Snapshot(songs=[self.song,other],lists=[]))
        by_id = {s["id"]:s for s in read_cache(self.store.db,"scope")["songs"]}
        self.assertFalse(by_id[self.song.id]["changed"])
        self.assertIsNone(by_id["other"]["presentation"])
        data = self.library(kind="catalog_add",scope="scope",mode="append",
                            entries=[dict(external=self.song.id,version=self.song.version)])
        self.assertEqual(data.library.items[-1].presentation_id,self.first.presentation_id)
        self.store.close()
        self.store = Store(self.path)
        self.assertEqual(self.store.state.library.items,data.library.items)
        shown = self.send("publish",targets="program",item_id=self.second.id,slide_id="0")
        self.assertTrue(shown.program.base.text.startswith("Light"))

    def test_stable_setlist_update(self):
        self.library(kind="item_languages",item_id=self.first.id,pair="ru-en")
        local = self.library(kind="create_presentation",title="Местная",add_to_plan=True).library.item_id
        self.listing.items[0].order = 3
        self.listing.items.reverse()
        self.sync()
        changed = self.library(**dict(self.add,new_plan=None,update_setlist=True,expected_positions=["2","1"]))
        self.assertEqual([i.id for i in changed.library.items],[self.second.id,self.first.id,local])
        self.assertEqual(changed.library.items[1].song_pair,"ru-en")
        self.assertEqual(len(changed.library.plans),3)
        with self.assertRaises(InvalidCommand):
            self.library(**dict(self.add,new_plan=None,update_setlist=True,expected_positions=["1","2"]))

    def test_migration_read_only_and_restore(self):
        self.store.db.executescript("DROP TABLE item_languages; DROP TABLE song_bindings; PRAGMA user_version=13;")
        self.store.close()
        for version in (13,12):
            if version == 12:
                with sqlite3.connect(self.path) as db:
                    db.executescript("DROP TABLE song_family_members; PRAGMA user_version=12;")
                db.close()
            result = rehearse(self.path)
            self.assertEqual(result["schema"], version)
            target = self.path.with_name(str(version)+".sqlite3")
            self.assertEqual(result,rehearse(self.path,target))
            store = Store(target)
            try:
                self.assertEqual(store.state.plan,self.store.state.plan)
                self.assertEqual(rehearse(target)["counts"],result["counts"])
            finally:
                store.close()
            self.assertEqual(rehearse(self.path)["schema"], version)

    def test_mixed_translation_requires_exact_section(self):
        from backend.catalog.agape import with_attachments
        source = self.song.model_copy(update={"id":"other"})
        block = dict(sourceSongUuid="other", blockIndex=0, blockType="Припев")
        variants = {}
        def make(words):
            identifier = with_attachments(self.song, [block], {"other":[("Припев", words)]},
                                          variants, {"other":source})
            return variants[identifier]
        mixed = make("Вместе мы поём")
        self.assertEqual(mixed.phrasesV1.phrases[-1].texts["kk"],"Бірге ән саламыз")
        self.assertNotEqual(mixed.phrasesV1.phrases[-1].id, mixed.phrasesV1.phrases[1].id)
        self.assertIsNone(make("Похожий припев").phrasesV1)

    def test_manual_binding_and_undo(self):
        other = self.song.model_copy(update={"id":"replacement"})
        save_snapshot(self.store.db,"scope","branch",Snapshot(songs=[other],lists=[]))
        fields = dict(kind="bind_song", external=other.id, scope="scope", version=other.version,
                      presentation_id=self.first.presentation_id)
        def lookup():
            return next(s for s in read_cache(self.store.db,"scope")["songs"] if s["id"]==other.id)
        self.library(**fields,unlink=False)
        self.assertTrue(lookup()["manual"])
        self.assertEqual(lookup()["presentation"],self.first.presentation_id)
        self.library(**fields,unlink=True)
        self.assertIsNone(lookup()["presentation"])

    def test_relabelled_language_leaves_the_plan_choice(self):
        self.library(kind="open_presentation", presentation_id=self.first.presentation_id, item_id=self.first.id)
        for item, pair in ((self.first, "ru-kk"), (self.second, "kk")):
            self.library(kind="item_languages", item_id=item.id, pair=pair)
        before = self.store.state.plan
        after = []
        for slide in before:
            data = slide.languages
            texts = {("de" if code == "ru" else code): text for code, text in data.phrase.texts.items()}
            variants = {"-".join("de" if code == "ru" else code for code in key.split("-")): value
                        for key, value in data.variants.items()}
            phrase = data.phrase.model_copy(update=dict(original="de", texts=texts))
            languages = data.model_copy(update=dict(phrase=phrase, pair="de-kk", variants=variants))
            after.append(slide.model_copy(update=dict(languages=languages)))
        self.send("save_deck", presentation_id=self.first.presentation_id, before=before, slides=after)
        self.assertEqual([item.song_pair for item in self.store.state.library.items], [None, "kk"])
        self.send("arm", value=True)
        self.send("publish", targets="program", slide_id=after[0].id)
        shown = self.store.state.program.base
        self.assertEqual([shown.text, shown.style.composition.additional[0].text],
                         [after[0].languages.phrase.texts["de"], after[0].languages.phrase.texts["kk"]])

    def test_fallback_and_missing_variant(self):
        self.send("arm",value=True)
        self.send("publish",targets="program",slide_id="0")
        self.store.apply(self.switch(order="ky-en"))
        self.assertTrue(self.store.state.program.base.text.startswith("Light"))
        self.assertFalse(self.store.state.program.base.style.composition.additional)
        del self.store.state.program.base.languages.variants["kk-ru"]
        previous = self.store.state.model_copy(deep=True)
        with self.assertRaises(InvalidCommand):
            self.store.apply(self.switch())
        self.assertEqual(previous,self.store.state)

    def test_source_integrity(self):
        self.assertFalse(self.song.stale_phrases)
        data = self.song.model_dump()
        data["text"] += "!"
        self.assertTrue(Song.model_validate(data).stale_phrases)
        data["phrasesV1"]["phrases"][-1]["texts"]["en"] = "Other"
        with self.assertRaises(ValidationError):
            Song.model_validate(data)
