import asyncio
from types import SimpleNamespace
from unittest import IsolatedAsyncioTestCase
from unittest.mock import AsyncMock, Mock, patch

from backend.voice import VoiceTimeout, relay_results, session, write_audio


class VoiceStartupTest(IsolatedAsyncioTestCase):
    async def test_startup_messages_never_enable_input_before_ready(self):
        reader = asyncio.StreamReader()
        reader.feed_data(b'{"type":"startup","stage":"weights"}\n{"type":"ready"}\n')
        reader.feed_eof()
        ready = asyncio.Event()
        events = []

        async def send(event):
            events.append((ready.is_set(), event))

        socket = SimpleNamespace(query_params={}, send_json=send)
        store = Mock()
        store.translations.return_value = ["А", "Б"]
        await relay_results(socket, reader, ready, SimpleNamespace(store=store))
        self.assertEqual(events, [
            (False, {"type": "startup", "stage": "weights"}),
            (True, {"type": "ready", "translations": ["А", "Б"]}),
        ])

    async def test_stuck_model_and_audio_backlog_report_different_causes(self):
        with patch("backend.voice.STARTUP_SECONDS", .01):
            with self.assertRaisesRegex(VoiceTimeout, "не запустился"):
                await relay_results(SimpleNamespace(query_params={}), asyncio.StreamReader(), asyncio.Event(), None)
        writer = Mock(drain=AsyncMock(side_effect=TimeoutError))
        with self.assertRaisesRegex(VoiceTimeout, "не успевает"):
            await write_audio(writer, b"pcm")

    async def test_stop_during_loading_returns_without_sending_audio(self):
        socket = SimpleNamespace(query_params={}, app=SimpleNamespace(state=SimpleNamespace(store=Mock())),
                                 receive=AsyncMock(return_value={"type": "websocket.disconnect"}))
        worker = SimpleNamespace(stdin=Mock(), stdout=asyncio.StreamReader())
        await asyncio.wait_for(session(socket, worker), timeout=1)
        worker.stdin.write.assert_not_called()
