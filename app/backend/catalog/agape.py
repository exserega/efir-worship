"""Чтение Agape Worship. Нет операций записи во внешний проект."""
from collections import defaultdict
from datetime import datetime, timezone
from pathlib import Path
import json
import re
from hashlib import sha256

from backend.phrases import PhrasesV1
from .cache import Entry, Setlist, Snapshot, Song

CHORD = re.compile(r"[A-GH][#b♯♭]?(?:maj|min|dim|aug|sus|add|m|M)?\d*(?:sus\d+|add\d+)?")
INLINE = re.compile(r"\[([A-GH][#b♯♭]?(?:maj|min|dim|aug|sus|add|m|M)?\d*(?:/[A-GH][#b]?)?)\]")


def lyrics(raw):
    words, chords = [], []
    for line in raw.splitlines() if isinstance(raw, str) else raw:
        if isinstance(line, str):
            text, chord = line, ""
        else:
            text = line.get("lyrics") or line.get("lyric") or line.get("text") or ""
            chord = line.get("chords") or line.get("chord") or ""
        notes = [s for s in re.split(r"[\s,|/\\:()[\]]+", text) if s]
        if notes and all(CHORD.fullmatch(note) for note in notes):
            chord, text = text, ""
        if chord:
            chords.append(chord)
        if INLINE.search(text):
            chords.append(" ".join(INLINE.findall(text)))
            text = INLINE.sub("", text)
        if text or not chord:
            words.append(text.strip())
    return "\n".join(words).strip(), "\n".join(chords)


def stamp(value):
    if isinstance(value, datetime):
        return value.astimezone(timezone.utc).isoformat()
    return str(value or "")


HEADING = re.compile(
    r"(?<!\w)(куплет|строфа|запев|строка|припев|рефрен|хор|хорус|бридж|мостик|мост|переход|связка|"
    r"интро|вступление|открытие|вставка|аутро|окончание|финал|концовка|завершение|соло|инструментал|"
    r"проигрыш|инстр|предприпев|прехорус|подготовка|тег|кода|повтор|эхо|интерлюдия|пауза|промежуток|"
    r"verse|chorus|bridge|intro|outro|solo|pre-chorus|interlude)(?!\w)|^\d+\s*вариант", re.I)


def blocks(raw):
    result = []
    title, rows = "", []
    for line in raw.splitlines() if isinstance(raw, str) else raw:
        text = line if isinstance(line, str) else line.get("lyrics") or line.get("lyric") or line.get("text") or ""
        if HEADING.search(text):
            if rows:
                result.append((title, lyrics(rows)[0]))
            title, rows = text.strip(), []
        elif rows or text.strip() or not isinstance(line, str) and line.get("chords"):
            rows.append(line)
    if rows:
        result.append((title, lyrics(rows)[0]))
    return result


def resolve_block(source, block):
    index = block.get("blockIndex")
    normalize = lambda title: " ".join(re.findall(r"\w+", title.casefold()))
    wanted = normalize(block.get("blockType") or "")
    if not wanted:
        return None
    matches = [(i, text) for i, (title, text) in enumerate(source) if normalize(title) == wanted]
    return next((text for i, text in matches if i == index), matches[0][1] if len(matches) == 1 else None)


def matched_phrases(source, title, text):
    # Заголовок и слова сверяются сразу. Повторяющийся одинаковый припев даёт ту же привязку.
    if not source or not source.phrasesV1 or source.stale_phrases:
        return []
    from itertools import groupby
    normalize = lambda value: " ".join(re.findall(r"\w+", value.casefold()))
    matches = {}
    for section, phrases in groupby(source.phrasesV1.phrases, key=lambda p: p.sectionId):
        rows = list(phrases)
        if normalize(rows[0].section) != normalize(title):
            continue
        words = " ".join(p.texts[p.original] for p in rows)
        if " ".join(words.split()) == " ".join(text.split()):
            matches[tuple(p.id for p in rows)] = rows
        for phrase in rows:
            if " ".join(phrase.texts[phrase.original].split()) == " ".join(text.split()):
                matches[(phrase.id,)] = [phrase]
    if len(matches) != 1:
        return []
    def key(value):
        return sha256(json.dumps([source.id,value]).encode()).hexdigest()
    return [p.model_copy(update=dict(id=key(p.id), sectionId=key(p.sectionId)))
            for p in next(iter(matches.values()))]


def with_attachments(song, attached, sections, variants, by_id=None):
    if not song:
        return None
    parts = [song.text]
    phrases = list(song.phrasesV1.phrases) if song.phrasesV1 and not song.stale_phrases else []
    for block in attached:
        text = resolve_block(sections.get(block.get("sourceSongUuid"), []), block)
        if not text:
            return None
        parts.extend([block["blockType"], text])
        if phrases:
            source = (by_id or {}).get(block.get("sourceSongUuid"))
            linked = matched_phrases(source, block["blockType"], text)
            phrases = phrases + linked if linked else []
    text = "\n\n".join(parts)
    # Тексты, названия и аккорды могут измениться без смены аранжировки.
    keys = [[b.get("sourceSongUuid"), b.get("id") or [b.get("blockIndex"), b.get("blockType")]] for b in attached]
    identifier = "mix-" + sha256(json.dumps([song.id, keys]).encode()).hexdigest()
    merged = None
    if phrases and len(phrases) <= 300:
        content = json.dumps([p.model_dump() for p in phrases], sort_keys=True)
        merged = PhrasesV1(phrases=phrases, sourceHash=sha256(text.encode()).hexdigest(),
                           revision=int(sha256(content.encode()).hexdigest()[:12],16))
    variants[identifier] = song.model_copy(update=dict(id=identifier, text=text, variant=True,
                                                      phrasesV1=merged, stale_phrases=False))
    return identifier


def parse_song(identifier, data):
    raw = data.get("lyrics") or data.get("lyricsString") or ""
    text, chords = lyrics(raw)
    song = Song(id=identifier, title=data.get("name") or data.get("title") or "Без названия",
                phrasesV1=data.get("phrasesV1"), text=text, chords=chords, key=data.get("defaultKey") or "")
    return dict(song=song.model_dump(), sections=blocks(raw))


def read_events(db, branch, where):
    events = defaultdict(list)
    for table, branch_key, list_key, date_key in (
        ("events", "branch_id", "setlist_id", "date"),
        ("events_v2", "branchId", "setlistId", "startsAt"),
    ):
        query = db.collection(table).where(filter=where(branch_key, "==", branch))
        for doc in query.select([list_key, "title", date_key]).stream(timeout=30):
            data = doc.to_dict()
            label = " · ".join(filter(None, [data.get("title"), stamp(data.get(date_key))[:10]]))
            if data.get(list_key) and label and label not in events[data[list_key]]:
                events[data[list_key]].append(label)

    return events


def read_documents(db, branch, where, index):
    from .changes import load

    parents, events = load(db, branch, where, index, parse_song, read_events)
    return assemble(parents, events, index, branch)


def assemble(parents, events, index, branch):
    songs = [Song.model_validate(row["song"]) for row in index["songs"].values()]
    sections = {key: row["sections"] for key, row in index["songs"].items()}
    by_id = {s.id: s for s in songs}
    lists, variants = [], {}
    for identifier, data in parents:
        items = []
        for row in index["lists"][identifier]["items"]:
            attached = row["blocks"]
            attachments = [f"{block.get('sourceSongName') or 'Другая песня'} · {block.get('blockType') or 'Вставка'}"
                           for block in attached]
            song_id = row["song"]
            mix = with_attachments(by_id.get(song_id), attached, sections, variants, by_id) if attached else None
            references = []
            for block in attached:
                origin = by_id.get(block.get("sourceSongUuid"))
                references.append(dict(block, version=origin.version if origin else None))
            items.append(Entry(position_id=row["position_id"], original_song=song_id, blocks=references,
                               song=mix or song_id, order=row["order"], unresolved=bool(attachments and not mix),
                               key=row["key"], attachments=attachments))
        lists.append(Setlist(id=identifier, title=data.get("name") or "Без названия", type="shared",
                            branch=branch, updated=stamp(data.get("updatedAt") or data.get("createdAt")),
                            archived=bool(data.get("isArchived")), events=events[identifier], items=items))
    return Snapshot(songs=songs + list(variants.values()), lists=lists)


def fetch(profile: Path, branch: str, project: str, file: Path | None, index=None):
    if file:
        return Snapshot.model_validate_json(file.read_bytes())
    access = json.loads(profile.read_text(encoding="utf-8-sig"))
    if access.get("project_id") != project:
        raise ValueError("Неверный проект профиля")
    if access.get("type") == "agape_server":
        from .server import download, read_catalog

        return read_catalog(download(access), branch)
    from google.cloud.firestore import Client
    from google.cloud.firestore_v1.base_query import FieldFilter
    from google.oauth2.service_account import Credentials

    creds = Credentials.from_service_account_info(access, scopes=["https://www.googleapis.com/auth/datastore"])
    client = Client(project=project, credentials=creds)
    try:
        return read_documents(client, branch, FieldFilter, index if index is not None else {})
    finally:
        client.close()
