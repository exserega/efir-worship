"""Правки медиатеки без изменения снимка программы или файлов на диске."""

import json
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, Field

from backend.media import MediaError
from backend.media_options import MediaOptions
from backend.stage_control import InvalidCommand
from backend.media_order import ordered
from backend.media_playlists import nodes_in, operator_playlists


class ShelfChange(BaseModel):
    id: UUID
    kind: Literal["save", "delete", "duplicate", "move", "sort"]
    view: str = Field(max_length=100)
    key: str = Field(max_length=100)
    asset_id: UUID
    destination: str = Field(default="", max_length=100)
    anchor: str = Field(default="", max_length=100)
    name: str = Field(default="", max_length=180)
    options: MediaOptions | None = None
    previous: MediaOptions | None = None
    previous_name: str = ""
    previous_source: UUID | None = None
    replacement: UUID | None = None
    follow: str = Field(default="", max_length=100)
    previous_follow: str = ""
    order: Literal["name", "type", "size", "newest", "reverse", "custom"] = "name"
    sequence: list[str] = Field(default_factory=list, exclude_if=lambda v: not v)


def entries(store, view):
    if view in ("all", "image", "video"):
        assets = store.db.execute("""SELECT a.id FROM media_assets a
            LEFT JOIN media_options o ON a.id=o.asset_id
            WHERE a.kind!='audio' AND (?='all' OR a.kind=?) AND COALESCE(o.archived,0)=0
            ORDER BY a.rowid DESC""", (view, view))
        keys = ordered(store.db, "all", [row[0] for row in assets], str, new_first=True)
        return {key: key for key in keys}
    if view.startswith("collection/"):
        for collection in store.media_collections.list_collections():
            if view == "collection/" + collection.id:
                return {key: key for key in collection.asset_ids}
    if view.startswith("playlist/"):
        for node in nodes_in(operator_playlists(store.db)):
            if view == "playlist/" + node.id:
                return {entry.key: entry.asset_id for entry in node.entries}
    raise MediaError("Перечень изменился. Откройте медиатеку заново.", 409)


def audio_entries(db, view):
    if view == "audio":
        return {row[0]: row[0] for row in db.execute("""SELECT a.id FROM media_assets a
            LEFT JOIN media_options o ON a.id=o.asset_id
            WHERE a.kind='audio' AND COALESCE(o.archived,0)=0""")}
    for node in nodes_in(operator_playlists(db, "audio")):
        if view == "audio/" + node.id:
            return {entry.key: entry.asset_id for entry in node.entries}
    raise MediaError("Плейлист изменился. Откройте аудиотеку заново.", 409)


def follows(db, view):
    return dict(db.execute("SELECT entry, target FROM media_follows WHERE view=?", (view,)))


def sequence(store, command, asset):
    if not command.view or not command.entry:
        return []
    return linked_assets(store, command.view, command.entry, asset, command.follow)


def linked_assets(store, view, key, asset, expected=None):
    links = follows(store.db, view)
    if expected is not None and expected != links.get(key, ""):
        raise InvalidCommand("Автосмена изменилась. Откройте медиатеку заново.")
    if not links.get(key):
        return []
    try:
        rows = entries(store, view)
    except MediaError as exc:
        raise InvalidCommand(str(exc)) from exc
    if rows.get(key) != asset.id:
        raise InvalidCommand("Состав медиатеки изменился. Откройте её заново.")
    successors = dict(zip(rows, list(rows)[1:]))
    visited = {key}
    queue = []
    while links.get(key):
        key = successors.get(key) if links[key] == "next" else links[key]
        if not key or key in visited:
            break
        visited.add(key)
        item = store.media.resolve(rows.get(key)) if rows.get(key) else None
        if not item or item[0].kind == "audio":
            raise InvalidCommand("Следующая вставка недоступна. Проверьте настройки медиатеки.")
        queue.append(item[0])
    return queue


def write_order(store, view, keys):
    if view in ("image", "video"):
        subset = set(keys)
        replacements = iter(keys)
        keys = [next(replacements) if key in subset else key for key in entries(store, "all")]
        view = "all"
    store.db.execute("INSERT OR REPLACE INTO media_orders VALUES (?,?)", (view, json.dumps(keys)))


def remove(db, view, key, identifier, archive=False):
    if view.startswith(("playlist/", "audio/")):
        playlist = view.split("/", 1)[1]
        added = key == identifier and db.execute(
            "DELETE FROM media_playlist_additions WHERE playlist=? AND asset_id=?", (playlist, identifier)).rowcount
        if not added:
            hidden = view if view.startswith("audio/") else playlist
            db.execute("INSERT INTO media_hidden_entries VALUES (?,?)", (hidden, key))
    elif view.startswith("collection/"):
        db.execute("DELETE FROM media_memberships WHERE collection_id=? AND asset_id=?", (view.split("/")[1], identifier))
    elif archive:
        db.execute("""INSERT INTO media_options(asset_id, settings, archived) VALUES (?, '{}', 1)
            ON CONFLICT(asset_id) DO UPDATE SET archived=1""", (identifier,))
        db.execute("DELETE FROM media_memberships WHERE asset_id=?", (identifier,))
        db.execute("DELETE FROM media_playlist_additions WHERE asset_id=?", (identifier,))
        db.execute("DELETE FROM media_follows WHERE entry=? OR target=?", (identifier, identifier))
    else:
        return
    db.execute("DELETE FROM media_follows WHERE view=? AND (entry=? OR target=?)", (view, key, key))


def save(store, change, asset, rows):
    db = store.db
    options = change.options
    name = change.name.strip()
    if not options or not name or not name.isprintable():
        raise MediaError("Введите название материала.")
    current = follows(db, change.view).get(change.key, "")
    if (change.previous_name, change.previous, change.previous_follow) != (asset.name, asset.options, current):
        raise MediaError("Свойства уже изменены. Скопируйте ввод и откройте медиатеку заново.", 409)
    if (change.previous_source.hex if change.previous_source else None) != asset.source_id:
        raise MediaError("Файл уже заменён. Откройте свойства заново.", 409)
    if asset.kind == "audio" and options.sound_effect and options.audio_playback == "next":
        options = options.model_copy(update={"audio_playback": "once"})
    if asset.kind == "video" or (asset.kind == "audio" and (options.start or options.stop)):
        if options.stop > options.duration or (options.stop or options.duration) <= options.start:
            raise MediaError("Проверьте точки входа и выхода.")
    if options.markers and (asset.kind == "image" or any(m.at > options.duration for m in options.markers)):
        raise MediaError("Метки должны находиться в пределах записи.")
    if options.crop:
        top, right, bottom, left = options.crop
        if min(options.crop) < 0 or top + bottom >= 100 or left + right >= 100:
            raise MediaError("Проверьте обрезку изображения.")
    if options.poster_time is not None and (asset.kind != "video" or options.poster_time >= options.duration):
        raise MediaError("Выберите кадр в пределах видео.")
    if change.follow:
        if change.follow != "next" and (not rows.get(change.follow) or change.follow == change.key):
            raise MediaError("Выберите другую доступную вставку.")
        if not options.length_ms(asset.kind, options.foreground):
            raise MediaError("Укажите длительность или ограничьте число повторов.")
    db.execute("UPDATE media_assets SET name=? WHERE id=?", (name, asset.id))
    db.execute("""INSERT INTO media_options(asset_id, settings, renamed) VALUES (?,?,?)
        ON CONFLICT(asset_id) DO UPDATE SET settings=excluded.settings, renamed=MAX(renamed,excluded.renamed)""",
               (asset.id, options.model_dump_json(), int(name != asset.name)))
    if change.replacement:
        source = change.replacement.hex
        hidden = db.execute("SELECT archived FROM media_options WHERE asset_id=? AND original IS NULL",
                            (source,)).fetchone()
        new = store.media.resolve(source)
        if not hidden or not hidden[0] or not new or new[0].kind != asset.kind:
            raise MediaError("Не удалось заменить файл. Проверьте его тип и доступность.")
        db.execute("UPDATE media_assets SET content_type=?, size=? WHERE id=?",
                   (new[0].content_type, new[0].size, asset.id))
        db.execute("UPDATE media_options SET original=? WHERE asset_id=?", (source, asset.id))
    if asset.kind != "audio":
        db.execute("INSERT OR REPLACE INTO media_follows VALUES (?,?,?)", (change.view, change.key, change.follow))


def transfer(store, change, asset):
    db = store.db
    target = change.destination or change.view
    identifier = asset.id
    if target in ("image", "video") and target != asset.kind:
        raise MediaError("Выберите список подходящего типа.")
    rows = entries(store, target)
    keys = list(rows)
    if change.anchor and change.anchor not in rows:
        raise MediaError("Место вставки изменилось. Выберите его заново.", 409)
    if change.kind == "duplicate":
        identifier = change.id.hex
        if db.execute("SELECT 1 FROM media_assets WHERE id=?", (identifier,)).fetchone():
            raise MediaError("Идентификатор материала занят.", 409)
        db.execute("INSERT INTO media_assets VALUES (?,?,?,?,?)",
                   (identifier, asset.name[:171] + " — копия", asset.kind, asset.content_type, asset.size))
        db.execute("INSERT INTO media_options(asset_id, original, settings) VALUES (?,?,?)",
                   (identifier, store.media.source(asset.id).name, (asset.options or MediaOptions()).model_dump_json()))
    elif change.view != target and "/" in change.view:
        remove(db, change.view, change.key, identifier)
    key = change.key if target == change.view and change.kind == "move" else identifier
    if key in keys:
        if key == change.anchor:
            return key
        keys.remove(key)
    elif target.startswith("collection/"):
        db.execute("INSERT INTO media_memberships VALUES (?,?)", (target.split("/")[1], identifier))
    elif target.startswith("playlist/"):
        db.execute("INSERT INTO media_playlist_additions VALUES (?,?)", (target.split("/")[1], identifier))
    keys.insert(keys.index(change.anchor) + 1 if change.anchor else len(keys), key)
    write_order(store, target, keys)
    return key


def change_shelf(store, change):
    db = store.db
    with db:
        existing = db.execute("SELECT payload, result FROM media_changes WHERE id=?", (change.id.hex,)).fetchone()
        payload = change.model_dump_json()
        if existing:
            if existing[0] != payload and ShelfChange.model_validate_json(existing[0]) != change:
                raise MediaError("Идентификатор операции занят.", 409)
            return existing[1]
        audio = change.view == "audio" or change.view.startswith("audio/")
        if audio and (change.kind not in ("save", "delete") or change.follow):
            raise MediaError("Эта команда недоступна для аудио.")
        rows = audio_entries(db, change.view) if audio else entries(store, change.view)
        key = change.key
        item = store.media.resolve(change.asset_id.hex)
        if not item or rows.get(key) != change.asset_id.hex or (item[0].kind == "audio") != audio:
            raise MediaError("Материал недоступен. Обновите медиатеку.", 409)
        asset = item[0]
        if change.kind == "save":
            save(store, change, asset, rows)
        elif change.kind == "delete":
            remove(db, change.view, key, asset.id, archive=True)
        elif change.kind == "sort" and change.order == "custom":
            if len(change.sequence) != len(rows) or set(change.sequence) != rows.keys():
                raise MediaError("Список изменился. Откройте медиатеку заново.", 409)
            write_order(store, change.view, change.sequence)
        elif change.kind == "sort":
            data = {row[0]: row for row in db.execute("SELECT id,name,kind,size,rowid FROM media_assets")}

            def order(entry):
                row = data.get(rows[entry])
                if not row:
                    return (True,)
                return (False, {"name": row[1].casefold(), "type": row[2], "size": -row[3],
                                "newest": -row[4]}[change.order], row[1].casefold())

            keys = list(reversed(rows)) if change.order == "reverse" else sorted(rows, key=order)
            write_order(store, change.view, keys)
        else:
            key = transfer(store, change, asset)
        db.execute("INSERT INTO media_changes VALUES (?,?,?)", (change.id.hex, payload, key))
    return key


def slide_background(store, source):
    """Плейлист следует тем же связям «Следующая вставка», что и запуск из полки."""
    view = source if source.startswith("playlist/") else "all"
    try:
        rows = entries(store, view)
    except MediaError as exc:
        raise InvalidCommand(str(exc)) from exc
    key = next(iter(rows), "") if view != "all" else source
    item = store.media.resolve(rows[key]) if rows.get(key) else None
    if not item or item[0].kind == "audio":
        raise InvalidCommand("Фон отсутствует. Проверьте действия слайда.")
    return item[0], linked_assets(store, view, key, item[0])
