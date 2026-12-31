"""Локальная структура аудиотеки. Изменения не затрагивают файлы и кадры."""
import json
from typing import Literal
from uuid import uuid4

from pydantic import BaseModel, ConfigDict, Field

from backend.media import MediaError
from backend.media_actions import audio_entries, remove
from backend.media_playlists import AUDIO_LAYOUT, MediaPlaylist, audio_layout, nodes_in, operator_playlists


class FolderEdit(BaseModel):
    model_config = ConfigDict(extra="forbid")
    action: Literal["create", "rename", "duplicate", "delete", "before", "after", "add", "move"]
    folder: str = Field(default="", max_length=128)
    name: str = Field(default="", max_length=80)
    target: str = Field(default="", max_length=128)
    asset: str = Field(default="", max_length=128)
    entry: str = Field(default="", max_length=256)


def lookup(roots, identifier, depth=0):
    for item in roots:
        if item.id == identifier:
            return item, roots, depth
        child = lookup(item.children, identifier, depth + 1)
        if child:
            return child


def required(roots, identifier):
    found = lookup(roots, identifier)
    if not found:
        raise MediaError("Папка больше недоступна. Обновите аудиотеку.", 409)
    return found


def title(value, siblings, current=None):
    name = " ".join(value.split())
    if not name or len(name) > 80:
        raise MediaError("Введите название папки до 80 символов.")
    if any(node is not current and node.name.casefold() == name.casefold() for node in siblings):
        raise MediaError("Такая папка уже есть на этом уровне.", 409)
    return name


def duplicate(source):
    copy = source.model_copy(deep=True)
    for node in nodes_in([copy]):
        node.id = str(uuid4())
        for entry in node.entries:
            entry.key = uuid4().hex
    return copy


def transfer(db, edit, folders):
    dest = required(folders, edit.target)[0]
    if edit.target == edit.folder:
        raise MediaError("Выберите другую папку.")
    if edit.asset not in audio_entries(db, "audio"):
        raise MediaError("Дорожка недоступна.", 409)
    if any(entry.asset_id == edit.asset for entry in dest.entries):
        raise MediaError("Дорожка уже есть в этой папке.", 409)
    if edit.action == "move":
        source = required(folders, edit.folder)[0]
        if not any(e.key == edit.entry and e.asset_id == edit.asset for e in source.entries):
            raise MediaError("Список дорожек изменился. Повторите выбор.", 409)
        remove(db, "audio/" + source.id, edit.entry, edit.asset)
    db.execute("INSERT INTO media_playlist_additions VALUES (?,?)", (dest.id, edit.asset))


def change_folders(db, edit):
    with db:
        db.execute("BEGIN IMMEDIATE")
        if edit.action in ("add", "move"):
            transfer(db, edit, operator_playlists(db, "audio"))
            return
        roots, hidden, imported = audio_layout(db)
        node, siblings, depth = required(roots, edit.folder) if edit.folder else (None, roots, -1)
        if edit.action == "create":
            if depth >= 7:
                raise MediaError("Доступно до восьми уровней папок.")
            parent = node.children if node else roots
            parent.append(MediaPlaylist(id=str(uuid4()), name=title(edit.name, parent)))
        elif not node:
            raise MediaError("Выберите папку.")
        elif edit.action == "rename":
            node.name = title(edit.name, siblings, node)
        elif edit.action == "duplicate":
            source = required(operator_playlists(db, "audio"), node.id)[0]
            copy = duplicate(source)
            copy.name = title(edit.name, siblings)
            siblings.insert(siblings.index(node) + 1, copy)
        elif edit.action == "delete":
            removed = {item.id for item in nodes_in([node])}
            siblings.remove(node)
            hidden.update(removed & imported)
            for identifier in removed:
                db.execute("""DELETE FROM media_playlist_additions WHERE playlist=? AND asset_id IN
                              (SELECT id FROM media_assets WHERE kind='audio')""", (identifier,))
                db.execute("DELETE FROM media_hidden_entries WHERE playlist=?", ("audio/" + identifier,))
                db.execute("DELETE FROM media_orders WHERE view=?", ("audio/" + identifier,))
                db.execute("DELETE FROM media_follows WHERE view=?", ("audio/" + identifier,))
        else:
            anchor, others, _ = required(roots, edit.target)
            if others is not siblings or anchor is node:
                raise MediaError("Менять порядок можно только внутри одного уровня.")
            siblings.remove(node)
            siblings.insert(siblings.index(anchor) + int(edit.action == "after"), node)

        for item in nodes_in(roots):
            if item.id in imported:
                item.entries = []
        document = {"roots": [item.model_dump() for item in roots], "hidden": sorted(hidden)}
        db.execute("INSERT OR REPLACE INTO media_playlist_sources VALUES (?,?)",
                   (AUDIO_LAYOUT, json.dumps(document, ensure_ascii=False)))
