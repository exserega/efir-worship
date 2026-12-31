from sqlite3 import Connection, IntegrityError
from uuid import uuid4

from pydantic import BaseModel

from backend.media import MediaError
from backend.media_order import ordered


COLLECTION_SCHEMA = (
    """CREATE TABLE IF NOT EXISTS media_collections (
        id TEXT PRIMARY KEY, name TEXT NOT NULL, name_key TEXT NOT NULL UNIQUE
    )""",
    """CREATE TABLE IF NOT EXISTS media_memberships (
        collection_id TEXT NOT NULL REFERENCES media_collections(id) ON DELETE CASCADE,
        asset_id TEXT NOT NULL REFERENCES media_assets(id) ON DELETE CASCADE,
        PRIMARY KEY (collection_id, asset_id)
    )""",
)


class MediaCollection(BaseModel):
    id: str
    name: str
    asset_ids: list[str]


class MediaCollections:
    def __init__(self, db: Connection):
        self.db = db

    def list_collections(self) -> list[MediaCollection]:
        rows = self.db.execute("""SELECT c.id, c.name, m.asset_id FROM media_collections c
            LEFT JOIN media_memberships m ON c.id = m.collection_id ORDER BY c.name_key, m.asset_id""")
        collections: dict[str, MediaCollection] = {}
        for row in rows:
            key = row['id']
            if key not in collections:
                collections[key] = MediaCollection(id=key, name=row['name'], asset_ids=[])
            if row['asset_id'] is not None:
                collections[key].asset_ids.append(row['asset_id'])
        for collection in collections.values():
            collection.asset_ids = ordered(self.db, "collection/" + collection.id, collection.asset_ids, str)
        return list(collections.values())

    def create(self, name: str) -> MediaCollection:
        name = ' '.join(name.split())
        if not name or not name.isprintable():
            raise MediaError('Введите название коллекции.')
        collection = MediaCollection(id=uuid4().hex, name=name, asset_ids=[])
        try:
            with self.db:
                self.db.execute('INSERT INTO media_collections VALUES (?, ?, ?)', (collection.id, name, name.casefold()))
        except IntegrityError as error:
            raise MediaError('Коллекция с таким названием уже есть.', 409) from error
        return collection

    def set_membership(self, collection_id: str, asset_id: str, included: bool) -> list[MediaCollection]:
        with self.db:
            if self.db.execute('SELECT 1 FROM media_collections WHERE id = ?', (collection_id,)).fetchone() is None:
                raise MediaError('Коллекция не найдена.', 404)
            asset = self.db.execute('SELECT kind FROM media_assets WHERE id = ?', (asset_id,)).fetchone()
            if asset is None:
                raise MediaError('Медиафайл не найден.', 404)
            if asset['kind'] == 'audio':
                raise MediaError('Коллекции предназначены для изображений и видео.')
            sql = 'INSERT OR IGNORE INTO media_memberships VALUES (?, ?)' if included else (
                'DELETE FROM media_memberships WHERE collection_id = ? AND asset_id = ?'
            )
            self.db.execute(sql, (collection_id, asset_id))
        return self.list_collections()
