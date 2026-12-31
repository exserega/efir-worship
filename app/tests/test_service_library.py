import tempfile
import unittest
from contextlib import closing
from pathlib import Path

from pydantic import ValidationError

from backend.domain import Material
from backend.song_layout import TextEffects
from backend.media_playlists import read_playlists
from backend.store import Store
from pilot.import_backgrounds import import_tree
from pilot.import_library import prepare_slides


class ServiceLibraryTest(unittest.TestCase):
    def test_text_effects_preserve_old_shape_and_validate_new_parameters(self):
        layer = dict(enabled=True, color="#123456", amount=37)
        old = dict(shadow=layer, outline=layer, background=layer)
        self.assertEqual(TextEffects.model_validate(old).model_dump(), old)
        modern = dict(old, shadow=dict(layer, angle=-60, blur=0), background=dict(layer, spread=14, radius=100),
                      accent=dict(kind="split", amount=9, color="#123456"), curve=-50)
        value = TextEffects.model_validate(modern)
        self.assertEqual(TextEffects.model_validate_json(value.model_dump_json()).model_dump(), modern)
        for patch in [dict(curve=101), dict(accent=dict(modern["accent"], kind="unknown")),
                      dict(shadow=dict(layer, angle=181)), dict(background=dict(layer, radius=-1))]:
            with self.assertRaises(ValidationError):
                TextEffects.model_validate({**old, **patch})

    def test_source_order_and_secondary_text_survive_serialization(self):
        box = {"bounds": {"origin": {"y": 40}, "size": {"width": 900, "height": 200}},
               "font": {"family": "Arial", "size": 36}, "text": "Екінші жол"}
        cue = {"enabled": True, "id": "s", "actions": ["ACTION_TYPE_PRESENTATION_SLIDE"],
               "size": {"width": 1920, "height": 720}, "layers": [box, {**box, "text": "Строка\nдва",
                                                                       "font": {"family": "Arial", "size": 60}}]}
        blank = {**cue, "id": "b", "layers": [], "graphic": False}
        group = {"group": {"uuid": {"string": "g"}, "name": "Припев", "color": {"blue": 1}},
                 "cueIdentifiers": [{"string": "s"}, {"string": "b"}]}
        doc = {"groups": [group], "cues": [cue, blank], "arrangements": [
            {"uuid": {"string": "a"}, "groupIdentifiers": [{"string": "g"}, {"string": "g"}]}]}
        slides = prepare_slides(doc, "a", "song")
        self.assertEqual([s.text for s in slides], ["Строка\nдва", "", "Строка\nдва", ""])
        self.assertEqual(len({s.id for s in slides}), 4)
        material = Material.model_validate_json(slides[0].model_dump_json())
        self.assertEqual(material.style.composition.additional[0].text, "Екінші жол")
        box = material.style.composition.primary
        self.assertNotIn("sizing", box.model_dump())
        formatting = dict(italic=True, underline=True, strike=True, opacity=63, entrance="rise")
        self.assertTrue(formatting.keys().isdisjoint(box.model_dump()))
        modern = type(box).model_validate({**box.model_dump(), **formatting})
        self.assertEqual(type(box).model_validate_json(modern.model_dump_json()), modern)
        for invalid in ({"opacity": 101}, {"opacity": -1}, {"entrance": "unknown"}):
            with self.assertRaises(ValidationError):
                type(box).model_validate({**box.model_dump(), **invalid})
        for sizing in ("auto", "wrap"):
            sized = type(box).model_validate({**box.model_dump(), "sizing": sizing})
            self.assertEqual(sized.model_dump()["sizing"], sizing)
        with self.assertRaises(ValidationError):
            type(box).model_validate({**box.model_dump(), "sizing": "unknown"})
        self.assertEqual(material.style.section_color, "#0000ff")
        with self.assertRaises(ValidationError):
            Material(kind="text", title="Текст", text="")

    def test_version_four_media_tree_preserves_order_repeats_and_missing(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            db_path = root / "репетиция.sqlite3"
            with closing(Store(db_path)) as store, store.db:
                store.db.execute("DROP TABLE media_playlist_sources")
                store.db.execute("PRAGMA user_version=4")
            (root / "фон.png").write_bytes(b"\x89PNG\r\n\x1a\n" + b"data")
            def item(name):
                return {"name": name, "cue": {"actions": [{"isEnabled": True, "media": {"element": {
                    "url": {"local": {"root": "ROOT_SHOW", "path": name}}}}}]}}
            leaf = {"uuid": {"string": "list"}, "name": "Фоны",
                    "items": {"items": [item("фон.png"), item("пропуск.png"), item("фон.png")]}}
            doc = {"rootNode": {"playlists": {"playlists": [{"uuid": {"string": "folder"}, "name": "Служба",
                                                              "playlists": {"playlists": [leaf]}}]}}}
            with closing(Store(db_path)) as store:
                for _ in range(2):
                    issues = []
                    import_tree(store, doc, root, None, issues)
                    self.assertEqual(len(issues), 1, issues)
                rows = read_playlists(store.db)[0].children[0].entries
                self.assertEqual([r.name for r in rows], ["фон.png", "пропуск.png", "фон.png"])
                self.assertEqual(rows[0].asset_id, rows[2].asset_id)
                self.assertIsNone(rows[1].asset_id)
                self.assertEqual(len(store.media.list()), 1)
