import asyncio
import json
import os
import subprocess
from types import SimpleNamespace
from unittest import IsolatedAsyncioTestCase
from unittest.mock import AsyncMock, Mock, patch

from backend.voice import VoiceRoute, relay_results
from backend.voice_engine import VoiceEngine, launch


class VoiceSongTest(IsolatedAsyncioTestCase):
    async def test_background_launch_keeps_audio_and_result_pipes(self):
        flags = subprocess.CREATE_NO_WINDOW if os.name == "nt" else 0
        for framed in (True, False):
            with self.subTest(framed=framed), patch("backend.voice_engine.asyncio.create_subprocess_exec") as spawn:
                await launch("model", framed=framed)
                options = spawn.await_args.kwargs
                self.assertEqual("--framed" in spawn.await_args.args, framed)
                self.assertEqual(options["creationflags"], flags)
                self.assertEqual(options["stdin"], asyncio.subprocess.PIPE)
                self.assertEqual(options["stdout"], asyncio.subprocess.PIPE)

    async def test_one_warmup_without_capture_and_one_owner(self):
        process = SimpleNamespace(stdout=asyncio.StreamReader(), stdin=Mock(), returncode=None)
        process.stdout.feed_data(b'{"type":"startup"}\n{"type":"ready"}\n')
        engine = VoiceEngine()
        lock = asyncio.Lock()
        with patch("backend.voice_engine.model_folder", return_value="model"), \
                patch("backend.voice_engine.launch", AsyncMock(return_value=process)) as launch:
            await asyncio.gather(engine.warm(lock), engine.warm(lock))
            async with lock:
                self.assertEqual(await engine.take(), (process, True))
                await engine.warm(lock)
            launch.assert_awaited_once()
            process.stdin.write.assert_not_called()
            self.assertIsNone(engine.standby)

    async def test_failed_warmup_releases_process(self):
        process = SimpleNamespace(stdout=asyncio.StreamReader(), returncode=1)
        process.stdout.feed_eof()
        engine = VoiceEngine()
        with patch("backend.voice_engine.model_folder", return_value="model"), \
                patch("backend.voice_engine.launch", AsyncMock(return_value=process)), \
                patch("backend.voice_engine.stop_process", AsyncMock()) as stop:
            with self.assertRaises(RuntimeError):
                await engine.warm(asyncio.Lock())
            stop.assert_awaited_once_with(process)
            self.assertIsNone(engine.standby)

    async def relay(self, route, *events, heard="строка", english=False):
        socket = SimpleNamespace(query_params={"transcript": "1"}, send_json=AsyncMock())
        suggestions = Mock(context="current", notice=None, is_command=False, english=english)
        suggestions.segment.return_value = []
        reader = asyncio.StreamReader()
        for kind in events:
            event = dict(type=kind, heads={"raw": heard})
            reader.feed_data((json.dumps(event)+"\n").encode())
        reader.feed_eof()
        await relay_results(socket, reader, asyncio.Event(), suggestions, route=route)
        return [call.args[0] for call in socket.send_json.await_args_list], suggestions

    async def test_auto_uses_one_hypothesis_and_scripture_only_on_final(self):
        events, suggestions = await self.relay(VoiceRoute("auto"), "partial", "segment")
        self.assertEqual([e["type"] for e in events], ["lyrics", "lyrics", "transcript", "suggestions"])
        self.assertEqual([(e["text"], e["final"]) for e in events[:2]], [("строка", False), ("строка", True)])
        suggestions.segment.assert_called_once()

    async def test_numbers_of_the_russian_model_become_lyrics(self):
        events, _ = await self.relay(VoiceRoute("auto"), "segment", heard="7 светильников горят")
        self.assertEqual([e["text"] for e in events[:2]], ["семь светильников горят", "7 светильников горят"])
        events, _ = await self.relay(VoiceRoute("songs"), "segment", heard="route 66", english=True)
        self.assertEqual(events[0]["text"], "route 66")

    async def test_switch_drops_inflight_segments_until_reset_without_losing_credits(self):
        route = VoiceRoute("scripture")
        pipe = Mock(drain=AsyncMock())
        await route.switch("auto", pipe)
        await route.switch("songs", pipe)
        await route.switch("songs", pipe)
        self.assertEqual([c.args[0] for c in pipe.write.call_args_list], [b"R", b"R"])
        events, suggestions = await self.relay(route, "partial", "ack", "reset", "segment", "reset", "segment")
        self.assertEqual([e["type"] for e in events], ["ack", "lyrics"])
        suggestions.segment.assert_not_called()
        await route.switch("scripture", pipe)
        events, suggestions = await self.relay(route, "segment", "reset", "partial", "segment")
        self.assertEqual([e["type"] for e in events], ["transcript", "suggestions"])
        suggestions.segment.assert_called_once()
