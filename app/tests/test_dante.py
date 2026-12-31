import asyncio
from contextlib import suppress
from struct import pack
import unittest
from unittest.mock import AsyncMock, MagicMock, patch

from asr.dante_capture import CHUNK_BYTES, input_available, channel_packet
from asr.utterance import PACKET_BYTES
from backend.dante_audio import open_dante_audio
from backend.voice import receive_audio


class DanteInputTest(unittest.TestCase):
    def test_packet_preserves_only_left_channel_at_16khz(self):
        frames = CHUNK_BYTES // 4
        source = b"".join(pack("<hh", i, -1) for i in range(frames))
        result = channel_packet(source, 0)
        self.assertEqual(len(result), PACKET_BYTES)
        self.assertEqual(result, b"".join(pack("<h", i) for i in range(0, frames, 3)))
        self.assertEqual(channel_packet(source, 1), pack("<h", -1) * (PACKET_BYTES // 2))
        with self.assertRaises(ValueError):
            channel_packet(source[:-1], 0)

    def test_non_windows_keeps_browser_capture(self):
        with patch("asr.dante_capture.sys.platform", "linux"):
            self.assertFalse(input_available())


class NativeSessionTest(unittest.IsolatedAsyncioTestCase):
    async def test_only_authenticated_helper_frames_reach_the_reader(self):
        clients = []
        async def connect(app, port, token, named, channel):
            for value in ("0" * len(token), token):
                reader, writer = await asyncio.open_connection("127.0.0.1", port)
                clients.append((reader, writer))
                writer.write(value.encode() + b"pcm")
                await writer.drain()
        try:
            with patch("backend.dante_audio.launch_capture", connect):
                async with open_dante_audio(None) as reader:
                    self.assertEqual(await reader.readexactly(3), b"pcm")
            for reader, _ in clients:
                self.assertEqual(await asyncio.wait_for(reader.read(), 2), b"")
        finally:
            for _, writer in clients:
                writer.close()
                with suppress(OSError):
                    await writer.wait_closed()

    async def test_native_session_rejects_second_pcm_source(self):
        socket = AsyncMock()
        socket.receive.return_value = {"type": "websocket.receive", "bytes": bytes(PACKET_BYTES)}
        ready = asyncio.Event()
        ready.set()
        pipe = MagicMock()
        with self.assertRaises(ValueError):
            await receive_audio(socket, pipe, ready, None, native=True)
        pipe.write.assert_not_called()
