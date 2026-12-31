import json

ORDER_SCHEMA = (
    "CREATE TABLE IF NOT EXISTS media_orders (view TEXT PRIMARY KEY, keys_json TEXT NOT NULL)",
    """CREATE TABLE IF NOT EXISTS media_playlist_additions (
        playlist TEXT NOT NULL, asset_id TEXT NOT NULL REFERENCES media_assets(id),
        PRIMARY KEY(playlist, asset_id))""",
)


def ordered(db, view, entries, key, *, new_first=False):
    saved = db.execute("SELECT keys_json FROM media_orders WHERE view=?", (view,)).fetchone()
    if not saved:
        return entries
    by_key = {key(entry): entry for entry in entries}
    known = [by_key.pop(k) for k in json.loads(saved[0]) if k in by_key]
    extra = list(by_key.values())
    return extra + known if new_first else known + extra


def place(db, view, keys, moving, anchor, after):
    if moving not in keys or anchor not in keys:
        raise ValueError("Состав списка изменился. Обновите медиатеку.")
    if moving != anchor:
        keys.remove(moving)
        keys.insert(keys.index(anchor) + int(after), moving)
        db.execute("INSERT OR REPLACE INTO media_orders VALUES (?,?)", (view, json.dumps(keys)))
