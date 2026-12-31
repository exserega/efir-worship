"""Отдельный временный HTTPS-вход для одного телефона. Здесь нет маршрутов пульта."""

import asyncio
from contextlib import nullcontext, suppress
from datetime import datetime, timedelta, timezone
from ipaddress import ip_address
import os
from pathlib import Path
import secrets
import socket
import time

import uvicorn
from cryptography import x509
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import ec
from cryptography.x509.oid import NameOID, ExtendedKeyUsageOID
from fastapi import FastAPI, WebSocket, WebSocketDisconnect
from fastapi.responses import HTMLResponse


def certificate(directory, host):
    custom = os.environ.get("EFIR_CAMERA_CERT")
    if custom:
        return Path(custom), Path(os.environ.get("EFIR_CAMERA_KEY", custom)), True
    directory.mkdir(mode=0o700, parents=True, exist_ok=True)
    cert = directory / (host + ".crt")
    key = directory / (host + ".key")
    now = datetime.now(timezone.utc)
    if cert.exists() and key.exists() and x509.load_pem_x509_certificate(cert.read_bytes()).not_valid_after_utc > now:
        return cert, key, False
    private = ec.generate_private_key(ec.SECP256R1())
    name = x509.Name([x509.NameAttribute(NameOID.COMMON_NAME, host)])
    public = (x509.CertificateBuilder().subject_name(name).issuer_name(name).public_key(private.public_key())
              .serial_number(x509.random_serial_number()).not_valid_before(now - timedelta(minutes=5))
              .not_valid_after(now + timedelta(days=180))
              .add_extension(x509.BasicConstraints(ca=False, path_length=None), critical=True)
              .add_extension(x509.SubjectAlternativeName([x509.IPAddress(ip_address(host))]), critical=False)
              .add_extension(x509.ExtendedKeyUsage([ExtendedKeyUsageOID.SERVER_AUTH]), critical=False)
              .sign(private, hashes.SHA256()))
    key.write_bytes(private.private_bytes(serialization.Encoding.PEM, serialization.PrivateFormat.PKCS8,
                                          serialization.NoEncryption()))
    cert.write_bytes(public.public_bytes(serialization.Encoding.PEM))
    return cert, key, False


class Invitation:
    def __init__(self, session):
        self.session = session
        self.token = secrets.token_urlsafe(32)
        self.deadline = time.monotonic() + 180
        self.done = asyncio.Event()

    def claim(self, token):
        if (not self.token or time.monotonic() >= self.deadline or not isinstance(token, str)
                or not token.isascii() or not secrets.compare_digest(self.token, token)):
            return False
        self.token = None
        return True

    async def accept(self, ws):
        await ws.accept()
        accepted = False
        try:
            accepted = self.claim(await asyncio.wait_for(ws.receive_text(), 8))
            if not accepted:
                await ws.close(code=1008)
                return
            self.session.pending = True
            await self.session.status("Телефон запрашивает доступ", pending=True)
            await asyncio.wait_for(self.session.approved.wait(), 60)
            self.session.pending = False
            await self.receive_video(ws)
        except (WebSocketDisconnect, TimeoutError, RuntimeError, KeyError):
            pass
        finally:
            if accepted:
                self.session.pending = False
                with suppress(RuntimeError, WebSocketDisconnect):
                    await ws.close()
                self.done.set()

    async def receive_video(self, ws):
        session = self.session
        await session.status("Устанавливаем связь по Wi-Fi…")
        await ws.send_text("setup")
        offer = await asyncio.wait_for(ws.receive_text(), 12)
        if (offer.startswith("v=0") and len(offer) < 65536 and offer.count("m=video ") == 1
                and "m=audio " not in offer and "m=application " not in offer):
            session.receiving_rtc = True
            await session.status("Подключаем WebRTC…", offer=offer)
            try:
                answer = await asyncio.wait_for(session.rtc_reply.get(), 7)
            except TimeoutError:
                answer = ""
            if answer:
                await ws.send_text("answer:" + answer)
                while True:
                    event = await asyncio.wait_for(ws.receive_text(), 25)
                    if event == "connected":
                        await session.status("Связь установлена", transport="WebRTC")
                    elif event != "alive":
                        break
        # Если UDP между подсетями закрыт, оставляем прежний транспорт по HTTPS.
        session.receiving_rtc = False
        await session.status("Передача по HTTPS", transport="HTTPS")
        await ws.send_text("ready")
        while True:
            packet = await asyncio.wait_for(ws.receive_bytes(), 20)
            session.publish(packet)
            await ws.send_text("next")


def phone_app(invitation, origin):
    app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)

    @app.get("/")
    async def index():
        return HTMLResponse(Path(__file__).with_name("phone.html").read_text(encoding="utf-8"),
                            headers={"Cache-Control": "no-store", "Referrer-Policy": "no-referrer",
                                     "Permissions-Policy": "microphone=(), camera=(self)",
                                     "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; "
                                     "script-src 'unsafe-inline'; connect-src 'self' " +
                                     origin.replace("https:", "wss:") + "; frame-ancestors 'none'"})

    @app.websocket("/camera")
    async def accept(ws: WebSocket):
        if ws.headers.get("origin") != origin:
            await ws.close(code=1008)
            return
        await invitation.accept(ws)

    return app


class CameraServer(uvicorn.Server):
    def capture_signals(self):
        return nullcontext()


async def phone_session(session, ip, directory):
    cert, key, custom = certificate(directory, ip)
    host = os.environ.get("EFIR_CAMERA_HOST", ip) if custom else ip
    invitation = Invitation(session)
    with socket.socket() as listener:
        try:
            listener.bind((ip, int(os.environ.get("EFIR_CAMERA_PORT", "8795"))))
        except OSError as error:
            raise ValueError("Порт камеры занят. Отключите прежний телефон или выберите другую сеть.") from error
        origin = f"https://{host}:{listener.getsockname()[1]}"
        config = uvicorn.Config(phone_app(invitation, origin), ssl_certfile=str(cert), ssl_keyfile=str(key),
                                ws_max_size=1_500_000, ws_per_message_deflate=False, ws_max_queue=2,
                                access_log=False, log_config=None, lifespan="off", timeout_graceful_shutdown=4)
        config.load()
        server = CameraServer(config)
        task = asyncio.create_task(server.serve(sockets=[listener]))
        try:
            while not server.started:
                if task.done():
                    raise ValueError("Не удалось запустить вход телефона.")
                await asyncio.sleep(.03)
            await session.status("Ожидание телефона", url=origin + "/#" + invitation.token,
                                 certificate=None if custom else str(cert))
            while not invitation.done.is_set():
                if invitation.token and time.monotonic() >= invitation.deadline:
                    raise ValueError("Время приглашения истекло. Создайте новый QR.")
                await asyncio.sleep(.25)
            raise ValueError("Телефон отключён. Для нового подключения создайте QR.")
        finally:
            server.should_exit = True
            with suppress(asyncio.CancelledError):
                await task
