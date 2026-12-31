"""Только локальный пульт может управлять агентом или поддерживать сеанс."""

import asyncio

from fastapi import APIRouter, HTTPException, Request, WebSocket, WebSocketDisconnect

from backend.origin import permitted_origin
from .models import Control, Input, Start, Status, Stop
from .service import TranslationConflict

router = APIRouter()


def control(request: Request, command: Control):
    if not request.headers.get("origin") or not permitted_origin(request.headers):
        raise HTTPException(403, "Перевод доступен только из локального пульта.")
    try:
        return request.app.state.translation.apply(command)
    except TranslationConflict as exc:
        raise HTTPException(409, str(exc)) from exc


@router.post("/api/translation/start")
async def start(request: Request, command: Start) -> Status:
    return control(request, command)


@router.post("/api/translation/stop")
async def stop(request: Request, command: Stop) -> Status:
    return control(request, command)


@router.post("/api/translation/probe")
async def probe(request: Request, command: Input) -> Status:
    return control(request, command)


@router.get("/api/translation/status")
async def status(request: Request) -> Status:
    return request.app.state.translation.snapshot()


@router.websocket("/ws/translation")
async def follow(socket: WebSocket):
    if not socket.headers.get("origin") or not permitted_origin(socket.headers):
        await socket.close(code=1008)
        return
    await socket.accept()
    service = socket.app.state.translation
    service.connect()
    try:
        while True:
            await socket.send_json(service.snapshot().model_dump(mode="json"))
            try:
                message = await asyncio.wait_for(socket.receive(), timeout=.5)
            except TimeoutError:
                continue
            if message["type"] == "websocket.disconnect":
                return
            await socket.close(code=1008)
            return
    except (WebSocketDisconnect, OSError):
        pass
    finally:
        service.disconnect()
