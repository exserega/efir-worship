import asyncio
from contextlib import AsyncExitStack, asynccontextmanager
from dataclasses import replace
from pathlib import Path
import sys
from tempfile import TemporaryDirectory
from types import SimpleNamespace
import unittest
from unittest.mock import patch
from uuid import uuid4

from pydantic import ValidationError

from backend.audio_hub import AudioHub
from backend.voice import subscribe_voice
from backend.translation.models import Input, Start, Stop
from backend.translation.profile import Profile
from backend.translation.service import TranslationConflict, TranslationService

TEST_URL = "http://example.invalid/translate/"
FIXTURE = Path(__file__).parent / "fixtures" / "translation_agent.py"


@asynccontextmanager
async def synthetic(*args, **kwargs):
    class Reader:
        async def readexactly(self, size):
            await asyncio.sleep(.03)
            return b"\x00\x10" * (size // 2)
    yield Reader()


async def simulate(profile):
    return await asyncio.create_subprocess_exec(
        sys.executable, "-u", str(FIXTURE), stdin=asyncio.subprocess.PIPE, stdout=asyncio.subprocess.PIPE,
    )


class TranslationTest(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.profile = Profile(api=TEST_URL, url=TEST_URL, project="test-profile", python=Path(sys.executable))
        self.audio = AudioHub(Path("."))
        self.service = TranslationService(self.audio, self.profile)
        self.addAsyncCleanup(self.audio.close)
        self.addAsyncCleanup(self.service.close)
        self.service.connect()
        self.data = dict(epoch=self.profile.id, named=True, channel=0)
        self.start = Start(id=uuid4(), generation=0, allow_insecure=True, consent=True,
                           source="auto", langs=["kk"], **self.data)

    async def until(self, predicate):
        async with asyncio.timeout(6):
            while not predicate(self.service.snapshot()):
                await asyncio.sleep(.02)

    @patch("backend.audio_hub.open_dante_audio", synthetic)
    @patch("backend.translation.bridge.launch", simulate)
    async def test_audio_roundtrip_independent_start_and_stop(self):
        async with self.audio.subscribe(named=True, channel=0) as scripture:
            starting = self.service.apply(self.start)
            self.assertEqual(starting.phase, "connecting")
            self.assertEqual(self.service.apply(self.start), starting)
            with self.assertRaises(TranslationConflict):
                self.service.apply(self.start.model_copy(update={"channel": 1}))
            with self.assertRaises(TranslationConflict):
                self.service.apply(self.start.model_copy(update={"id": uuid4()}))
            await self.until(lambda s: s.phase == "running")
            status = self.service.snapshot()
            self.assertEqual(status.counts, {"kk": 2})
            self.assertEqual(status.estimated_usd, .02)
            self.assertEqual(status.level, -18)
            with self.assertRaises(TranslationConflict):
                self.service.apply(Stop(id=uuid4(), epoch=self.profile.id, run_id=uuid4()))
            stop = Stop(id=uuid4(), epoch=self.profile.id, run_id=self.start.id)
            self.service.apply(stop)
            await self.until(lambda s: s.phase == "off")
            self.assertFalse(self.service.snapshot().message)
            self.assertEqual(len(await scripture.read()), 5120)
            with self.assertRaises(TranslationConflict):
                self.service.apply(self.start.model_copy(update={"id": uuid4()}))
            again = self.start.model_copy(update={"generation": 1, "id": uuid4()})
            self.service.apply(again)
            self.assertEqual(self.service.apply(stop).run_id, again.id)
            await self.until(lambda s: s.phase == "running")

    @patch("backend.translation.bridge.launch", simulate)
    async def test_translation_first_then_scripture_on_same_receiver(self):
        # Агент подтверждает приём только после чтения настоящего пакета.
        # Не считаем предварительную проверку входа работающим переводом.
        for named, channel in ((False, 1), (True, 0)):
            with self.subTest(named=named, channel=channel), patch(
                "backend.audio_hub.open_dante_audio", wraps=synthetic
            ) as capture:
                start = self.start.model_copy(update=dict(
                    id=uuid4(), generation=self.service.snapshot().generation, named=named, channel=channel,
                ))
                self.service.apply(start)
                await self.until(lambda s: s.phase == "running" and s.receiving)
                count = capture.call_count
                self.assertGreater(count, 0)
                socket = SimpleNamespace(
                    app=SimpleNamespace(state=SimpleNamespace(audio=self.audio)),
                    query_params={"channel": str(channel), "endpoint": "efir" if named else "python"},
                    receive=asyncio.Queue().get,
                )
                async with AsyncExitStack() as stack:
                    speech = await asyncio.wait_for(subscribe_voice(socket, stack), 2)
                    self.assertEqual(await asyncio.wait_for(speech.read(), 2), b"\x00\x10" * 2560)
                    self.assertEqual(capture.call_count, count)
                    self.assertEqual(self.service.snapshot().phase, "running")
                self.assertEqual(self.audio.source, (named, channel))
                self.assertEqual(self.service.snapshot().phase, "running")
                self.service.apply(Stop(id=uuid4(), epoch=self.profile.id, run_id=start.id))
                await self.until(lambda s: s.phase == "off")
                self.assertIsNone(self.audio.source)

    @patch("backend.audio_hub.open_dante_audio", synthetic)
    @patch("backend.translation.bridge.launch", simulate)
    @patch("backend.translation.service.DISCONNECT_GRACE", .12)
    async def test_reconnect_and_orphan_stop(self):
        self.service.apply(self.start)
        await self.until(lambda s: s.phase == "running")
        self.service.disconnect()
        self.service.connect()
        await asyncio.sleep(.15)
        self.assertEqual(self.service.snapshot().run_id, self.start.id)
        self.service.disconnect()
        await self.until(lambda s: s.phase == "off")
        self.assertIsNone(self.audio.source)
        self.assertIn("потери связи", self.service.snapshot().message)

    @patch("backend.audio_hub.open_dante_audio", synthetic)
    @patch("backend.translation.bridge.launch")
    async def test_probe_and_start_cancellation_stay_local(self, launch):
        self.service.apply(Input(id=uuid4(), **self.data))
        await self.until(lambda s: s.level is not None)
        self.service.apply(self.start)
        self.service.apply(Stop(id=uuid4(), epoch=self.profile.id, run_id=self.start.id))
        await self.until(lambda s: s.phase == "off")
        launch.assert_not_called()

    async def test_no_launch_without_consent_profile_or_current_epoch(self):
        with self.assertRaises(ValidationError):
            Start.model_validate({**self.start.model_dump(), "consent": False})
        with self.assertRaises(TranslationConflict):
            self.service.apply(self.start.model_copy(update={"allow_insecure": False}))
        with self.assertRaises(TranslationConflict):
            self.service.apply(self.start.model_copy(update={"epoch": uuid4()}))
        self.service.profile = replace(self.profile, admin_key="private-value")
        with self.assertRaisesRegex(TranslationConflict, "HTTPS"):
            self.service.apply(self.start)
        self.assertNotIn("private-value", self.service.snapshot().model_dump_json())
        self.assertIsNone(self.service.run)

    @patch("backend.translation.bridge.launch")
    async def test_device_failure_before_network(self, launch):
        with patch("backend.audio_hub.open_dante_audio", side_effect=OSError("bad device")):
            self.service.apply(self.start)
            await self.until(lambda s: s.phase == "error")
        self.assertIn("Dante", self.service.snapshot().message)
        launch.assert_not_called()


class ProfileTest(unittest.TestCase):
    def test_import_only_vertex_fields_and_fail_closed(self):
        from backend.translation.install import install
        with TemporaryDirectory() as folder:
            src, dest = Path(folder)/".env", Path(folder)/"target.env"
            src.write_text("API_BASE_URL=https://example.invalid/translate\nGOOGLE_CLOUD_PROJECT=test\n"
                           "ADMIN_KEY=local-only\nGEMINI_API_KEY=skip-me\nGOOGLE_APPLICATION_CREDENTIALS=adc.json\n"
                           "TARGET_LANGS=kk,ru,en,pt-BR\n", encoding="utf8")
            with patch.object(Profile, "issue", ""):
                install(src, dest)
            self.assertNotIn("skip-me", dest.read_text(encoding="utf8"))
            profile = Profile.load(dest)
            self.assertEqual(profile.admin_key, "local-only")
            self.assertNotIn("local-only", repr(profile))
            self.assertEqual(profile.langs, ("kk", "ru", "en", "pt"))
            self.assertEqual(profile.credentials["GOOGLE_APPLICATION_CREDENTIALS"], str((src.parent / "adc.json").resolve()))
            for address in ("https://example.invalid/t?c=abc","file:///local","http://me:pw@example.invalid/"):
                src.write_text(f"API_BASE_URL={address}", encoding="utf8")
                self.assertTrue(Profile.load(src).issue)
                with self.assertRaises(ValueError):
                    install(src, dest)
                self.assertEqual(Profile.load(dest).project, "test")
