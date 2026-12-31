"""Import the local Media playlist tree and copy its referenced backgrounds into Efir."""
import argparse
import hashlib
import json
import os
import shutil
import subprocess
from contextlib import closing
from pathlib import Path

from backend.media import MediaError, detect_type
from backend.media_playlists import MediaPlaylist, PlaylistEntry, read_playlists
from pilot.convert_footage import converted_path
from backend.store import Store
from pilot.import_song import source_id


def source_path(entry, root, converted=None):
    actions = [a for a in entry.get("cue", {}).get("actions", []) if a.get("isEnabled")]
    if len(actions) != 1 or "media" not in actions[0]:
        raise ValueError("Позиция требует отдельного действия")
    element = actions[0]["media"]["element"]
    if "liveVideo" in element:
        raise ValueError("Вход камеры требует подключения на площадке")
    ref = element["url"]["local"]
    path = (root / ref["path"]).resolve()
    if ref.get("root") != "ROOT_SHOW" or not path.is_relative_to(root):
        raise ValueError("Внешняя ссылка")
    if not path.is_file():
        raise ValueError("Файл отсутствует: " + ref["path"])
    if path.suffix.lower() not in {".mp4", ".webm", ".jpg", ".jpeg", ".png", ".webp"}:
        if converted and path.suffix.lower() in {".avi", ".mov"}:
            candidate = converted_path(path, converted)
            if candidate.is_file():
                return candidate
        raise ValueError("Требуется преобразование " + path.suffix)
    return path


def copy_asset(store, path, name=None, scope="visual"):
    directory = store.media.directory
    directory.mkdir(exist_ok=True)
    with path.open("rb") as source:
        kind, mime = detect_type(source.read(4096), scope)
        size = path.stat().st_size
        source.seek(0)
        digest = hashlib.file_digest(source, "sha256").hexdigest()
        asset = source_id("media-content", digest)
        destination = directory / asset
        if not destination.is_file() or destination.stat().st_size != size:
            partial = destination.with_suffix(".part")
            try:
                source.seek(0)
                with partial.open("wb") as target:
                    shutil.copyfileobj(source, target, length=4 * 1024 * 1024)
                with partial.open("rb") as check:
                    if hashlib.file_digest(check, "sha256").hexdigest() != digest:
                        raise ValueError("Файл изменился во время копирования")
                partial.replace(destination)
            finally:
                partial.unlink(missing_ok=True)
    with store.db:
        store.db.execute("INSERT OR IGNORE INTO media_assets VALUES (?,?,?,?,?)", (asset, name or path.name, kind, mime, size))
    return asset, kind


def create_poster(ffmpeg, destination):
    poster = destination.with_suffix(".jpg")
    if poster.is_file():
        return
    temp = destination.with_suffix(".preview.jpg")
    try:
        subprocess.run([ffmpeg, "-v", "error", "-y", "-ss", "1", "-i", str(destination),
                        "-frames:v", "1", "-vf", "scale=320:-2", str(temp)], check=True)
        temp.replace(poster)
    finally:
        temp.unlink(missing_ok=True)


def import_tree(store, document, root, ffmpeg, report, *, converted=None, fill_missing=False):
    root = root.resolve()
    copied = {}
    def flatten(nodes):
        for node in nodes:
            yield node
            yield from flatten(node.children)
    previous = {node.id: node for node in flatten(read_playlists(store.db))} if fill_missing else {}

    if fill_missing and not previous:
        raise ValueError("Сначала импортируйте дерево медиаплейлистов")

    def visit(node):
        group = MediaPlaylist(id=node["uuid"]["string"], name=node.get("name") or "Мультимедиа")
        entries = node.get("items", {}).get("items", [])
        before = previous.get(group.id)
        if fill_missing and (not before or before.name != group.name or
                             [r.name for r in before.entries] != [e.get("name") or "Медиа" for e in entries]):
            raise ValueError("Дерево изменилось. Для этого экспорта нужен полный импорт")
        for index, entry in enumerate(entries):
            if before and before.entries[index].asset_id:
                group.entries.append(before.entries[index])
                continue
            row = PlaylistEntry(name=entry.get("name") or "Медиа")
            try:
                path = source_path(entry, root, converted)
                if path not in copied:
                    name = row.name + ".mp4" if converted and path.parent == converted else path.name
                    copied[path] = copy_asset(store, path, name)
                row.asset_id, kind = copied[path]
                if ffmpeg and kind == "video":
                    create_poster(ffmpeg, store.media.directory / row.asset_id)
            except (KeyError, OSError, ValueError, MediaError, subprocess.SubprocessError) as error:
                row.issue = str(error)
                report.append(dict(playlist=group.name, item=row.name, reason=row.issue))
            group.entries.append(row)
        group.children = [visit(child) for child in node.get("playlists", {}).get("playlists", [])]
        return group

    nodes = [visit(p) for p in document["rootNode"]["playlists"]["playlists"]]
    if fill_missing and set(previous) != {node.id for node in flatten(nodes)}:
        raise ValueError("Состав плейлистов изменился. Нужен полный импорт")
    with store.db:
        store.db.execute("INSERT OR REPLACE INTO media_playlist_sources VALUES (?,?)",
                         ("ProPresenter/Media", json.dumps([n.model_dump() for n in nodes], ensure_ascii=False)))


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("document", type=Path)
    cli.add_argument("show_root", type=Path)
    cli.add_argument("--ffmpeg")
    cli.add_argument("--converted", type=Path)
    cli.add_argument("--fill-missing", action="store_true", help="Дополнить пропуски в том же экспорте")
    cli.add_argument("--report", type=Path, required=True)
    args = cli.parse_args()
    issues = []
    with closing(Store(Path(os.environ["EFIR_DB_PATH"]).resolve(strict=True))) as store:
        import_tree(store, json.loads(args.document.read_text("utf8")), args.show_root.resolve(), args.ffmpeg, issues,
                    converted=args.converted.resolve() if args.converted else None, fill_missing=args.fill_missing)
    args.report.write_text(json.dumps(issues, ensure_ascii=False, indent=2), encoding="utf8")
