from asyncio import to_thread
import os
import subprocess
from uuid import UUID

from fastapi import APIRouter, HTTPException, Query, Request
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field
from starlette.requests import ClientDisconnect

from backend.audio_folders import FolderEdit, change_folders
from backend.media_details import MediaDetails, file_details
from backend.media import HEADER_SIZE, MediaAsset, MediaError, MediaScope, detect_type
from backend.media_playlists import MediaPlaylist, nodes_in, operator_playlists
from backend.media_order import place
from backend.media_actions import ShelfChange, change_shelf, follows
from backend.media_collections import MediaCollection
from backend.origin import permitted_origin


router = APIRouter(prefix="/api/media")


class CollectionName(BaseModel):
    name: str = Field(min_length=1, max_length=80)


class CollectionMembership(BaseModel):
    asset_id: UUID
    included: bool


class MediaMove(BaseModel):
    view: str = Field(max_length=100)
    moving: str = Field(max_length=80)
    anchor: str = Field(max_length=80)
    after: bool


@router.get("/follows")
async def media_follows(request: Request, view: str = Query(max_length=100)):
    return follows(request.app.state.store.db, view)


@router.post("/change")
async def edit_shelf(payload: ShelfChange, request: Request):
    if not permitted_origin(request.headers):
        raise HTTPException(403, "Изменение доступно из локальной консоли")
    try:
        return change_shelf(request.app.state.store, payload)
    except MediaError as error:
        raise HTTPException(error.status, str(error)) from error


@router.get("/{identifier}/details")
async def media_details(identifier: UUID, request: Request) -> MediaDetails:
    if not permitted_origin(request.headers):
        raise HTTPException(403, "Сведения доступны из локальной консоли.")
    library = request.app.state.store.media
    item = library.resolve(identifier.hex)
    if not item or item[1].resolve().parent != library.directory.resolve():
        raise HTTPException(404, "Файл отсутствует в медиатеке.")
    asset, path = item
    path = path.resolve()
    if asset.kind in ("image", "video"):
        return await to_thread(file_details, path, path.stat().st_mtime_ns)
    return MediaDetails(path=str(path))


@router.post("/{identifier}/reveal")
async def reveal_media(identifier: UUID, request: Request):
    if not permitted_origin(request.headers) or not request.headers.get("origin"):
        raise HTTPException(403, "Откройте файл из локальной консоли")
    library = request.app.state.store.media
    item = library.resolve(identifier.hex)
    if not item or item[1].resolve().parent != library.directory.resolve():
        raise HTTPException(404, "Файл отсутствует в медиатеке.")
    if os.name != "nt":
        raise HTTPException(400, "Проводник доступен в Windows.")
    try:
        subprocess.Popen([os.path.join(os.environ["SystemRoot"], "explorer.exe"), "/select,", str(item[1])])
    except OSError as error:
        raise HTTPException(500, "Не удалось открыть Проводник.") from error
    return True


@router.post("/order")
async def reorder_media(payload: MediaMove, request: Request) -> list[str]:
    if not permitted_origin(request.headers):
        raise HTTPException(403, "Перестановка доступна из локальной консоли")
    store = request.app.state.store
    with store.db:
        if payload.view == "all":
            keys = [asset.id for asset in store.media.list()]
        elif payload.view.startswith("collection/"):
            found = next((c for c in store.media_collections.list_collections()
                          if "collection/" + c.id == payload.view), None)
            keys = list(found.asset_ids) if found else []
        elif payload.view.startswith("playlist/"):
            node = next((p for p in nodes_in(operator_playlists(store.db))
                         if "playlist/" + p.id == payload.view), None)
            keys = [entry.key for entry in node.entries] if node else []
        else:
            raise HTTPException(400, "Неизвестный список")
        try:
            place(store.db, payload.view, keys, payload.moving, payload.anchor, payload.after)
        except ValueError as error:
            raise HTTPException(409, str(error)) from error
    return keys


@router.post("/playlists/{identifier}/assets/{asset_id}")
async def add_to_playlist(identifier: UUID, asset_id: UUID, request: Request) -> list[MediaPlaylist]:
    if not permitted_origin(request.headers):
        raise HTTPException(403, "Изменение доступно из локальной консоли")
    store = request.app.state.store
    node = next((n for n in nodes_in(operator_playlists(store.db)) if n.id == str(identifier)), None)
    asset = store.media.resolve(asset_id.hex)
    if not node or not asset or asset[0].kind == "audio":
        raise HTTPException(404, "Плейлист или визуальный материал отсутствует")
    if not any(e.asset_id == asset_id.hex for e in node.entries):
        with store.db:
            store.db.execute("INSERT OR IGNORE INTO media_playlist_additions VALUES (?,?)", (node.id, asset_id.hex))
    return operator_playlists(store.db)


@router.post("/audio-folders")
async def edit_audio_folders(payload: FolderEdit, request: Request) -> list[MediaPlaylist]:
    if not permitted_origin(request.headers):
        raise HTTPException(403, "Изменения доступны из локальной консоли.")
    db = request.app.state.store.db
    try:
        change_folders(db, payload)
    except MediaError as error:
        raise HTTPException(error.status, str(error)) from error
    return operator_playlists(db, "audio")


@router.get("/playlists")
async def media_playlists(request: Request, scope: MediaScope = "visual") -> list[MediaPlaylist]:
    return operator_playlists(request.app.state.store.db, scope)


@router.get('/collections')
async def list_collections(request: Request) -> list[MediaCollection]:
    return request.app.state.store.media_collections.list_collections()


@router.post('/collections', status_code=201)
async def create_collection(payload: CollectionName, request: Request) -> MediaCollection:
    if not permitted_origin(request.headers):
        raise HTTPException(403, 'Изменение коллекций доступно из локальной консоли')
    try:
        return request.app.state.store.media_collections.create(payload.name)
    except MediaError as error:
        raise HTTPException(error.status, str(error)) from error


@router.post('/collections/{identifier}/membership')
async def update_membership(identifier: UUID, payload: CollectionMembership, request: Request) -> list[MediaCollection]:
    if not permitted_origin(request.headers):
        raise HTTPException(403, 'Изменение коллекций доступно из локальной консоли')
    try:
        return request.app.state.store.media_collections.set_membership(identifier.hex, payload.asset_id.hex, payload.included)
    except MediaError as error:
        raise HTTPException(error.status, str(error)) from error


@router.get("")
async def list_media(request: Request, scope: MediaScope = "visual") -> list[MediaAsset]:
    return request.app.state.store.media.list(scope)


@router.post("", status_code=201)
async def import_media(request: Request, filename: str = Query(min_length=1, max_length=240),
                       collection: UUID | None = None, playlist: UUID | None = None,
                       scope: MediaScope = "visual", replacement: UUID | None = None,
                       audio_duration: float = Query(0, ge=0, le=604800)) -> MediaAsset:
    if not permitted_origin(request.headers):
        raise HTTPException(403, "Импорт доступен из локальной консоли")
    playlist_id = None
    if playlist:
        lists = operator_playlists(request.app.state.store.db, scope)
        playlist_id = next((node.id for node in nodes_in(lists)
                            if node.id.lower() in (str(playlist), playlist.hex)), None)
        if collection or not playlist_id:
            raise HTTPException(400, "Список недоступен. Обновите панель и выберите плейлист заново.")
    kind = None
    if replacement:
        item = request.app.state.store.media.resolve(replacement.hex)
        if not item or (item[0].kind == "audio") != (scope == "audio") or playlist or collection:
            raise HTTPException(400, "Недоступна замена этого материала.")
        kind = item[0].kind
    length = request.headers.get("content-length")
    try:
        total = int(length) if length is not None else None
        return await request.app.state.store.media.import_stream(
            filename, request.stream(), total, collection.hex if collection else None, scope, playlist_id, kind, audio_duration)
    except MediaError as error:
        raise HTTPException(error.status, str(error)) from error
    except ValueError as error:
        raise HTTPException(400, "Не удалось прочитать размер файла.") from error
    except ClientDisconnect as error:
        raise HTTPException(400, "Загрузка была прервана.") from error
    except OSError as error:
        raise HTTPException(507, "Не удалось сохранить файл в локальную медиатеку.") from error


@router.get("/{identifier}/poster")
async def poster_file(identifier: UUID, request: Request):
    path = request.app.state.store.media.source(identifier.hex).with_suffix(".jpg")
    if not path.is_file():
        raise HTTPException(404, "Миниатюра отсутствует")
    return FileResponse(path, media_type="image/jpeg", headers={"Cache-Control": "private, max-age=86400"})


@router.api_route("/{identifier}/source", methods=["GET", "HEAD"])
async def media_source(identifier: UUID, request: Request, scope: MediaScope = "visual"):
    # Уже запущенные вставки читают закреплённую версию, даже после замены файла.
    directory = request.app.state.store.media.directory.resolve()
    path = directory / identifier.hex
    if not path.is_file() or path.resolve().parent != directory:
        raise HTTPException(404, "Версия файла отсутствует.")
    try:
        with path.open("rb") as reader:
            _, content_type = detect_type(reader.read(HEADER_SIZE), scope)
    except MediaError as error:
        raise HTTPException(error.status, str(error)) from error
    return FileResponse(path, media_type=content_type, headers={
        "Cache-Control": "private, max-age=86400, immutable", "X-Content-Type-Options": "nosniff",
    })


@router.api_route("/{identifier}", methods=["GET", "HEAD"])
async def media_file(identifier: UUID, request: Request):
    result = request.app.state.store.media.resolve(identifier.hex)
    if result is None:
        raise HTTPException(404, "Медиафайл отсутствует")
    asset, path = result
    return FileResponse(path, media_type=asset.content_type, headers={
        "Cache-Control": "private, no-cache", "X-Content-Type-Options": "nosniff",
    })
