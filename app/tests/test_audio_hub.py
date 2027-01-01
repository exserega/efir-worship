import asyncio
from contextlib import AsyncExitStack, asynccontextmanager
from pathlib import Path
from struct import pack
import sys
from types import SimpleNamespace
import unittest
from unittest.mock import AsyncMock, Mock, patch

from asr.utterance import PACKET_BYTES
from backend.audio_hub import AudioHub, AudioInputError
from backend.voice import VoiceTimeout, relay_dante_audio, voice_socket


def packet(value):
    return pack("<h", value) * (PACKET_BYTES // 2)


class AudioHubTest(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.reader = asyncio.StreamReader()
        self.opened = []
        self.closed = 0

        @asynccontextmanager
        async def capture(app, *, named, channel):
            self.opened.append((named, channel))
            try:
                yield self.reader
            finally:
                self.closed += 1

        self.enterContext(patch("backend.audio_hub.open_dante_audio", capture))
        self.hub = AudioHub(Path("."))
        self.addAsyncCleanup(self.hub.close)

    def subscribe(self):
        return self.hub.subscribe(named=True, channel=0)

    async def test_simultaneous_consumers_share_one_capture_and_release_independently(self):
        first = await self.enterAsyncContext(AsyncExitStack())
        second = await self.enterAsyncContext(AsyncExitStack())
        self.reader.feed_data(packet(16384))
        a, b = await asyncio.wait_for(asyncio.gather(
            first.enter_async_context(self.subscribe()),
            second.enter_async_context(self.subscribe())), timeout=1)
        self.assertEqual(self.opened, [(True, 0)])
        self.assertEqual(self.hub.source, (True, 0))
        self.assertEqual(self.hub.level, -6)
        self.assertEqual(await a.read(), packet(16384))
        self.assertEqual(await b.read(), packet(16384))
        await first.aclose()
        self.assertEqual(self.closed, 0)
        self.reader.feed_data(packet(0))
        self.assertEqual(await asyncio.wait_for(b.read(), 1), packet(0))
        self.assertEqual(self.hub.level, -90)
        await second.aclose()
        self.assertEqual(self.closed, 1)
        self.assertIsNone(self.hub.source)
        self.assertIsNone(self.hub.level)

    async def test_new_subscriber_cannot_receive_earlier_speech_or_switch_input(self):
        self.reader.feed_data(packet(1))
        async with self.subscribe() as original:
            for named, channel in ((False, 0), (True, 1)):
                with self.assertRaisesRegex(AudioInputError, "Efir.Audio.*левый"):
                    async with self.hub.subscribe(named=named, channel=channel):
                        self.fail("Нельзя менять занятый вход")
            self.reader.feed_data(packet(2))
            async with self.subscribe() as new:
                self.assertEqual(await new.read(), packet(2))
            self.reader.feed_data(packet(3))
            self.assertEqual([await original.read() for _ in range(3)], [packet(i) for i in (1, 2, 3)])
        self.assertEqual(self.closed, 1)
        self.reader.feed_data(packet(4))
        async with self.hub.subscribe(named=False, channel=1) as other:
            self.assertEqual(self.hub.source, (False, 1))
            self.assertEqual(await other.read(), packet(4))

    async def test_slow_consumer_loses_stale_audio_without_delaying_another(self):
        self.reader.feed_data(packet(0))
        fast, slow = await asyncio.gather(
            self.enterAsyncContext(self.subscribe()), self.enterAsyncContext(self.subscribe()))
        self.assertEqual(await fast.read(), packet(0))
        for i in range(1, 35):
            self.reader.feed_data(packet(i))
            self.assertEqual(await asyncio.wait_for(fast.read(), 1), packet(i))
        self.assertEqual(fast.dropped, 0)
        self.assertGreater(slow.dropped, 30)
        self.assertEqual(await slow.read(), packet(slow.dropped))

    async def test_cancelling_first_start_does_not_cancel_another_consumer(self):
        first = asyncio.create_task(self.enterAsyncContext(self.subscribe()))
        second = asyncio.create_task(self.enterAsyncContext(self.subscribe()))
        await asyncio.sleep(0)
        first.cancel()
        with self.assertRaises(asyncio.CancelledError):
            await first
        self.reader.feed_data(packet(5))
        active = await asyncio.wait_for(second, 1)
        self.assertEqual(await active.read(), packet(5))
        self.assertEqual(self.opened, [(True, 0)])

    async def test_cancel_during_first_packet_releases_capture(self):
        pending = asyncio.create_task(self.enterAsyncContext(self.subscribe()))
        async with asyncio.timeout(1):
            while not self.opened:
                await asyncio.sleep(0)
        pending.cancel()
        with self.assertRaises(asyncio.CancelledError):
            await pending
        self.assertEqual(self.closed, 1)
        self.assertIsNone(self.hub.source)

    async def test_input_loss_ends_all_consumers_and_discards_backlog(self):
        self.reader.feed_data(packet(1))
        a, b = await asyncio.gather(
            self.enterAsyncContext(self.subscribe()), self.enterAsyncContext(self.subscribe()))
        await a.read()
        self.reader.feed_data(b"short")
        self.reader.feed_eof()
        for consumer in (a, b):
            with self.assertRaisesRegex(AudioInputError, "Dante"):
                await asyncio.wait_for(consumer.read(), 1)
        self.assertEqual(self.closed, 1)
        self.assertIsNone(self.hub.source)

    async def test_close_wakes_waiters_and_prevents_reopening(self):
        self.reader.feed_data(packet(1))
        async with self.subscribe() as consumer:
            await consumer.read()
            wait = asyncio.create_task(consumer.read())
            await asyncio.sleep(0)
            await self.hub.close()
            with self.assertRaises(AudioInputError):
                await asyncio.wait_for(wait, 1)
        self.assertEqual(self.closed, 1)
        with self.assertRaises(AudioInputError):
            async with self.subscribe():
                self.fail("Сервер уже завершён")

    async def test_open_error_is_safe_and_does_not_lock_device(self):
        with patch("backend.audio_hub.open_dante_audio", side_effect=OSError("secret")):
            with self.assertRaisesRegex(AudioInputError, "Dante") as err:
                async with self.subscribe():
                    self.fail("Нет сигнала")
            self.assertNotIn("secret", str(err.exception))
        self.assertIsNone(self.hub.source)
        self.reader.feed_data(packet(1))
        async with self.subscribe() as consumer:
            self.assertEqual(await consumer.read(), packet(1))

    async def test_asr_waits_for_ready_without_blocking_monitor(self):
        self.reader.feed_data(packet(1))
        scripture, monitor = await asyncio.gather(
            self.enterAsyncContext(self.subscribe()), self.enterAsyncContext(self.subscribe()))
        ready = asyncio.Event()
        pipe = Mock(drain=AsyncMock())
        socket = SimpleNamespace(app=SimpleNamespace(state=SimpleNamespace(audio=self.hub)), send_json=AsyncMock())
        task = asyncio.create_task(relay_dante_audio(scripture, pipe, ready, socket))
        try:
            self.assertEqual(await monitor.read(), packet(1))
            await asyncio.sleep(0)
            pipe.write.assert_not_called()
            ready.set()
            self.reader.feed_data(packet(16384))
            self.assertEqual(await monitor.read(), packet(16384))
            async with asyncio.timeout(1):
                while not pipe.write.called:
                    await asyncio.sleep(0)
            pipe.write.assert_called_once_with(packet(16384))
            socket.send_json.assert_awaited_once_with({"type": "level", "dbfs": -6})
        finally:
            task.cancel()
            await asyncio.gather(task, return_exceptions=True)
        self.reader.feed_data(packet(2))
        self.assertEqual(await monitor.read(), packet(2))

    async def test_discontinuous_audio_does_not_join_unrelated_verses(self):
        reader = SimpleNamespace(read=AsyncMock(return_value=packet(1)), dropped=1)
        ready = asyncio.Event()
        ready.set()
        pipe = Mock()
        with self.assertRaisesRegex(VoiceTimeout, "не успевает"):
            await relay_dante_audio(reader, pipe, ready, Mock())
        pipe.write.assert_not_called()

    def voice_client(self, channel="0"):
        env = {"EFIR_ASR_PYTHON": sys.executable, "EFIR_ASR_MODEL_DIR": "."}
        self.enterContext(patch("backend.voice.os", SimpleNamespace(name="nt", environ=env)))
        state = SimpleNamespace(voice=asyncio.Lock(), audio=self.hub, store=Mock())
        return SimpleNamespace(app=SimpleNamespace(state=state), accept=AsyncMock(), close=AsyncMock(),
                               query_params={"capture": "dante", "endpoint": "efir", "channel": channel},
                               send_json=AsyncMock(), receive=AsyncMock(return_value={"type": "websocket.disconnect"}))

    async def test_meter_releases_receiver_on_disconnect_without_asr_or_another_packet(self):
        socket = self.voice_client(channel="1")
        socket.query_params["capture"] = "meter"
        disconnect = asyncio.Event()
        socket.receive = disconnect.wait
        socket.send_json.side_effect = lambda _: disconnect.set()
        self.reader.feed_data(packet(4096))
        with patch("backend.voice.paths") as models:
            await asyncio.wait_for(voice_socket(socket), 1)
            models.assert_not_called()
        socket.send_json.assert_awaited_once_with({"type": "level", "dbfs": -18})
        self.assertEqual(self.opened, [(True, 1)])
        self.assertEqual(self.closed, 1)
        self.assertIsNone(self.hub.source)
        self.assertFalse(socket.app.state.voice.locked())

    async def test_meter_rejects_unknown_channel_before_capture(self):
        socket = self.voice_client(channel="2")
        socket.query_params["capture"] = "meter"
        await asyncio.wait_for(voice_socket(socket), 1)
        self.assertEqual(socket.send_json.await_args.args[0]["type"], "error")
        self.assertFalse(self.opened)

    async def test_conflicting_voice_input_reports_active_channel_without_opening_gigaam(self):
        self.reader.feed_data(packet(1))
        async with self.subscribe() as monitor:
            socket = self.voice_client(channel="1")
            socket.receive = asyncio.Event().wait
            with patch("backend.voice.asyncio.create_subprocess_exec") as launch:
                await asyncio.wait_for(voice_socket(socket), 1)
                launch.assert_not_awaited()
            error = socket.send_json.await_args.args[0]
            self.assertEqual(error["type"], "error")
            self.assertRegex(error["message"], "Efir.Audio.*левый")
            self.assertEqual(await monitor.read(), packet(1))

    async def test_disconnect_while_dante_starts_does_not_launch_gigaam(self):
        socket = self.voice_client()
        with patch("backend.voice.asyncio.create_subprocess_exec") as launch:
            await asyncio.wait_for(voice_socket(socket), 1)
            launch.assert_not_awaited()
        self.assertIsNone(self.hub.source)
        self.assertFalse(socket.app.state.voice.locked())
        socket.send_json.assert_not_awaited()

    async def test_monitor_keeps_capture_after_voice_socket_closes(self):
        socket = self.voice_client()
        incoming = asyncio.Queue()
        socket.receive = incoming.get
        pipe = Mock(drain=AsyncMock())
        worker = SimpleNamespace(stdin=pipe, stdout=asyncio.StreamReader(), returncode=0, communicate=AsyncMock())
        worker.stdout.feed_data(b'{"type":"ready"}\n')
        self.reader.feed_data(packet(1))
        async with self.subscribe() as monitor:
            await monitor.read()
            with patch("backend.voice.asyncio.create_subprocess_exec", return_value=worker):
                task = asyncio.create_task(voice_socket(socket))
                try:
                    async with asyncio.timeout(1):
                        while not socket.send_json.await_count:
                            self.reader.feed_data(packet(2))
                            await monitor.read()
                            await asyncio.sleep(0)
                        self.assertEqual(socket.send_json.await_args_list[0].args[0]["type"], "ready")
                        self.reader.feed_data(packet(3))
                        self.assertEqual(await monitor.read(), packet(3))
                        while not any(call.args[0] == packet(3) for call in pipe.write.call_args_list):
                            await asyncio.sleep(0)
                        incoming.put_nowait({"type": "websocket.disconnect"})
                        await task
                finally:
                    task.cancel()
                    await asyncio.gather(task, return_exceptions=True)
            self.assertEqual(self.closed, 0)
            self.assertEqual(self.opened, [(True, 0)])
            worker.communicate.assert_awaited_once()
            self.reader.feed_data(packet(4))
            self.assertEqual(await monitor.read(), packet(4))
        self.assertEqual(self.closed, 1)
