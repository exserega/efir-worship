"""Импорт переводов в режиме подготовки."""

from asyncio import to_thread
from io import BytesIO

from fastapi import APIRouter, HTTPException, Request

from backend.domain import Translation
from backend.mybible import convert
from backend.origin import permitted_origin
from backend.transitions import InvalidCommand


router = APIRouter(prefix="/api/bible")
MAX_FILE_SIZE = 100 * 1024 * 1024


def check_access(request: Request):
    if not permitted_origin(request.headers):
        raise HTTPException(403, "Импорт доступен из локальной консоли")
    if request.app.state.store.state.armed:
        raise HTTPException(409, "Импортируйте переводы в режиме подготовки")


async def save(request: Request, collection: Translation, replace: bool):
    # Пока файл загружался и разбирался, оператор мог включить экраны.
    check_access(request)
    store = request.app.state.store
    name = collection.translation
    if not replace and name in store.translations():
        return {"translation": name, "exists": True}
    try:
        count = store.import_translation(collection)
    except InvalidCommand as error:
        raise HTTPException(400, str(error)) from error
    await request.app.state.semantic.invalidate()
    return {"translation": name, "count": count}


@router.post("/import")
async def import_bible(collection: Translation, request: Request, replace: bool = True):
    return await save(request, collection, replace)


@router.post("/module")
async def import_module(request: Request, filename: str, translation: str | None = None, replace: bool = False):
    check_access(request)
    buffer = BytesIO()
    async for chunk in request.stream():
        if buffer.tell() + len(chunk) > MAX_FILE_SIZE:
            raise HTTPException(413, "Размер файла превышает 100 МиБ.")
        buffer.write(chunk)
    try:
        collection = await to_thread(convert, buffer.getvalue(), filename, translation)
    except ValueError as error:
        raise HTTPException(400, str(error)) from error
    return await save(request, collection, replace)
