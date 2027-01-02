"""Сеансы видеоввода привязаны к локальному пульту. Живые кадры не попадают в State."""

import asyncio
import socket as network
import time
from contextlib import suppress
from ipaddress import IPv4Address
from pathlib import Path
from typing import Literal
from uuid import UUID

from fastapi import APIRouter, HTTPException, Request, WebSocket, WebSocketDisconnect
from pydantic import BaseModel, Field

from backend.origin import permitted_origin
from .ndi import discover, receive
from .phone import phone_session
from .web import web_session

router = APIRouter()


def interfaces():
    ips = {IPv4Address(item[4][0]) for item in network.getaddrinfo(network.gethostname(), None, network.AF_INET)}
    available = sorted(str(ip) for ip in ips if ip.is_private and not ip.is_link_local and not ip.is_loopback)
    # UDP connect выбирает локальный адрес по маршруту ОС без отправки пакетов.
    with suppress(OSError), network.socket(network.AF_INET, network.SOCK_DGRAM) as route:
        route.connect(("192.0.2.1", 9))
        primary = route.getsockname()[0]
        if primary in available:
            available.remove(primary)
            available.insert(0, primary)
    return available


class Start(BaseModel):
    kind: Literal["phone", "windows", "ndi", "web"]
    language: Literal["en", "ru"] | None = None
    address: str = Field(default="", max_length=2048)
    ip: str = Field(default="", max_length=64)


class Session:
    def __init__(self, ws: WebSocket):
        self.ws = ws
        self.frame = None
        self.seen = 0.0
        self.updated = asyncio.Event()
        self.approved = asyncio.Event()
        self.pending = False
        self.rtc_reply = asyncio.Queue(maxsize=1)
        self.receiving_rtc = False

    async def status(self, status, **extra):
        await self.ws.send_json(dict(status=status, **extra))

    def publish(self, data):
        if len(data) > 1_500_000 or not data.startswith(b"\xff\xd8\xff"):
            return
        self.seen = time.monotonic()
        self.frame = data
        self.updated.set()
        self.updated = asyncio.Event()

    async def listen(self, kind):
        while True:
            message = await self.ws.receive()
            if message["type"] == "websocket.disconnect":
                return
            if (kind == "windows" or self.receiving_rtc) and message.get("bytes"):
                self.publish(message["bytes"])
            if kind == "phone" and self.pending and message.get("text") == "approve":
                self.approved.set()
            if kind == "phone" and self.approved.is_set() and not self.rtc_reply.full():
                text = message.get("text", "")
                if text.startswith("answer:") and len(text) < 65536:
                    self.rtc_reply.put_nowait(text[7:])


class Inputs:
    def __init__(self, database: Path):
        self.directory = database.with_name(database.name + ".inputs")
        self.active: dict[UUID, Session] = {}
        self.search = asyncio.Lock()


def local(ws):
    return (ws.client and ws.client.host in ("127.0.0.1", "::1", "testclient") and
            ws.headers.get("origin") and permitted_origin(ws.headers))


@router.get("/api/inputs/interfaces")
async def addresses(request: Request):
    if not request.client or request.client.host not in ('127.0.0.1', '::1', 'testclient') or not permitted_origin(request.headers):
        raise HTTPException(403)
    return await asyncio.to_thread(interfaces)


@router.post("/api/inputs/ndi")
async def search(request: Request, ip: str = ""):
    if not local(request):
        raise HTTPException(403)
    try:
        async with request.app.state.inputs.search:
            return await discover(ip)
    except (ValueError, RuntimeError) as error:
        raise HTTPException(400, str(error)) from error


async def source(start, session, hub):
    if start.kind == "phone":
        if start.ip not in await asyncio.to_thread(interfaces):
            raise ValueError("Выберите адрес сетевой карты этого ПК.")
        await phone_session(session, start.ip, hub.directory)
    elif start.kind == "ndi":
        await receive(session, start.address, start.ip)
    elif start.kind == "web":
        await web_session(session, start.address, start.language)
    else:
        await session.status("Ожидание камеры")
        await asyncio.Future()


@router.websocket("/ws/inputs/send/{identifier}")
async def send(ws: WebSocket, identifier: UUID):
    if not local(ws):
        await ws.close(code=1008)
        return
    await ws.accept()
    hub = ws.app.state.inputs
    session = Session(ws)
    tasks = []
    try:
        start = Start.model_validate(await asyncio.wait_for(ws.receive_json(), 10))
        if identifier in hub.active or len(hub.active) >= 8:
            raise ValueError("Источник уже подключён или заняты все восемь входов.")
        hub.active[identifier] = session
        tasks = [asyncio.create_task(session.listen(start.kind)), asyncio.create_task(source(start, session, hub))]
        done, _ = await asyncio.wait(tasks, return_when=asyncio.FIRST_COMPLETED)
        for task in done:
            task.result()
    except (WebSocketDisconnect, TimeoutError):
        pass
    except (ValueError, RuntimeError, OSError) as error:
        with suppress(RuntimeError, WebSocketDisconnect):
            detail = str(error) if type(error) is ValueError else "Вход недоступен. Проверьте подключение."
            await session.status(detail, failed=True)
    finally:
        if hub.active.get(identifier) is session:
            hub.active.pop(identifier)
        for task in tasks:
            task.cancel()
        await asyncio.gather(*tasks, return_exceptions=True)
        with suppress(RuntimeError, WebSocketDisconnect):
            await ws.close()


@router.websocket("/ws/inputs/view/{identifier}")
async def view(ws: WebSocket, identifier: UUID):
    if not local(ws):
        await ws.close(code=1008)
        return
    await ws.accept()
    last = None
    try:
        while True:
            current = ws.app.state.inputs.active.get(identifier)
            if current and current.frame is last and current.frame:
                with suppress(TimeoutError):
                    await asyncio.wait_for(current.updated.wait(), 1)
            current = ws.app.state.inputs.active.get(identifier)
            last = current.frame if current and time.monotonic() - current.seen < 3 else None
            if last:
                await ws.send_bytes(last)
            else:
                await ws.send_text("offline")
                await asyncio.sleep(.35)
            # Больше одного кадра на медленный выход не ставим в очередь.
            if await asyncio.wait_for(ws.receive_text(), 8) != "next":
                break
    except (WebSocketDisconnect, TimeoutError, RuntimeError):
        pass
