import json
from sqlite3 import Connection
from uuid import NAMESPACE_URL, uuid5

from backend.media_order import ordered

from pydantic import BaseModel, Field


class PlaylistEntry(BaseModel):
    key: str = ""
    name: str
    asset_id: str | None = None
    issue: str | None = None
    duration: float | None = Field(default=None, exclude_if=lambda value: value is None)


class MediaPlaylist(BaseModel):
    id: str
    name: str
    entries: list[PlaylistEntry] = Field(default_factory=list)
    children: list["MediaPlaylist"] = Field(default_factory=list)


PLAYLIST_SCHEMA = """CREATE TABLE IF NOT EXISTS media_playlist_sources (
    source TEXT PRIMARY KEY, document TEXT NOT NULL
)"""


AUDIO_LAYOUT = "Efir/Audio"
AUDIO_IMPORT = "ProPresenter/Audio"


def audio_layout(db):
    # Раскладка оператора и импорт живут отдельно. Повторный импорт обновляет
    # содержимое исходных папок, сохраняя локальные имена, порядок и добавления.
    sources = dict(db.execute("SELECT source,document FROM media_playlist_sources WHERE source IN (?,?)",
                              (AUDIO_IMPORT, AUDIO_LAYOUT)))
    original = [MediaPlaylist.model_validate(node) for node in json.loads(sources.get(AUDIO_IMPORT, "[]"))]
    layout = json.loads(sources.get(AUDIO_LAYOUT, "{}"))
    roots = [MediaPlaylist.model_validate(node) for node in layout.get("roots", [])]
    hidden = set(layout.get("hidden", []))
    known = {item.id: item for item in nodes_in(roots)}

    def include(source, parent):
        if source.id in hidden:
            return
        node = known.get(source.id)
        if node is None:
            node = MediaPlaylist(id=source.id, name=source.name)
            parent.append(node)
        node.entries = source.entries
        for child in source.children:
            include(child, node.children)

    for item in original:
        include(item, roots)
    return roots, hidden, {node.id for node in nodes_in(original)}


def read_playlists(db: Connection, scope="visual") -> list[MediaPlaylist]:
    if scope == "audio":
        return audio_layout(db)[0]
    return [MediaPlaylist.model_validate(node) for (document,) in db.execute(
        "SELECT document FROM media_playlist_sources WHERE source NOT IN (?,?) ORDER BY source",
        (AUDIO_IMPORT, AUDIO_LAYOUT)) for node in json.loads(document)]


def nodes_in(nodes):
    for node in nodes:
        yield node
        yield from nodes_in(node.children)


def operator_playlists(db, scope="visual"):
    roots = read_playlists(db, scope)
    additions = {}
    for playlist, asset, name in db.execute("""SELECT p.playlist, a.id, a.name FROM media_playlist_additions p
            JOIN media_assets a ON a.id=p.asset_id
            WHERE (a.kind = 'audio') = ? ORDER BY p.rowid""", (scope == "audio",)):
        additions.setdefault(playlist, []).append(PlaylistEntry(key=asset, asset_id=asset, name=name))
    hidden = set(map(tuple, db.execute("SELECT playlist, entry FROM media_hidden_entries")))
    names = {row[0]: row[1] if not row[2] else None for row in db.execute("""
        SELECT a.id, a.name, o.archived FROM media_assets a JOIN media_options o ON o.asset_id=a.id
        WHERE o.renamed OR o.archived""")}
    for node in nodes_in(roots):
        occurrences = {}
        for entry in node.entries:
            occurrence = occurrences.get(entry.name, 0)
            occurrences[entry.name] = occurrence + 1
            if not entry.key:
                entry.key = uuid5(NAMESPACE_URL, json.dumps([node.id, entry.name, occurrence])).hex
        hidden_id = "audio/" + node.id if scope == "audio" else node.id
        node.entries = [e for e in node.entries if (hidden_id, e.key) not in hidden]
        node.entries.extend(additions.get(node.id, []))
        node.entries = [e for e in node.entries if names.get(e.asset_id, "") is not None]
        for entry in node.entries:
            if entry.asset_id in names:
                entry.name = names[entry.asset_id]
        view = hidden_id if scope == "audio" else "playlist/" + node.id
        node.entries = ordered(db, view, node.entries, lambda e: e.key)
    return roots
