from asyncio import to_thread
from math import ceil, floor
from pathlib import Path
import shutil
from sqlite3 import Connection
from typing import AsyncIterable, Literal
from uuid import uuid4

from pydantic import BaseModel, Field

from backend.media_order import ordered
from backend.media_options import MediaFit, MediaOptions


WRITE_SIZE = 4 * 1024 * 1024
HEADER_SIZE = 4096
DISK_RESERVE = 1024 ** 3

MediaScope = Literal["visual", "audio"]
MEDIA_SCHEMA = """
    CREATE TABLE IF NOT EXISTS media_assets (
        id TEXT PRIMARY KEY, name TEXT NOT NULL, kind TEXT NOT NULL,
        content_type TEXT NOT NULL, size INTEGER NOT NULL
    );
"""


class MediaAsset(BaseModel):
    id: str
    name: str
    kind: Literal["image", "video", "audio"]
    content_type: str
    size: int
    poster: bool = False
    source_id: str | None = None
    options: MediaOptions | None = None


class MediaCue(BaseModel):
    asset: MediaAsset
    start_ms: int
    paused_ms: int | None = None
    fit: MediaFit = "cover"
    clip: bool = False
    pending: list[MediaAsset] = Field(default_factory=list)
    finished: bool = False


class MediaError(Exception):
    def __init__(self, message: str, status: int = 400):
        super().__init__(message)
        self.status = status


def detect_type(header: bytes, scope: MediaScope = "visual") -> tuple[str, str]:
    if scope == "audio":
        if header.startswith(b"fLaC"):
            return "audio", "audio/flac"
        if header.startswith(b"OggS") and len(header) >= 28:
            first = 27 + header[26]
            if header.startswith((b"OpusHead", b"\x01vorbis"), first):
                return "audio", "audio/ogg"
        if header[4:12] == b"ftypM4A ":
            return "audio", "audio/mp4"
        if header[:4] == b"RIFF" and header[8:12] == b"WAVE":
            return "audio", "audio/wav"
        if len(header) >= 10 and header[:3] == b"ID3" and header[3] in (2, 3, 4):
            return "audio", "audio/mpeg"
        if (len(header) >= 4 and header[0] == 0xFF and header[1] & 0xE0 == 0xE0
                and header[1] & 0x18 != 0x08 and header[1] & 0x06 == 0x02
                and header[2] >> 4 not in (0, 15) and header[2] & 0x0C != 0x0C):
            return "audio", "audio/mpeg"
        raise MediaError("Выберите аудиофайл MP3, WAV, M4A, FLAC, OGG или Opus.", 415)
    if header.startswith(b"\x89PNG\r\n\x1a\n"):
        return "image", "image/png"
    if header.startswith(b"\xff\xd8\xff"):
        return "image", "image/jpeg"
    if header[:4] == b"RIFF" and header[8:12] == b"WEBP":
        return "image", "image/webp"
    if header[4:8] == b"ftyp":
        return "video", "video/mp4"
    if header.startswith(b"\x1a\x45\xdf\xa3") and b"webm" in header:
        return "video", "video/webm"
    raise MediaError("Выберите PNG, JPEG, WebP, MP4 или WebM.", 415)


def check_space(directory: Path, size: int) -> None:
    free = shutil.disk_usage(directory).free
    required = size + DISK_RESERVE
    if free < required:
        # Округляем в разные стороны, чтобы даже при малой нехватке числа различались.
        hundredth_gb = 10_000_000
        needed_gb = f"{ceil(required / hundredth_gb) / 100:.2f}".replace(".", ",")
        free_gb = f"{floor(free / hundredth_gb) / 100:.2f}".replace(".", ",")
        raise MediaError(f"Недостаточно места на диске медиатеки. Нужно {needed_gb} ГБ "
                         f"с учётом запаса 1 ГиБ для базы и Windows, свободно {free_gb} ГБ.", 507)


def import_type(header: bytes, scope: MediaScope, replacement_for: str | None) -> tuple[str, str]:
    kind, content_type = detect_type(header, scope)
    if replacement_for and kind != replacement_for:
        raise MediaError("Для замены выберите файл того же типа.", 415)
    return kind, content_type


class MediaLibrary:
    def __init__(self, database: Connection, db_path: Path):
        self.db = database
        self.directory = db_path.with_name(db_path.name + ".media")

    def source(self, identifier: str) -> Path:
        row = self.db.execute("SELECT original FROM media_options WHERE asset_id=?", (identifier,)).fetchone()
        return self.directory / ((row and row[0]) or identifier)

    @staticmethod
    def asset(row, poster=False):
        settings = row["settings"]
        return MediaAsset(**dict(row), poster=poster,
                          options=MediaOptions.model_validate_json(settings) if settings else None)

    def list(self, scope: MediaScope = "visual") -> list[MediaAsset]:
        rows = self.db.execute("""SELECT a.*, o.settings, o.original AS source_id, COALESCE(o.original,a.id) AS source
            FROM media_assets a LEFT JOIN media_options o ON a.id=o.asset_id
            WHERE (a.kind = 'audio') = ? AND COALESCE(o.archived,0)=0 ORDER BY a.rowid DESC""", (scope == "audio",))
        assets = [self.asset(row, (self.directory / (row["source"] + ".jpg")).is_file()) for row in rows]

        return assets if scope == "audio" else ordered(self.db, "all", assets, lambda a: a.id, new_first=True)

    def resolve(self, identifier: str) -> tuple[MediaAsset, Path] | None:
        row = self.db.execute("""SELECT a.*, o.settings, o.original AS source_id FROM media_assets a
            LEFT JOIN media_options o ON o.asset_id=a.id WHERE a.id=?""", (identifier,)).fetchone()
        if row is None:
            return None
        asset = self.asset(row)
        file = self.source(asset.id)
        return (asset, file) if file.is_file() else None

    async def import_stream(self, filename: str, stream: AsyncIterable[bytes], content_length: int | None,
                            collection_id: str | None = None, scope: MediaScope = "visual", playlist_id: str | None = None,
                            replacement_for: str | None = None, audio_duration: float = 0) -> MediaAsset:
        if scope == "audio" and collection_id is not None:
            raise MediaError("Коллекции предназначены для изображений и видео.")
        filename = filename.replace("\\", "/").rsplit("/", 1)[-1]
        filename = "".join(char for char in filename if char.isprintable()).strip()[:180]
        if not filename:
            raise MediaError("Укажите имя медиафайла.")
        self.directory.mkdir(parents=True, exist_ok=True)
        if content_length is not None:
            check_space(self.directory, content_length)
        identifier = uuid4().hex
        destination = self.directory / identifier
        partial = self.directory / (identifier + ".part")
        size = 0
        buffer = bytearray()
        detected = None
        try:
            with partial.open("xb") as writer:
                async for chunk in stream:
                    size += len(chunk)
                    remaining = memoryview(chunk)
                    while remaining:
                        count = min(WRITE_SIZE - len(buffer), len(remaining))
                        buffer.extend(remaining[:count])
                        remaining = remaining[count:]
                        if detected is None and len(buffer) >= HEADER_SIZE:
                            detected = import_type(bytes(buffer[:HEADER_SIZE]), scope, replacement_for)
                        if len(buffer) == WRITE_SIZE:
                            await to_thread(writer.write, buffer)
                            buffer.clear()
                kind, content_type = detected or import_type(bytes(buffer), scope, replacement_for)
                if buffer:
                    await to_thread(writer.write, buffer)
            asset = MediaAsset(id=identifier, name=filename, kind=kind, content_type=content_type, size=size)
            if audio_duration and kind == "audio" and not replacement_for:
                asset.options = MediaOptions(duration=audio_duration)
            partial.replace(destination)
            try:
                with self.db:
                    self.db.execute("INSERT INTO media_assets VALUES (?, ?, ?, ?, ?)",
                                    (asset.id, asset.name, asset.kind, asset.content_type, asset.size))
                    if replacement_for:
                        self.db.execute("INSERT INTO media_options(asset_id, settings, archived) VALUES (?, '{}', 1)",
                                        (asset.id,))
                    if asset.options:
                        self.db.execute("INSERT INTO media_options(asset_id, settings) VALUES (?, ?)",
                                        (asset.id, asset.options.model_dump_json()))
                    if playlist_id:
                        self.db.execute("INSERT INTO media_playlist_additions VALUES (?, ?)", (playlist_id, asset.id))
                    if collection_id is not None:
                        if self.db.execute('SELECT 1 FROM media_collections WHERE id = ?', (collection_id,)).fetchone() is None:
                            raise MediaError('Коллекция не найдена.', 404)
                        self.db.execute('INSERT INTO media_memberships VALUES (?, ?)', (collection_id, asset.id))
            except Exception:
                destination.unlink(missing_ok=True)
                raise
            return asset
        finally:
            partial.unlink(missing_ok=True)
