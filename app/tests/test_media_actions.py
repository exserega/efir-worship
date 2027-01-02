import asyncio
import json
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import TestCase
from unittest.mock import Mock, patch
from uuid import UUID, uuid4

from backend.domain import output_frame
from backend.media import MediaError
from backend.media_actions import ShelfChange, change_shelf, entries
from backend.media_api import reveal_media
from backend.media_options import MediaOptions
from backend.media_playback import deadline
from backend.store import SCHEMA_VERSION, Store
from backend.transitions import InvalidCommand
from test_media import apply, stream, PNG


class ShelfTest(TestCase):
    def setUp(self):
        tmp = TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.path = Path(tmp.name) / "shelf.sqlite3"
        self.store = Store(self.path)
        self.addCleanup(lambda: self.store.close())
        self.picture = asyncio.run(self.store.media.import_stream("Весна.png", stream(PNG), len(PNG)))
        video = b"\0\0\0\x18ftypmp42" + bytes(64)
        self.clip = asyncio.run(self.store.media.import_stream("Альфа.mp4", stream(video), len(video)))

    def edit(self, asset, kind, **values):
        return ShelfChange(id=uuid4(), asset_id=asset.id, view=values.pop("view", "all"),
                           key=values.pop("key", asset.id), kind=kind, **values)

    def save(self, asset, follow="", **options):
        change = self.edit(asset, "save", name=asset.name, previous_name=asset.name, follow=follow,
                           previous=asset.options, previous_source=asset.source_id, options=MediaOptions(**options))
        change_shelf(self.store, change)
        return self.store.media.resolve(asset.id)[0]

    def show(self, asset):
        return apply(self.store, "background", targets="program", asset_id=asset.id, view="all",
                     entry=asset.id, clip=bool(asset.options and asset.options.foreground))

    def test_fragment_properties_and_originals_keep_the_live_snapshot(self):
        self.show(self.picture)
        before = self.store.state.model_copy(deep=True)
        picture = self.save(self.picture, crop=[5.125, 8, 15, 0], blur=6, hue=-35, invert=True)
        self.assertEqual(picture.options.crop, (5.125, 8, 15, 0))
        self.assertEqual(self.store.state, before)
        with self.assertRaises(MediaError):
            self.save(picture, crop=[80, 0, 20, 0])
        with self.assertRaises(MediaError):
            self.save(picture, markers=[dict(at=0, label="Вступление")])
        data = b"fLaC" + bytes(64)
        track = asyncio.run(self.store.media.import_stream("Тест.flac", stream(data), len(data), scope="audio"))
        def save(**settings):
            change_shelf(self.store, self.edit(track, "save", view="audio", name=track.name, previous_name=track.name,
                                               previous=track.options, options=MediaOptions(duration=8, **settings)))
        for settings in (dict(start=3, stop=3), dict(stop=10), dict(markers=[dict(at=9, label="За границей")])):
            with self.assertRaises(MediaError):
                save(**settings)
        save(start=2.5, stop=5, rate=1.25, markers=[dict(at=3, label="Выход", color="gold")])
        saved = self.store.media.resolve(track.id)[0].options
        self.assertEqual((saved.start, saved.stop, saved.rate, saved.markers[0].label), (2.5, 5, 1.25, "Выход"))
        self.assertEqual(self.store.state, before)
        self.assertNotIn("markers", MediaOptions().model_dump())

    def test_sort_only_accepts_complete_permutation(self):
        keys = list(entries(self.store, "all"))
        for bad in (keys[:1], [keys[0], keys[0]], [keys[0], "unknown"]):
            with self.assertRaises(MediaError):
                change_shelf(self.store, self.edit(self.picture, "sort", order="custom", sequence=bad))
        cmd = self.edit(self.picture, "sort", order="custom", sequence=keys[::-1])
        change_shelf(self.store, cmd)
        change_shelf(self.store, cmd)
        self.assertEqual(list(entries(self.store, "all")), keys[::-1])

    def test_audio_scoping_retry_conflict_and_playlist_removal(self):
        from backend.media_playlists import operator_playlists
        data = b"fLaC" + bytes(64)
        file = asyncio.run(self.store.media.import_stream("Песня.flac", stream(data), len(data), scope="audio"))
        node = dict(id="playlist", name="Служение", entries=[
            dict(key=k, name="Песня", asset_id=file.id) for k in ("first", "second")])
        with self.store.db as db:
            db.execute("INSERT INTO media_playlist_sources VALUES (?,?)", ("ProPresenter/Audio", json.dumps([node])))
        self.show(self.picture)
        before = self.store.state.model_copy(deep=True)
        for asset, view, kind in [(file, "all", "delete"), (self.picture, "audio", "delete"),
                                  (file, "audio", "move"), (file, "audio", "duplicate")]:
            with self.assertRaises(MediaError):
                change_shelf(self.store, self.edit(asset, kind, view=view))
        cmd = self.edit(file, "save", view="audio/playlist", key="first", previous_name=file.name,
                        name="Вступление", options=MediaOptions(audio_playback="loop", sound_effect=True))
        self.assertEqual(change_shelf(self.store, cmd), "first")
        self.assertEqual(change_shelf(self.store, cmd), "first")
        with self.assertRaises(MediaError):
            change_shelf(self.store, cmd.model_copy(update={"id": uuid4(), "name": "Конфликт"}))
        self.assertEqual(self.store.media.list("audio")[0].options, cmd.options)
        conflict = self.edit(file, "save", view="audio", previous_name=cmd.name, previous=cmd.options,
                             name=cmd.name, options=MediaOptions(sound_effect=True, audio_playback="next"))
        change_shelf(self.store, conflict)
        self.assertEqual(self.store.media.list("audio")[0].options.audio_playback, "once")
        change_shelf(self.store, self.edit(file, "delete", view="audio/playlist", key="second"))
        rows = operator_playlists(db, "audio")[0].entries
        self.assertEqual([(row.name, row.key) for row in rows], [("Вступление", "first")])
        self.assertTrue(self.store.media.list("audio")[0].options.sound_effect)
        change_shelf(self.store, self.edit(file, "delete", view="audio"))
        self.assertFalse(operator_playlists(db, "audio")[0].entries)
        self.assertFalse(self.store.media.list("audio"))
        self.assertEqual(self.store.media.resolve(file.id)[1].read_bytes(), data)
        self.assertEqual(self.store.state, before)

    def test_v6_upgrade_preserves_original_and_legacy_command(self):
        self.show(self.picture)
        with self.store.db as db:
            for table in ("media_options", "media_changes", "media_hidden_entries", "media_follows"):
                db.execute("DROP TABLE " + table)
            db.execute("PRAGMA user_version=6")
        self.store.close()
        self.store = Store(self.path)
        self.assertEqual(self.store.db.execute("PRAGMA user_version").fetchone()[0], SCHEMA_VERSION)
        self.assertEqual(self.store.media.resolve(self.picture.id)[1].read_bytes(), PNG)
        self.assertEqual(self.store.media.list(), [self.clip, self.picture])
        self.assertIsNone(self.store.state.program.media.asset.options)
        self.assertFalse(self.store.state.armed)

    def test_duplicate_retry_archive_and_settings_are_independent(self):
        original = self.save(self.picture, fit="fill", alpha="premultiplied")
        cmd = self.edit(original, "duplicate", anchor=original.id)
        key = change_shelf(self.store, cmd)
        self.assertEqual(key, change_shelf(self.store, cmd))
        with self.assertRaises(MediaError):
            change_shelf(self.store, cmd.model_copy(update={"kind": "delete"}))
        self.assertEqual(len(self.store.media.list()), 3)
        copy, path = self.store.media.resolve(key)
        self.assertEqual(copy.options, original.options)
        self.assertEqual(path.name, original.id)
        self.save(copy, fit="cover")
        self.assertEqual(self.store.media.resolve(original.id)[0].options.fit, "fill")
        change_shelf(self.store, self.edit(original, "delete"))
        self.assertEqual(self.store.media.resolve(key)[1].read_bytes(), PNG)
        self.assertNotIn(original.id, entries(self.store, "all"))

    def test_imported_positions_and_cut_to_collection(self):
        playlist = str(uuid4())
        source = dict(id=playlist, name="Зал", entries=[dict(name="Озеро", asset_id=self.picture.id)] * 2)
        with self.store.db as db:
            db.execute("INSERT INTO media_playlist_sources VALUES (?,?)", ("test", json.dumps([source])))
        view = "playlist/" + playlist
        first, second = entries(self.store, view)
        folder = "collection/" + self.store.media_collections.create("Фоны").id
        change_shelf(self.store, self.edit(self.picture, "move", view=view, key=first, destination=folder))
        self.assertEqual(list(entries(self.store, view)), [second])
        self.assertIn(self.picture.id, entries(self.store, folder))
        change_shelf(self.store, self.edit(self.picture, "delete", view=folder))
        self.assertTrue(self.picture.id in entries(self.store, "all"))
        self.assertEqual(entries(self.store, folder), {})
        change_shelf(self.store, self.edit(self.picture, "sort", order="size"))
        self.assertEqual(list(entries(self.store, "all"))[0], self.clip.id)

    def test_timing_snapshot_manual_priority_and_freeze(self):
        picture = self.save(self.picture, foreground=True, duration=1, end="clear")
        clip = self.save(self.clip, follow="next", duration=10, start=1, stop=4, playback="count",
                         count=3, rate=1.5, delay=1, end="fade_black", transition_ms=400)
        apply(self.store, "arm", value=True)
        apply(self.store, "publish", targets="program", slide_id="welcome")
        self.show(clip)
        state = apply(self.store, "freeze", targets=["audience"], value=True)
        current = state.program.media
        self.assertEqual(deadline(current), current.start_ms + 6400)
        self.assertEqual(state.program.base_id, "welcome")
        self.save(picture, foreground=False)
        self.assertEqual(self.store.state, state)
        self.assertFalse(self.store.advance_timed_layers(deadline(current) - 1))
        self.assertTrue(self.store.advance_timed_layers(deadline(current)))
        updated = self.store.state
        self.assertEqual(updated.program.media.asset.id, picture.id)
        self.assertIsNone(updated.program.base_id)
        self.assertEqual(output_frame(updated, "audience").media.asset.id, clip.id)
        self.assertEqual(output_frame(updated, "stage").media.asset.id, picture.id)
        self.assertIsNone(output_frame(updated, "scripture").media)
        self.assertTrue(self.store.advance_timed_layers(deadline(updated.program.media)))
        self.assertIsNone(self.store.state.program.media)
        self.show(clip)
        apply(self.store, "publish", targets="program", slide_id="prayer")
        self.assertFalse(self.store.state.program.media.pending)
        self.store.advance_timed_layers(deadline(self.store.state.program.media))
        self.assertEqual(self.store.state.program.base_id, "prayer")
        self.assertTrue(self.store.state.program.media.finished)

    def test_pause_and_manual_clear_cancel_follow(self):
        clip = self.save(self.clip, follow=self.picture.id, playback="time", duration=12, seconds=2)
        self.show(clip)
        state = apply(self.store, "media_transport", targets="program", operation="pause")
        self.assertIsNone(deadline(state.program.media))
        self.assertFalse(self.store.advance_timed_layers(state.program.media.start_ms + 5000))
        apply(self.store, "media_transport", targets="program", operation="resume")
        apply(self.store, "background", targets="program", asset_id=None)
        self.assertFalse(self.store.advance_timed_layers(state.program.media.start_ms + 6000))

    def test_transport_isolates_another_video_and_preserves_text(self):
        data = b"\0\0\0\x18ftypmp42" + bytes(80)
        other = asyncio.run(self.store.media.import_stream("Другой.mp4", stream(data), len(data)))
        apply(self.store, "arm", value=True)
        for target in ("audience", "obs"):
            apply(self.store, "screen", surface=target, value=True)
        apply(self.store, "publish", targets="program", slide_id="welcome")
        first = self.show(self.clip)
        live = apply(self.store, "background", targets=["obs"], asset_id=other.id, clip=True)
        legacy = apply(self.store, "media_transport", targets="program", operation="pause")
        self.assertIsNotNone(legacy.program.media.paused_ms)
        self.assertEqual(legacy.outputs["obs"], live.outputs["obs"])
        apply(self.store, "media_transport", targets="program", operation="resume")
        for operation in ("pause", "resume", "restart", "stop"):
            with self.assertRaises(InvalidCommand):
                apply(self.store, "media_transport", targets="program", operation=operation, asset_id=other.id)
            updated = apply(self.store, "media_transport", targets="program", operation=operation, asset_id=self.clip.id)
            self.assertEqual(updated.outputs["obs"], live.outputs["obs"])
            self.assertEqual(updated.program.base, first.program.base)
            self.assertEqual(updated.outputs["audience"].base_next, first.outputs["audience"].base_next)
            self.assertEqual(updated.outputs["audience"].media, updated.program.media)
            if operation == "pause":
                self.assertIsNotNone(updated.program.media.paused_ms)
        self.assertIsNone(updated.program.media)
        with self.assertRaises(InvalidCommand):
            apply(self.store, "media_transport", targets=["obs"], operation="stop")
        apply(self.store, "media_transport", targets=["obs"], operation="stop", asset_id=other.id)
        self.assertIsNone(self.store.state.outputs["obs"].media)

    def test_retrigger_loop_and_unexpected_follow(self):
        first = self.show(self.clip).program.media
        self.assertEqual(self.show(self.clip).program.media.start_ms, first.start_ms)
        self.save(self.clip, follow="next", duration=2, playback="once")
        with self.assertRaises(InvalidCommand):
            apply(self.store, "background", targets="program", asset_id=self.clip.id,
                  view="all", entry=self.clip.id, follow="")
        self.assertEqual(self.store.state.program.media, first)

    def test_conflict_and_invalid_options(self):
        with self.assertRaises(MediaError):
            self.save(self.clip, duration=2, stop=5)
        with self.assertRaises(MediaError):
            self.save(self.clip, duration=2, follow="next", playback="loop")
        self.save(self.clip, duration=2)
        with self.assertRaises(MediaError):
            self.save(self.clip, duration=2, playback="once")

    @patch("backend.media_api.subprocess.Popen")
    def test_reveal_uses_library_path_only(self, launch):
        request = Mock(headers={"host": "localhost", "origin": "http://localhost"})
        request.app.state.store = self.store
        with patch("backend.media_api.os") as system:
            system.name = "nt"
            system.path.join.return_value = "explorer.exe"
            asyncio.run(reveal_media(UUID(self.clip.id), request))
        launch.assert_called_once_with(["explorer.exe", "/select,", str(self.store.media.directory / self.clip.id)])

    def test_replace_source_keeps_live_version_copy_and_asset_key(self):
        asset = self.save(self.picture, fit="fill")
        copy_id = change_shelf(self.store, self.edit(asset, "duplicate"))
        self.show(asset)
        before = self.store.state.model_copy(deep=True)
        data = PNG + b"replacement"
        source = asyncio.run(self.store.media.import_stream(
            "Новый.png", stream(data), len(data), replacement_for="image"))
        self.assertNotIn(source.id, entries(self.store, "all"))
        change = self.edit(asset, "save", name=asset.name, previous_name=asset.name,
                           previous=asset.options, options=asset.options, replacement=source.id)
        for _ in range(2):
            self.assertEqual(change_shelf(self.store, change), asset.id)
        item, path = self.store.media.resolve(asset.id)
        self.assertEqual(item.source_id, source.id)
        self.assertEqual(path.read_bytes(), data)
        self.assertEqual(self.store.media.resolve(copy_id)[1].read_bytes(), PNG)
        self.assertEqual(self.store.state, before)
        self.assertEqual((self.store.media.directory / asset.id).read_bytes(), PNG)
        with self.assertRaises(MediaError):
            self.save(asset, fit="cover")
        self.show(item)
        self.assertEqual(self.store.state.program.media.asset.source_id, source.id)

    def test_reject_wrong_type_and_invalid_poster_without_changing_settings(self):
        with self.assertRaises(MediaError):
            asyncio.run(self.store.media.import_stream("кадр.png", stream(PNG), len(PNG), replacement_for="video"))
        with self.assertRaises(MediaError):
            self.save(self.picture, poster_time=0)
        with self.assertRaises(MediaError):
            self.save(self.clip, duration=10, poster_time=10)
        self.assertEqual(self.store.media.list(), [self.clip, self.picture])

    def test_probe_reorders_video_timestamps_and_reports_hdr(self):
        from backend.media_details import parse_details
        details = parse_details(self.path, {
            "streams": [{"avg_frame_rate": "30000/1001", "color_transfer": "smpte2084"}],
            "packets": [{"pts_time": str(t)} for t in (5, 5.113, 5.04, 5.06)],
        })
        self.assertEqual(details.timestamps, [0, .04, .06, .113])
        self.assertEqual(details.dynamic_range, "HDR · PQ")
        self.assertAlmostEqual(details.fps, 29.97, places=3)
