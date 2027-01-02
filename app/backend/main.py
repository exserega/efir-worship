import asyncio
import importlib.util
import logging
from lzma import LZMAError
import mimetypes
import os
from contextlib import asynccontextmanager
from pathlib import Path
import sqlite3
from uuid import UUID

from fastapi import FastAPI, HTTPException, Query, Request, WebSocket, WebSocketDisconnect
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from starlette.middleware.trustedhost import TrustedHostMiddleware

from asr.dante_capture import input_available
from backend.bible_import_api import router as bible_import_router
from backend.bible_shelf import read_shelf
from backend.bundled_translations import install as install_translations
from backend.manual_search import from_archive
from backend.verse_list import router as verse_list_router
from backend.data_api import router as data_router
from backend.desk_settings import router as desk_settings_router
from backend.domain import Command, Display, Frame, State, output_frame
from backend.media import MediaError
from backend.media_api import router as media_router
from backend.live.web import browser_installed
from backend.live.api import router as input_router, Inputs
from backend.catalog.api import Catalog, router as catalog_router
from backend.media_playback import deadlines
from backend.origin import permitted_origin
from backend.presentation_versions import History, read_history
from backend.library_models import PresentationSlides
from backend.library_repository import SLIDES
from backend.library_trash import TrashItem, contents
from backend.propresenter import BridgeError, Destination, Port, ProPresenter, ShowVerse
from backend.show_clock import now_ms
from backend.semantic_api import router as semantic_router
from backend.semantic_search import SemanticSearch
from backend.starter_library import furnish
from backend.store import Conflict, Store
from backend.song_search import SongQuery, SongResults, SongSearch
from backend.song_care_api import router as song_care_router
from backend.font_api import router as font_router
from backend.transitions import InvalidCommand
from backend.usage_api import router as usage_router
from backend.dante_audio import named_capture
from backend.audio_hub import AudioHub
from backend.voice import voice_socket
from backend.voice_engine import VoiceEngine, router as engine_router

ROOT = Path(__file__).resolve().parents[1]
DIST = Path(os.environ.get("EFIR_FRONTEND_DIST", ROOT / "frontend" / "dist")).resolve()


class Updates:
    def __init__(self):
        self.clients: set[asyncio.Queue[State]] = set()

    def publish(self, state: State):
        for queue in self.clients:
            if queue.full():
                queue.get_nowait()
            queue.put_nowait(state)


def schedule_timed_layers(app: FastAPI):
    if app.state.auto_clear:
        app.state.auto_clear.cancel()
    store = app.state.store
    props = [c.ends_ms for c in store.state.program.layers.props if c.ends_ms is not None]
    if store.state.advance_ms is not None:
        props.append(store.state.advance_ms)
    due = min([*props, *deadlines(store.state)], default=None)
    if due is None:
        app.state.auto_clear = None
        return

    def expire():
        try:
            if store.advance_timed_layers(now_ms()):
                app.state.updates.publish(store.state)
        except Exception:
            # Одна неудача не отменяет остальные отсчёты. Повторяем, пока база не освободится.
            logging.exception("Не удалось выполнить отложенное действие показа")
            app.state.auto_clear = asyncio.get_running_loop().call_later(1, expire)
            return
        schedule_timed_layers(app)

    delay = max(0, due - now_ms()) / 1000
    app.state.auto_clear = asyncio.get_running_loop().call_later(delay, expire)


@asynccontextmanager
async def lifespan(app: FastAPI):
    database = Path(os.environ.get("EFIR_DB_PATH", ROOT / ".data" / "efir.sqlite3"))
    app.state.semantic = SemanticSearch(database)
    app.state.songs = SongSearch(database)
    app.state.inputs = Inputs(database)
    app.state.store = Store(
        database,
        resume_epoch=os.environ.get("EFIR_RESUME_EPOCH"),
    )
    try:
        install_translations(app.state.store)
    except (OSError, EOFError, ValueError, KeyError, LZMAError, sqlite3.Error):
        # Служба важнее перевода: пульт открывается и с повреждённым файлом, и с полным диском.
        logging.exception("Не удалось добавить перевод из комплекта")
    if app.state.store.created and os.environ.get("EFIR_STARTER_LIBRARY") == "1":
        try:
            furnish(app.state.store)
        except (OSError, ValueError, KeyError, sqlite3.Error, MediaError):
            # Пульт работает и без примеров.
            logging.exception("Не удалось добавить фоны и гимны из комплекта")
    app.state.catalog = Catalog(app.state.store, database)
    app.state.catalog.start()
    app.state.updates = Updates()
    app.state.propresenter = asyncio.Lock()
    app.state.voice = asyncio.Lock()
    app.state.engine = VoiceEngine()
    app.state.audio = AudioHub(ROOT)
    app.state.auto_clear = None
    schedule_timed_layers(app)
    warmup = asyncio.create_task(asyncio.to_thread(
        app.state.songs.warmup, app.state.store.library.content_version))
    try:
        yield
    finally:
        if app.state.auto_clear:
            app.state.auto_clear.cancel()
        try:
            await app.state.catalog.close()
            await app.state.audio.close()
            await app.state.engine.close()
            await app.state.semantic.invalidate()
            await warmup
        finally:
            app.state.store.close()


app = FastAPI(title="Эфир", lifespan=lifespan, docs_url=None, redoc_url=None)
app.add_middleware(TrustedHostMiddleware, allowed_hosts=["127.0.0.1", "localhost"])
app.include_router(font_router)
app.include_router(engine_router)
app.include_router(media_router)
app.include_router(input_router)
app.include_router(catalog_router)
app.include_router(song_care_router)
app.include_router(semantic_router)
app.include_router(data_router)
app.include_router(desk_settings_router)
app.include_router(usage_router)
app.include_router(bible_import_router)
app.include_router(verse_list_router)


@app.post("/api/songs/search")
async def search_songs(query: SongQuery, request: Request) -> SongResults:
    if not permitted_origin(request.headers):
        raise HTTPException(403, "Поиск доступен из локальной консоли")
    store = request.app.state.store
    return await asyncio.to_thread(request.app.state.songs.search, query,
                                   store.state.library, store.library.content_version)


@app.get("/api/features")
def features(request: Request) -> dict[str, bool]:
    return {"meaning": request.app.state.semantic.installed(),
            "ndi": importlib.util.find_spec("NDIlib") is not None,
            "web": browser_installed()}


@app.get("/api/voice/input")
async def desktop_voice_input():
    return {"capture": "dante" if input_available() else "browser", "named": named_capture(ROOT).is_file()}


@app.get("/api/presentations/trash")
async def presentation_trash(request: Request) -> list[TrashItem]:
    return contents(request.app.state.store.db)


@app.get("/api/presentations/{pid}/versions")
async def versions(pid: str, request: Request, number: int | None = Query(None, ge=1)) -> History:
    try:
        store = request.app.state.store
        return read_history(store.db, store.state.library_id, pid, number)
    except InvalidCommand as error:
        raise HTTPException(404, str(error)) from error


@app.get("/api/presentations/{pid:path}/slides")
async def presentation_slides(pid: str, request: Request) -> PresentationSlides:
    try:
        library = request.app.state.store.library
        record = library.presentation(pid)
        return PresentationSlides(slides=SLIDES.validate_json(record["slides"]),
                                  catalog_version=library.content_version)
    except InvalidCommand as error:
        raise HTTPException(404, str(error)) from error


@app.get("/api/state")
async def snapshot(request: Request) -> State:
    return request.app.state.store.state


@app.get("/api/live/{surface}")
async def live_snapshot(surface: Display, request: Request, screen: UUID | None = None) -> Frame:
    return output_frame(request.app.state.store.state, surface, screen)


@app.post("/api/commands")
async def submit(command: Command, request: Request) -> State:
    if not permitted_origin(request.headers):
        raise HTTPException(403, "Команды доступны из локальной консоли")
    try:
        state, changed = request.app.state.store.apply(command)
    except Conflict as error:
        raise HTTPException(409, str(error)) from error
    except InvalidCommand as error:
        raise HTTPException(400, str(error)) from error
    except sqlite3.OperationalError as error:
        if getattr(error, "sqlite_errorcode", None) != sqlite3.SQLITE_FULL:
            raise
        raise HTTPException(507, "На диске нет места. Освободите место и повторите команду.") from error
    if changed:
        request.app.state.updates.publish(state)
        schedule_timed_layers(request.app)
    return state


@app.get("/api/bible/books")
async def bible_books(request: Request, translation: str = Query(min_length=1, max_length=100)):
    return await asyncio.to_thread(read_shelf, request.app.state.store.path, translation)


@app.get("/api/bible/chapter")
async def bible_chapter(request: Request, translation: str = Query(min_length=1, max_length=100),
                        book: str = Query(min_length=1, max_length=120), chapter: int = Query(ge=1, le=9999)):
    return await asyncio.to_thread(read_shelf, request.app.state.store.path, translation, book, chapter)


@app.get("/api/bible/neighbors")
async def verse_neighbors(request: Request, reference: str = Query(min_length=1, max_length=120)):
    return request.app.state.store.verse_neighbors(reference)


@app.get("/api/bible/translations")
async def bible_translations(request: Request) -> list[str]:
    return request.app.state.store.translations()


@app.get("/api/bible/search")
async def search_bible(request: Request, q: str = Query(min_length=1, max_length=180),
                       translation: str | None = Query(default=None, min_length=1, max_length=100)):
    return await asyncio.to_thread(from_archive, request.app.state.store.path, q, translation)


async def propresenter_action(request: Request, operation):
    if not permitted_origin(request.headers):
        raise HTTPException(403, "Подключение доступно из локальной консоли")
    async with request.app.state.propresenter:
        try:
            return await asyncio.to_thread(operation)
        except BridgeError as error:
            raise HTTPException(502, str(error)) from error


def default_port(store: Store) -> int:
    port = store.state.preferences.propresenter_port
    if port is not None:
        return port
    return Destination(port=os.environ.get("EFIR_PROPRESENTER_PORT", "50001")).port


@app.get("/api/propresenter/port")
async def propresenter_port(request: Request):
    """Порт, который используют проверка и показ, без обращения к ProPresenter."""
    try:
        return {"port": default_port(request.app.state.store)}
    except ValueError as error:
        raise HTTPException(500, "Укажите корректный порт ProPresenter на сервере.") from error


@app.get("/api/propresenter")
async def propresenter_status(request: Request, port: Port | None = None):
    if port is None:
        try:
            port = default_port(request.app.state.store)
        except ValueError as error:
            raise HTTPException(500, "Укажите корректный порт ProPresenter на сервере.") from error
    status = await propresenter_action(request, ProPresenter(port).status)
    return {**status, "port": port}


@app.post("/api/propresenter/show")
async def propresenter_show(settings: ShowVerse, request: Request):
    return await propresenter_action(request, lambda: ProPresenter(settings.port).show(settings.verse))


@app.post("/api/propresenter/hide")
async def propresenter_hide(settings: Destination, request: Request):
    return await propresenter_action(request, ProPresenter(settings.port).hide)


async def stream(socket: WebSocket, surface: Display | None, screen: UUID | None = None):
    if not permitted_origin(socket.headers):
        await socket.close(code=1008)
        return
    await socket.accept()
    queue: asyncio.Queue[State] = asyncio.Queue(maxsize=1)
    updates = socket.app.state.updates
    updates.clients.add(queue)
    queue.put_nowait(socket.app.state.store.state)

    async def send_updates():
        while True:
            try:
                state = await asyncio.wait_for(queue.get(), timeout=5)
            except TimeoutError:
                state = socket.app.state.store.state
            value = state if surface is None else output_frame(state, surface, screen)
            await socket.send_json({**value.model_dump(mode="json"), "now_ms": now_ms()})

    async def wait_for_disconnect():
        while (await socket.receive())["type"] != "websocket.disconnect":
            pass

    tasks = [asyncio.create_task(send_updates()), asyncio.create_task(wait_for_disconnect())]
    try:
        done, _ = await asyncio.wait(tasks, return_when=asyncio.FIRST_COMPLETED)
        for task in done:
            try:
                task.result()
            except (WebSocketDisconnect, OSError):
                pass
    finally:
        updates.clients.discard(queue)
        for task in tasks:
            task.cancel()
        await asyncio.gather(*tasks, return_exceptions=True)


@app.websocket("/ws")
async def operator(socket: WebSocket):
    await stream(socket, None)


@app.websocket("/ws/voice")
async def voice(socket: WebSocket):
    if not socket.headers.get("origin") or not permitted_origin(socket.headers):
        await socket.close(code=1008)
        return
    await voice_socket(socket)


@app.websocket("/ws/{surface}")
async def viewer(surface: Display, socket: WebSocket, screen: UUID | None = None):
    await stream(socket, surface, screen)


# Чужая страница не должна показывать пульт в прозрачной рамке и ловить нажатия оператора.
OWN_FRAMES = {"Content-Security-Policy": "frame-ancestors 'self'", "X-Frame-Options": "SAMEORIGIN"}


# В реестре Windows для .js иногда указан text/plain.
mimetypes.add_type("text/javascript", ".js")
mimetypes.add_type("text/css", ".css")

if (DIST / "assets").is_dir():
    app.mount("/assets", StaticFiles(directory=DIST / "assets"))


@app.get("/efir.svg")
async def favicon():
    # Поддерживаем прежний адрес при раздельном обновлении пульта и сервера.
    icon = DIST / "assets/ether.ico"
    return FileResponse(icon if icon.is_file() else DIST / "efir.svg")


@app.get("/")
@app.get("/scripture")
@app.get("/scripture/assistant")
@app.get("/display/{surface}")
async def frontend(surface: Display | None = None):
    if not (DIST / "index.html").is_file():
        raise HTTPException(503, "Run npm run build in app/frontend first. Сначала соберите интерфейс: npm run build в app/frontend")
    # Постоянный адрес WebView2 не должен удерживать ссылки на прошлую сборку.
    return FileResponse(DIST / "index.html", headers={"Cache-Control": "no-store", **OWN_FRAMES})
