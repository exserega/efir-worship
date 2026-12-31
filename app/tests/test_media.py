import asyncio
import wave
from base64 import b64decode
from contextlib import closing
from io import BytesIO
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import Mock, patch
from uuid import uuid4

from fastapi import HTTPException
from pydantic import TypeAdapter

from backend.domain import Command, output_frame
from backend.media import MediaAsset, MediaCue, MediaError
from backend.media_api import import_media
from backend.store import SCHEMA_VERSION, Store
from backend.transitions import InvalidCommand, video_transport


PNG = b64decode("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a1K0AAAAASUVORK5CYII=")
COMMAND = TypeAdapter(Command)


async def stream(*chunks):
    for chunk in chunks:
        yield chunk


def apply(store, action, **fields):
    return store.apply(COMMAND.validate_python({
        "id": uuid4(), "epoch": store.state.epoch, "revision": store.state.revision, "action": action,
        **fields,
    }))[0]


class MediaTest(unittest.TestCase):
    def test_drop_order_survives_reopen_and_keeps_repeated_playlist_positions(self):
        from backend.media_order import place
        from backend.media_playlists import operator_playlists
        import json

        with TemporaryDirectory() as tmp:
            path = Path(tmp) / "перестановка.sqlite3"
            with closing(Store(path)) as store:
                png = bytes.fromhex("89504e470d0a1a0a") + bytes(16)
                playlist = str(uuid4())
                asset = asyncio.run(store.media.import_stream("фон.png", stream(png), len(png)))
                source = dict(id=playlist, name="Фоны", entries=[dict(name="Фон", asset_id=asset.id)] * 2)
                with store.db:
                    store.db.execute("INSERT INTO media_playlist_sources VALUES (?,?)", ("test", json.dumps([source])))
                uploaded = asyncio.run(store.media.import_stream("новый.png", stream(png), len(png), playlist_id=playlist))
                keys = [e.key for e in operator_playlists(store.db)[0].entries]
                self.assertEqual(len(set(keys)), 3)
                with store.db:
                    place(store.db, "playlist/" + playlist, keys, uploaded.id, keys[0], False)
            with closing(Store(path)) as store:
                self.assertEqual([e.asset_id for e in operator_playlists(store.db)[0].entries],
                                 [uploaded.id, asset.id, asset.id])

    def test_audio_addition_is_scoped_and_survives_restart(self):
        import json
        from backend.media_playlists import operator_playlists

        with TemporaryDirectory() as temp:
            path = Path(temp) / "playlists.sqlite3"
            playlist = str(uuid4()).upper()
            with closing(Store(path)) as store:
                document = json.dumps([dict(id=playlist, name="Воскресенье")])
                with store.db:
                    for source in ("ProPresenter/Audio", "Visual"):
                        store.db.execute("INSERT INTO media_playlist_sources VALUES (?,?)", (source, document))
                audio = b"fLaC" + bytes(64)
                added = asyncio.run(store.media.import_stream("Музыка.flac", stream(audio), len(audio),
                                                             scope="audio", playlist_id=playlist))
                image = asyncio.run(store.media.import_stream("Фото.png", stream(PNG), len(PNG), playlist_id=playlist))
            with closing(Store(path)) as store:
                self.assertEqual([e.asset_id for e in operator_playlists(store.db, "audio")[0].entries], [added.id])
                self.assertEqual([e.asset_id for e in operator_playlists(store.db)[0].entries], [image.id])

    def test_only_audio_ogg_containers_allowed(self):
        from backend.media import detect_type

        head = b"OggS" + bytes(22) + b"\x01\x08"
        for codec in (b"OpusHead", b"\x01vorbis"):
            self.assertEqual(detect_type(head + codec, "audio"), ("audio", "audio/ogg"))
        for data in (head + b"\x80theora", b"OggS", PNG):
            with self.assertRaises(MediaError):
                detect_type(data, "audio")

    def test_audio_is_listed_separately_and_cannot_be_a_background(self):
        raw = BytesIO()
        with wave.open(raw, 'wb') as audio:
            audio.setparams((1, 2, 8000, 0, 'NONE', 'not compressed'))
            audio.writeframes(bytes(1600))
        wav = raw.getvalue()
        with TemporaryDirectory() as directory, closing(Store(Path(directory) / 'preview.sqlite3')) as store:
            with self.assertRaises(MediaError):
                asyncio.run(store.media.import_stream('Дорожка.wav', stream(wav), len(wav)))
            track = asyncio.run(store.media.import_stream('Дорожка.wav', stream(wav), len(wav), scope='audio'))
            self.assertEqual((track.kind, track.content_type), ('audio', 'audio/wav'))
            self.assertEqual(store.media.list(), [])
            self.assertEqual(store.media.list('audio'), [track])
            group = store.media_collections.create('Фоны')
            with self.assertRaises(MediaError):
                store.media_collections.set_membership(group.id, track.id, True)
            apply(store, 'arm', value=True)
            before = store.state.revision
            with self.assertRaises(InvalidCommand):
                apply(store, 'background', targets=['audience'], asset_id=track.id)
            self.assertEqual(store.state.revision, before)
            self.assertIsNone(output_frame(store.state, 'audience').media)

    def test_collection_migration_and_membership_preserve_existing_files(self):
        with TemporaryDirectory() as directory:
            database = Path(directory) / 'preview.sqlite3'
            with closing(Store(database)) as store:
                old_asset = asyncio.run(store.media.import_stream('Озеро.png', stream(PNG), len(PNG)))
                store.db.executescript('DROP TABLE media_memberships; DROP TABLE media_collections; PRAGMA user_version = 2;')

            with closing(Store(database)) as store:
                self.assertEqual(store.db.execute('PRAGMA user_version').fetchone()[0], SCHEMA_VERSION)
                self.assertEqual(store.media.resolve(old_asset.id)[1].read_bytes(), PNG)
                library = store.media_collections
                first = library.create('Вечерние фоны')
                second = library.create('Избранное')
                with self.assertRaises(MediaError):
                    library.create('  ВЕЧЕРНИЕ   ФОНЫ  ')
                library.set_membership(first.id, old_asset.id, True)
                library.set_membership(first.id, old_asset.id, True)
                library.set_membership(second.id, old_asset.id, True)
                library.set_membership(first.id, old_asset.id, False)
                new_asset = asyncio.run(store.media.import_stream('Небо.png', stream(PNG), len(PNG), first.id))
                with self.assertRaises(MediaError):
                    asyncio.run(store.media.import_stream('Отмена.png', stream(PNG), len(PNG), uuid4().hex))
                self.assertEqual(len(list(store.media.directory.iterdir())), 2)

            with closing(Store(database)) as store:
                self.assertEqual({item.id: item.asset_ids for item in store.media_collections.list_collections()},
                                 {first.id: [new_asset.id], second.id: [old_asset.id]})

    def test_video_transport_resumes_from_its_time_and_can_restart_paused(self):
        asset = MediaAsset(id=uuid4().hex, name="Репетиция.webm", kind="video", content_type="video/webm", size=120)
        original = MediaCue(asset=asset, start_ms=1000)
        self.assertEqual(original.fit, "cover")
        paused = video_transport(original, "pause", 3200)
        resumed = video_transport(paused, "resume", 8000)
        self.assertEqual(resumed.start_ms, 5800)
        self.assertIsNone(resumed.paused_ms)
        restarted = video_transport(paused, "restart", 9000)
        self.assertEqual(restarted.start_ms, restarted.paused_ms)

    def test_program_layers_and_independent_screen_switches(self):
        with TemporaryDirectory() as tmp, closing(Store(Path(tmp) / "clip.sqlite3")) as store:
            header = bytes.fromhex("000000186674797069736f6d") + bytes(32)
            asset = asyncio.run(store.media.import_stream("ролик.mp4", stream(header), len(header)))
            slide = store.state.plan[0]
            apply(store, "publish", targets="program", slide_id=slide.id)
            state = apply(store, "background", targets="program", asset_id=asset.id)
            self.assertFalse(state.armed)
            self.assertEqual(state.program.base_id, slide.id)
            self.assertIsNone(output_frame(state, "audience").media)
            for target in ("stage", "audience"):
                state = apply(store, "screen", surface=target, value=True)
                self.assertEqual(output_frame(state, target).media, state.program.media)
            state = apply(store, "screen", surface="stage", value=False)
            self.assertEqual(output_frame(state, "stage").mode, "offline")
            self.assertEqual(output_frame(state, "audience").material.text, slide.text)
            state = apply(store, "clear_slide", targets="program")
            self.assertIsNone(output_frame(state, "audience").material)
            self.assertEqual(output_frame(state, "audience").media.asset.id, asset.id)
            apply(store, "publish", targets="program", slide_id=slide.id)
            state = apply(store, "background", targets="program", asset_id=None)
            self.assertEqual(output_frame(state, "audience").material.text, slide.text)
            self.assertIsNone(state.program.media)
            state = apply(store, "background", targets="program", asset_id=asset.id, clip=True)
            self.assertTrue(output_frame(state, "audience").media.clip)
            self.assertIsNone(state.program.base_id)
            state = apply(store, "publish", targets="program", slide_id=slide.id)
            self.assertIsNone(output_frame(state, "audience").media)
            state = apply(store, "screen", surface="audience", value=False)
            self.assertFalse(state.armed)
            self.assertEqual(state.program.base_id, slide.id)

    def test_import_stores_asset_under_random_path_and_removes_failed_upload(self):
        with TemporaryDirectory() as directory, closing(Store(Path(directory) / "preview.sqlite3")) as store:
            with self.assertRaises(MediaError) as caught:
                asyncio.run(store.media.import_stream("wrong.png", stream(b"<html>"), 6))
            self.assertEqual(caught.exception.status, 415)
            self.assertEqual(list(store.media.directory.iterdir()), [])
            asset = asyncio.run(store.media.import_stream("C:\\upload\\Озеро.png", stream(PNG[:3], PNG[3:]), len(PNG)))
            saved, path = store.media.resolve(asset.id)
            self.assertEqual(saved.name, "Озеро.png")
            self.assertEqual(path.parent, store.media.directory)
            self.assertEqual(path.read_bytes(), PNG)

    def test_large_video_is_written_in_batches(self):
        header = bytes.fromhex("000000186674797069736f6d")
        block = bytes(64 * 1024)
        size = 151 * 1024 * 1024

        async def video():
            yield header
            for _ in range(size // len(block) - 1):
                yield block
            yield block[len(header):]

        with TemporaryDirectory() as directory, closing(Store(Path(directory) / "large.sqlite3")) as store:
            with patch("backend.media.to_thread", wraps=asyncio.to_thread) as write:
                asset = asyncio.run(store.media.import_stream("Фильм.mp4", video(), size))
            self.assertEqual(write.await_count, 38)
            saved, path = store.media.resolve(asset.id)
            self.assertEqual((saved.kind, saved.size, path.stat().st_size), ("video", size, size))
            with path.open("rb") as source:
                self.assertEqual(source.read(len(header)), header)

    def test_insufficient_space_with_reserve_rejects_before_reading(self):
        async def unread():
            self.fail("При нехватке места чтение не должно начинаться")
            yield b""

        with TemporaryDirectory() as directory, closing(Store(Path(directory) / "space.sqlite3")) as store:
            with patch("backend.media.shutil.disk_usage") as usage:
                usage.return_value.free = 3_000_000_000
                with self.assertRaises(MediaError) as caught:
                    asyncio.run(store.media.import_stream("Фильм.mp4", unread(), 2_000_000_000))
                usage.assert_called_once_with(store.media.directory)
            self.assertEqual(caught.exception.status, 507)
            self.assertIn("3,08 ГБ", str(caught.exception))
            self.assertIn("3,00 ГБ", str(caught.exception))
            self.assertEqual(list(store.media.directory.iterdir()), [])
            self.assertIsNone(store.db.execute("SELECT 1 FROM media_assets").fetchone())

    def test_unknown_size_write_failure_removes_partial_file(self):
        with TemporaryDirectory() as directory, closing(Store(Path(directory) / "write.sqlite3")) as store:
            request = Mock(headers={})
            request.app.state.store = store
            request.stream.return_value = stream(PNG, bytes(4 * 1024 * 1024))
            with patch("backend.media.to_thread", side_effect=OSError("Нет места на диске")):
                with self.assertRaises(HTTPException) as caught:
                    asyncio.run(import_media(request, "Фото.png", audio_duration=0))
            self.assertEqual(caught.exception.status_code, 507)
            self.assertEqual(list(store.media.directory.iterdir()), [])
            self.assertIsNone(store.db.execute("SELECT 1 FROM media_assets").fetchone())

    def test_wrong_type_stops_after_header(self):
        async def invalid():
            yield bytes(4095)
            yield b"x"
            self.fail("После заголовка чтение должно прекратиться")

        with TemporaryDirectory() as directory, closing(Store(Path(directory) / "type.sqlite3")) as store:
            with self.assertRaises(MediaError) as caught:
                asyncio.run(store.media.import_stream("Фильм.mp4", invalid(), None))
            self.assertEqual(caught.exception.status, 415)
            self.assertEqual(str(caught.exception), "Выберите PNG, JPEG, WebP, MP4 или WebM.")
            self.assertEqual(list(store.media.directory.iterdir()), [])
            self.assertIsNone(store.db.execute("SELECT 1 FROM media_assets").fetchone())

    def test_background_is_independent_per_surface_and_freezes_with_the_frame(self):
        with TemporaryDirectory() as directory, closing(Store(Path(directory) / "preview.sqlite3")) as store:
            asset = asyncio.run(store.media.import_stream("Озеро.png", stream(PNG), len(PNG)))
            with self.assertRaises(InvalidCommand):
                apply(store, "background", targets=["audience"], asset_id=asset.id)
            apply(store, "arm", value=True)
            apply(store, "background", targets=["audience"], asset_id=asset.id)
            state = apply(store, "publish", targets=["audience"], slide_id="welcome")
            self.assertEqual(output_frame(state, "audience").media.asset.id, asset.id)
            self.assertEqual(output_frame(state, "audience").media.fit, "contain")
            self.assertEqual(output_frame(state, "audience").material.title, "Добро пожаловать")
            self.assertIsNone(output_frame(state, "stage").media)
            self.assertIsNone(output_frame(state, "scripture").media)
            state = apply(store, "background", targets=["audience"], asset_id=asset.id, fit="cover")
            self.assertEqual(output_frame(state, "audience").media.fit, "cover")
            apply(store, "freeze", targets=["audience"], value=True)
            state = apply(store, "background", targets=["audience"], asset_id=None)
            self.assertIsNotNone(output_frame(state, "audience").media.paused_ms)
            self.assertEqual(output_frame(state, "audience").media.fit, "cover")
            state = apply(store, "black", targets=["audience"], value=True)
            self.assertIsNone(output_frame(state, "audience").media)
            apply(store, "black", targets=["audience"], value=False)
            state = apply(store, "freeze", targets=["audience"], value=False)
            self.assertIsNone(output_frame(state, "audience").media)
            self.assertEqual(output_frame(state, "audience").material.title, "Добро пожаловать")
