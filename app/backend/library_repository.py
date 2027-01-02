from pathlib import Path
from sqlite3 import Connection
from uuid import uuid4

from pydantic import TypeAdapter

from backend import starter_content
from backend.bible_shelf import book_names, canonical_book, passage_slides
from backend.domain import Slide, State
from backend.catalog.commands import add_catalog, fork_song
from backend.library_folders import PresentationFolders
from backend.library_actions import manage
from backend.format_presentations import format_presentations
from backend.song_care import clean_songs
from backend.catalog.plan_sources import get_source
from backend.service_plan import change_plan, folder_summaries, move_plan, plan_summaries, visible_items
from backend.presentation_versions import append as append_version, revise
from backend.library_models import CreatePassage, LibraryOperation, LibraryView
from backend.transitions import InvalidCommand


SLIDES = TypeAdapter(list[Slide])
SCHEMA = """
    CREATE TABLE IF NOT EXISTS presentations (
        id TEXT PRIMARY KEY, title TEXT NOT NULL, slides TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS service_plans (
        id TEXT PRIMARY KEY, title TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS archived_plans (plan_id TEXT PRIMARY KEY REFERENCES service_plans(id));
    CREATE TABLE IF NOT EXISTS folder_order (folder_id TEXT PRIMARY KEY, position INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS service_items (
        id TEXT PRIMARY KEY,
        plan_id TEXT NOT NULL REFERENCES service_plans(id),
        presentation_id TEXT NOT NULL REFERENCES presentations(id),
        position INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS service_items_order
        ON service_items(plan_id, position);
"""


class Library:
    def __init__(self, db: Connection, media_directory: Path):
        self.db = db
        self.media_directory = media_directory
        self.folders = PresentationFolders(db)
        self.content_version = 0
        self.agape_scope = ""

    def migrate(self, state: State, version: int):
        if version >= 1:
            if state.library is None:
                raise RuntimeError("В базе отсутствует сохранённый выбор библиотеки")
            selection = state.library
            self.content_version = selection.catalog_version
            self.activate(state, selection.plan_id, selection.presentation_id, selection.item_id)
            return

        for output in state.outputs.values():
            if output.base_id:
                index = next((i for i, slide in enumerate(state.plan) if slide.id == output.base_id), -1)
                output.base_next = state.plan[index + 1] if 0 <= index < len(state.plan) - 1 else None

        presentation = self.create_presentation(state.title, state.plan)
        plan = self.create_plan(starter_content.name("plan"))
        item = self.append(plan, presentation)
        self.activate(state, plan, presentation, item)

    def create_presentation(self, title: str, slides: list[Slide]) -> str:
        identifier = uuid4().hex
        self.content_version += 1
        data = SLIDES.dump_json(slides).decode()
        self.db.execute("INSERT INTO presentations VALUES (?, ?, ?)", (identifier, title, data))
        if slides:
            append_version(self.db, identifier, 1, title, data, "Создание")
        return identifier

    def create_plan(self, title: str) -> str:
        identifier = uuid4().hex
        self.db.execute("INSERT INTO service_plans VALUES (?, ?)", (identifier, title))
        return identifier

    def presentation(self, identifier: str):
        row = self.db.execute("SELECT title, slides FROM active_presentations WHERE id = ?", (identifier,)).fetchone()
        if row is None:
            raise InvalidCommand("Презентация отсутствует в библиотеке")
        return row

    def items(self, plan: str):
        return self.db.execute(
            "SELECT id, presentation_id, position FROM service_items WHERE plan_id = ? ORDER BY position, rowid",
            (plan,),
        ).fetchall()

    def require_plan(self, identifier: str):
        row = self.db.execute("SELECT id FROM service_plans WHERE id = ?", (identifier,)).fetchone()
        if row is None:
            raise InvalidCommand("План отсутствует")

    def append(self, plan: str, presentation: str) -> str:
        self.require_plan(plan)
        self.presentation(presentation)
        identifier = uuid4().hex
        self.db.execute(
            "INSERT INTO service_items (id, plan_id, presentation_id, position) "
            "SELECT ?, ?, ?, COALESCE(MAX(position), -1) + 1 FROM service_items WHERE plan_id = ?",
            (identifier, plan, presentation, plan),
        )
        return identifier

    def view(self, plan: str, presentation: str | None, item: str | None) -> LibraryView:
        return LibraryView.model_validate({
            "plan_id": plan, "presentation_id": presentation, "item_id": item, "catalog_version": self.content_version,
            "source": get_source(self, plan),
            "plans": plan_summaries(self.db),
            "plan_folders": folder_summaries(self.db),
            "presentations": [dict(row) for row in self.db.execute("""
                SELECT p.id, p.title, json_array_length(p.slides) AS count, l.folder_id,
                    json_extract(p.slides, '$[0].kind') IS 'song' AS song,
                    json_array_length(p.slides) > 0 AND NOT EXISTS (
                        SELECT 1 FROM json_each(p.slides) WHERE json_extract(value, '$.style.composition') IS NULL
                            AND (json_extract(value, '$.song_id') IS NULL OR json_extract(value, '$.style') IS NOT NULL)
                    ) AS resizable,
                    json_extract(p.slides, '$[0].style.composition.width') AS canvas_width,
                    json_extract(p.slides, '$[0].style.composition.height') AS canvas_height,
                    COALESCE(usage.total,0) AS uses
                FROM active_presentations p LEFT JOIN presentation_locations l ON l.presentation_id = p.id
                LEFT JOIN (SELECT presentation_id, COUNT(*) AS total FROM service_items GROUP BY presentation_id) usage
                    ON usage.presentation_id = p.id ORDER BY p.position
            """)],
            "folders": self.folders.summaries(),
            "items": list(visible_items(self.db, plan, self.media_directory)),
        })

    def activate(self, state: State, plan: str, presentation: str | None, item: str | None):
        self.require_plan(plan)
        if item and not any(row["id"] == item and row["presentation_id"] == presentation for row in self.items(plan)):
            raise InvalidCommand("Материал отсутствует в текущем плане")
        if presentation:
            record = self.presentation(presentation)
            state.title = record["title"]
            state.plan = SLIDES.validate_json(record["slides"])
        else:
            state.title = starter_content.name("empty")
            state.plan = []
        state.library = self.view(plan, presentation, item)

    def open_plan(self, state: State, plan: str):
        items = self.items(plan)
        first = items[0] if items else None
        self.activate(state, plan, first["presentation_id"] if first else None, first["id"] if first else None)

    def prepare_item(self, state: State, item_id: str):
        active = state.library
        item = next((i for i in active.items if i.id == item_id), None) if active else None
        if not item or not item.presentation_id:
            raise InvalidCommand("В этом месте плана нет презентации")
        if active.item_id != item.id:
            self.activate(state, active.plan_id, item.presentation_id, item.id)

    def persist_presentation(self, state: State):
        active = state.library
        if not active or not active.presentation_id:
            raise InvalidCommand("Сначала откройте презентацию")
        self.content_version += 1
        revise(self.db, active.presentation_id, state.title, state.plan)
        from backend.language_control import forget_lost_languages
        forget_lost_languages(self.db, active.presentation_id, state.plan)
        state.library = self.view(active.plan_id, active.presentation_id, active.item_id)

    def next_in_plan(self, active: LibraryView) -> Slide | None:
        if not active.item_id:
            return None
        row = self.db.execute("""
            SELECT p.slides, lang.pair FROM service_items current
            JOIN service_items following
              ON following.plan_id = current.plan_id AND following.position > current.position
            JOIN presentations p ON p.id = following.presentation_id
            LEFT JOIN item_languages lang ON lang.item_id=following.id
            WHERE current.id = ? AND json_array_length(p.slides) > 0
            ORDER BY following.position
        """, (active.item_id,))
        from backend.language_control import render
        for record in row:
            for slide in SLIDES.validate_json(record[0]):
                if not slide.disabled:
                    if slide.languages:
                        return render(slide, (record[1] or slide.languages.pair).split("-")[0])
                    return slide
        return None

    def apply(self, state: State, operation: LibraryOperation):
        active = state.library
        assert active is not None
        if operation.kind == "format_text":
            format_presentations(self, state, operation)
        elif operation.kind == "clean_songs":
            clean_songs(self, state, operation)
        elif operation.kind == "bind_song":
            from backend.catalog.bindings import change_binding
            change_binding(self, state, operation)
        elif operation.kind == "item_languages":
            item = next((i for i in active.items if i.id == operation.item_id and i.presentation_id), None)
            if not item or len(set(operation.pair.split("-"))) != len(operation.pair.split("-")):
                raise InvalidCommand("Проверьте позицию и языки")
            self.db.execute("INSERT OR REPLACE INTO item_languages VALUES(?,?)", (item.id, operation.pair))
            state.library = self.view(active.plan_id, active.presentation_id, active.item_id)
        elif operation.kind == "catalog_add":
            add_catalog(self, state, operation)
        elif operation.kind == "fork_song":
            fork_song(self, state, operation)
        elif operation.kind == "create_plan":
            plan_id = self.create_plan(operation.title)
            if operation.folder_id:
                move_plan(self.db, plan_id, operation.folder_id)
            self.open_plan(state, plan_id)
        elif operation.kind in {"add_extra", "place_items", "edit_items", "create_plan_folder", "rename_plan_folder",
                               "delete_plan_folder", "move_plan", "move_plan_folder"}:
            change_plan(self, state, operation)
        elif operation.kind == "select_plan":
            if operation.plan_id != active.plan_id:
                self.open_plan(state, operation.plan_id)
        elif operation.kind == "rename_plan":
            self.require_plan(operation.plan_id)
            self.db.execute("UPDATE service_plans SET title = ? WHERE id = ?", (operation.title, operation.plan_id))
            state.library = self.view(active.plan_id, active.presentation_id, active.item_id)
        elif operation.kind == "create_passages":
            if operation.plan_id != active.plan_id:
                raise InvalidCommand("Сменился план. Проверьте место вставки.")
            names = book_names(self.db, operation.parallel) if operation.parallel else {}
            for passage in operation.passages:
                part = CreatePassage(**passage.model_dump(), kind="create_passage", merge=False,
                                     translation=operation.translation, parallel=operation.parallel, add_to_plan=True)
                slides = passage_slides(self.db, part, names.get(canonical_book(part.book)))
                self.append(active.plan_id, self.create_presentation(part.title, slides))
            state.library = self.view(active.plan_id, active.presentation_id, active.item_id)
        elif operation.kind == "create_passage":
            presentation = self.create_presentation(operation.title, passage_slides(self.db, operation))
            if operation.add_to_plan:
                self.append(active.plan_id, presentation)
            state.library = self.view(active.plan_id, active.presentation_id, active.item_id)
        elif operation.kind == "create_presentation":
            presentation = self.create_presentation(operation.title, [])
            if operation.folder_id:
                self.folders.move(presentation, operation.folder_id)
            item = self.append(active.plan_id, presentation) if operation.add_to_plan else None
            self.activate(state, active.plan_id, presentation, item)
        elif operation.kind == "open_presentation":
            if not operation.presentation_id and not operation.item_id:
                raise InvalidCommand("Выберите позицию плана")
            self.activate(state, active.plan_id, operation.presentation_id or None, operation.item_id)
        elif operation.kind == "insert_presentation":
            item = self.append(operation.plan_id, operation.presentation_id)
            self.activate(state, operation.plan_id, operation.presentation_id, item)
        elif operation.kind in {"move_plan_item", "remove_plan_item"}:
            self.update_item(state, operation)
        elif operation.kind in {"create_folder", "move_presentation"}:
            if operation.kind == "create_folder":
                self.folders.create(operation.title)
            else:
                self.presentation(operation.presentation_id)
                self.folders.move(operation.presentation_id, operation.folder_id)
            state.library = self.view(active.plan_id, active.presentation_id, active.item_id)
        else:
            manage(self, state, operation)

    def update_item(self, state: State, operation):
        active = state.library
        items = self.items(operation.plan_id)
        index = next((i for i, row in enumerate(items) if row["id"] == operation.item_id), -1)
        if index == -1:
            raise InvalidCommand("Материал отсутствует в плане")
        item = items[index]
        if operation.kind == "move_plan_item":
            target = index + operation.direction
            if 0 <= target < len(items):
                other = items[target]
                self.db.executemany("UPDATE service_items SET position = ? WHERE id = ?",
                                    [(other["position"], item["id"]), (item["position"], other["id"])])
        else:
            self.db.execute("DELETE FROM service_items WHERE id = ?", (item["id"],))
            if active.item_id == item["id"]:
                remaining = items[:index] + items[index + 1:]
                replacement = remaining[min(index, len(remaining) - 1)] if remaining else None
                self.activate(state, active.plan_id,
                              replacement["presentation_id"] if replacement else None,
                              replacement["id"] if replacement else None)
                return
        state.library = self.view(active.plan_id, active.presentation_id, active.item_id)
