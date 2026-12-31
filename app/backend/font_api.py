"""Загрузка для текущей локальной базы. Системная установка не требуется."""

from typing import Annotated

from fastapi import APIRouter, HTTPException, Path, Request
from fastapi.responses import FileResponse
from starlette.concurrency import run_in_threadpool

from backend.font_library import FontFaceInfo, FontLibrary, LIMIT
from backend.origin import permitted_origin
from backend.system_fonts import system_fonts

router = APIRouter(prefix="/api/fonts")


def library(request: Request) -> FontLibrary:
    return FontLibrary(request.app.state.store.media.directory)


@router.get("")
def font_families() -> list[str]:
    return system_fonts()


@router.get("/local")
def local_fonts(request: Request) -> list[str]:
    return library(request).names()


@router.get("/faces")
def font_faces(request: Request) -> list[FontFaceInfo]:
    return library(request).faces()


@router.post("/local")
async def upload_font(request: Request) -> str:
    if not permitted_origin(request.headers):
        raise HTTPException(403, "Загрузка доступна из локальной консоли")
    data = bytearray()
    async for chunk in request.stream():
        if len(data) + len(chunk) > LIMIT:
            raise HTTPException(413, "Размер шрифта превышает 12 МиБ.")
        data.extend(chunk)
    try:
        return await run_in_threadpool(library(request).save, bytes(data))
    except ValueError as error:
        raise HTTPException(400, str(error)) from error
    except OSError as error:
        raise HTTPException(500, "Не удалось сохранить шрифт рядом с базой.") from error


@router.get("/local/{key}")
def font_file(request: Request, key: Annotated[str, Path(pattern=r"^[0-9a-f]{64}$")]):
    path = library(request).directory / (key + ".font")
    if not path.is_file():
        raise HTTPException(404, "Шрифт отсутствует в этой базе.")
    return FileResponse(path, media_type="application/octet-stream", headers={"X-Content-Type-Options": "nosniff"})
