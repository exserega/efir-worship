"""Версии Firestore и повторное использование неизменившихся песен."""
from concurrent.futures import ThreadPoolExecutor
from time import time

SONG_FIELDS = ["name", "title", "lyrics", "lyricsString", "defaultKey", "phrasesV1"]
LIST_FIELDS = ["name", "type", "branchId", "updatedAt", "createdAt", "isArchived", "songCountVersion", "songCount"]
BLOCK_FIELDS = ("id", "sourceSongUuid", "sourceSongName", "blockType", "blockIndex")


def revision(doc):
    # Серверное время записи есть и у старых документов без поля updatedAt.
    return doc.update_time.isoformat()


def songs(db, previous, parse):
    collection = db.collection("songs_v2")
    result = {}
    if previous:
        changed = []
        wanted = set()
        for meta in collection.select([]).stream(timeout=30):
            wanted.add(meta.id)
            old = previous.get(meta.id)
            if old and old["revision"] == revision(meta):
                result[meta.id] = old
            else:
                changed.append(meta.reference)
        if not changed:
            return result
        documents = db.get_all(changed, field_paths=SONG_FIELDS, timeout=30)
    else:
        documents = collection.select(SONG_FIELDS).stream(timeout=30)
    for doc in documents:
        if doc.exists:
            result[doc.id] = dict(revision=revision(doc), **parse(doc.id, doc.to_dict()))
    if previous and set(result) != wanted:
        raise ValueError("Неполный ответ Agape")
    return result


def children(parent):
    items = []
    fields = ["songUuid", "order", "key", "attachedBlocks"]
    for doc in parent.reference.collection("songs").select(fields).stream(timeout=20):
        data = doc.to_dict()
        blocks = [{key: block.get(key) for key in BLOCK_FIELDS} for block in data.get("attachedBlocks") or []]
        items.append(dict(position_id=doc.id, song=data.get("songUuid") or doc.id, order=data["order"],
                          key=data.get("key") or "", blocks=blocks))
    data = parent.to_dict()
    if data.get("songCountVersion") == 1 and data.get("songCount") != len(items):
        raise ValueError("Неполный состав сет-листа")
    return dict(revision=revision(parent), items=items)


def load(db, branch, where, index, parse, events):
    now = time()
    full = index.get("format") != 2 or not 0 <= now - index.get("checked", 0) < 86400
    query = db.collection("setlists").where(filter=where("branchId", "==", branch))
    shared = query.where(filter=where("type", "==", "shared"))
    with ThreadPoolExecutor(max_workers=8) as pool:
        library = pool.submit(songs, db, {} if full else index.get("songs"), parse)
        links = pool.submit(events, db, branch, where)
        lists, rows, pending = [], {}, {}
        for doc in shared.select(LIST_FIELDS).stream(timeout=30):
            data = doc.to_dict()
            if data.get("type") != "shared" or data.get("branchId") != branch:
                continue
            lists.append((doc.id, data))
            # Обновление дочернего документа не обязано менять время родителя.
            pending[doc.id] = pool.submit(children, doc)
        rows.update((key, task.result()) for key, task in pending.items())
        index.update(format=2, checked=now if full else index["checked"], songs=library.result(), lists=rows)
        return lists, links.result()
