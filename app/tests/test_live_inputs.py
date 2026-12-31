"""Контракт слайда, изоляция адресов и короткоживущие приглашения."""
from tempfile import TemporaryDirectory
from pathlib import Path
from unittest import IsolatedAsyncioTestCase
from unittest.mock import AsyncMock, MagicMock, patch
from uuid import uuid4

from pydantic import ValidationError

from backend.live.api import Session, interfaces
from backend.live.ndi import extra_ip
from backend.live.phone import Invitation, certificate
from backend.live.web import public_site
from backend.materials import Slide


class LiveInputsTest(IsolatedAsyncioTestCase):
    def test_default_route_precedes_virtual_adapters(self):
        addresses = [(None, None, None, None, (ip, 0))
                     for ip in ["172.24.0.1", "192.168.7.9", "127.0.0.1", "169.254.1.1"]]
        with patch("backend.live.api.network.getaddrinfo", return_value=addresses), patch(
                "backend.live.api.network.socket") as sock:
            route = sock.return_value.__enter__.return_value
            route.getsockname.return_value = ("192.168.7.9", 1000)
            self.assertEqual(interfaces(), ["192.168.7.9", "172.24.0.1"])
            route.connect.side_effect = OSError
            self.assertIn("192.168.7.9", interfaces())

    async def test_phone_cannot_publish_before_approval(self):
        ws = MagicMock()
        ws.receive = AsyncMock(side_effect=[
            {"type": "websocket.receive", "text": "answer:early"},
            {"type": "websocket.receive", "bytes": b"\xff\xd8\xff"},
            {"type": "websocket.disconnect"},
        ])
        session = Session(ws)
        await session.listen("phone")
        self.assertIsNone(session.frame)
        self.assertTrue(session.rtc_reply.empty())

    def test_frame_contract(self):
        data = dict(id="s", title="Сцена", section="Начало", text="", kind="text")
        frame = dict(id=uuid4(), source=uuid4(), kind="camera", name="Камера", x=0, y=10, width=80, height=90)
        slide = Slide(**data, style={"feeds": [frame]})
        self.assertEqual(Slide.model_validate_json(slide.model_dump_json()), slide)
        self.assertNotIn("feeds", Slide(**{**data, "text": "Текст"}, style={}).style.model_dump())
        for items in ([frame, frame], [{**frame, "width": 101}], [{**frame, "source": "https://example.org"}],
                      [{**frame, "height": 91}], []):
            with self.assertRaises(ValidationError):
                Slide(**data, style={"feeds": items})

    def test_invitation_is_single_use(self):
        invite = Invitation(None)
        token = invite.token
        self.assertFalse(invite.claim("ошибка"))
        self.assertTrue(invite.claim(token))
        self.assertFalse(invite.claim(token))
        other = Invitation(None)
        other.deadline = 0
        self.assertFalse(other.claim(other.token))

    def test_certificate_keeps_existing_key(self):
        with TemporaryDirectory() as directory, patch.dict("os.environ", EFIR_CAMERA_CERT=""):
            cert, key, trusted = certificate(Path(directory), "127.0.0.1")
            self.assertFalse(trusted)
            original = cert.read_bytes(), key.read_bytes()
            certificate(Path(directory), "127.0.0.1")
            self.assertEqual((cert.read_bytes(), key.read_bytes()), original)

    async def test_web_page_cannot_open_console(self):
        for url in ("file:///C:/", "https://127.0.0.1", "https://localhost:8784/", "http://localhost",
                    "https://[::1]/", "https://192.168.1.1/", "https://user:pass@example.org"):
            self.assertFalse(await public_site(url))

    def test_ndi_address(self):
        self.assertEqual(extra_ip("192.168.12.50"), "192.168.12.50")
        self.assertEqual(extra_ip(""), "")
        for value in ["224.0.0.1", "0.0.0.0", "8.8.8.8", "192.168.1.0/24"]:
            with self.assertRaises(ValueError):
                extra_ip(value)
