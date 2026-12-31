from sqlite3 import Connection, IntegrityError
from uuid import uuid4

from backend.transitions import InvalidCommand


FOLDER_SCHEMA = (
    """CREATE TABLE IF NOT EXISTS presentation_folders (
        id TEXT PRIMARY KEY, title TEXT NOT NULL, title_key TEXT NOT NULL UNIQUE
    )""",
    """CREATE TABLE IF NOT EXISTS presentation_locations (
        presentation_id TEXT PRIMARY KEY REFERENCES presentations(id) ON DELETE CASCADE,
        folder_id TEXT NOT NULL REFERENCES presentation_folders(id) ON DELETE CASCADE
    )""",
    'CREATE INDEX IF NOT EXISTS presentation_locations_folder ON presentation_locations(folder_id)',
)


class PresentationFolders:
    def __init__(self, db: Connection):
        self.db = db

    def summaries(self):
        return [dict(row) for row in self.db.execute("""
            SELECT f.id, f.title, COUNT(l.presentation_id) AS count
            FROM presentation_folders f LEFT JOIN presentation_locations l ON f.id = l.folder_id
                AND l.presentation_id NOT IN (SELECT presentation_id FROM presentation_trash)
            LEFT JOIN folder_order o ON o.folder_id = f.id
            GROUP BY f.id ORDER BY o.position IS NULL, o.position, f.title_key
        """)]

    def create(self, title: str, identifier: str | None = None):
        title = ' '.join(title.split())
        if not title.isprintable() or not title:
            raise InvalidCommand('Введите название папки')
        try:
            if identifier is None:
                self.db.execute('INSERT INTO presentation_folders VALUES (?, ?, ?)', (uuid4().hex, title, title.casefold()))
            elif not self.db.execute('UPDATE presentation_folders SET title=?, title_key=? WHERE id=?',
                                     (title, title.casefold(), identifier)).rowcount:
                raise InvalidCommand("Папка уже удалена")
        except IntegrityError as error:
            raise InvalidCommand('Папка с таким названием уже есть') from error

    def move(self, presentation: str, folder: str | None):
        if folder is None:
            self.db.execute('DELETE FROM presentation_locations WHERE presentation_id = ?', (presentation,))
            return
        if not self.db.execute('SELECT 1 FROM presentation_folders WHERE id = ?', (folder,)).fetchone():
            raise InvalidCommand('Папка отсутствует в библиотеке')
        self.db.execute('''INSERT INTO presentation_locations VALUES (?, ?)
            ON CONFLICT(presentation_id) DO UPDATE SET folder_id = excluded.folder_id''', (presentation, folder))
