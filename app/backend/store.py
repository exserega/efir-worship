import logging
import sqlite3
from contextlib import ExitStack, closing, contextmanager
from pathlib import Path
from unicodedata import normalize
from uuid import uuid4

from backend.presentation_versions import SCHEMA as VERSION_SCHEMA
from backend.library_trash import SCHEMA as TRASH_SCHEMA
from backend.domain import Publish, Command, Output, ShowLayers, State, SURFACES, Translation, reference_key
from backend.database_backup import protect
from backend.database_lease import DatabaseLease
from backend.desk_settings import SCHEMA as DESK_SCHEMA
from backend.catalog.bindings import migrate_bindings
from backend.catalog.cache import SCHEMA as CATALOG_SCHEMA
from backend.catalog.families import SCHEMA as FAMILIES_SCHEMA
from backend.library_folders import FOLDER_SCHEMA
from backend.service_plan import migrate_plans
from backend.library_repository import Library, SCHEMA
from backend.media import MEDIA_SCHEMA, MediaLibrary
from backend.media_order import ORDER_SCHEMA
from backend.media_options import OPTIONS_SCHEMA
from backend.media_playback import advance, deadlines
from backend.media_actions import entries, sequence, slide_background
from backend.show_clock import time_ns
from backend.show_restore import ShowPoint, describe, next_point, restore_show
from backend.show_step import remember_place, step_publish
from backend.slide_playback import cancel_advance
from backend.media_playlists import PLAYLIST_SCHEMA
from backend.media_collections import COLLECTION_SCHEMA, MediaCollections
from backend.prop_control import sync_props
from backend.transitions import InvalidCommand, apply_command
from backend.verse_navigation import neighbors
from backend import manual_search, starter_content


SCHEMA_VERSION = 15
# Повтор команды узнаётся по журналу. Старым записям повторяться неоткуда.
COMMANDS_KEPT = 2000
SAME_SERVICE = 2 * 3600


class Conflict(Exception):
    pass


def set_foreign_journal_aside(path: Path):
    journal = path.with_name(path.name + "-wal")
    if not path.is_file() or not journal.is_file() or not journal.stat().st_size:
        return
    # Копии «Эфира» записаны без WAL (1, 1). Журнал остался от прежней базы.
    with path.open("rb") as file:
        mark = file.read(20)[18:20]
    if mark == b"\1\1":
        journal.rename(path.with_name(f"{journal.name}.{time_ns()}.old"))


def same_service(path: Path) -> bool:
    # После сбоя последние изменения могут быть только в журнале.
    journal = path.with_name(path.name + "-wal")
    last = path.stat().st_mtime_ns if path.exists() else 0
    if journal.is_file() and journal.stat().st_size:
        last = max(last, journal.stat().st_mtime_ns)
    return time_ns() - last <= SAME_SERVICE * 1_000_000_000


def reserve_space(db: sqlite3.Connection):
    # Два коммита оставляют свободные страницы и в базе, и в WAL.
    try:
        db.execute("DROP TABLE IF EXISTS efir_reserve")
        with db:
            db.execute("BEGIN")
            db.execute("CREATE TABLE efir_reserve (space BLOB)")
            db.execute("INSERT INTO efir_reserve VALUES (zeroblob(8 * 1024 * 1024))")
        db.execute("DROP TABLE efir_reserve")
    except sqlite3.OperationalError:
        logging.exception("Не удалось зарезервировать место для показа")


class Store:
    def __init__(self, path: Path, *, resume_epoch: str | None = None):
        path = path.resolve()
        self.path = path
        path.parent.mkdir(parents=True, exist_ok=True)
        with ExitStack() as resources:
            resources.enter_context(DatabaseLease(path))
            set_foreign_journal_aside(path)
            recent = same_service(path)
            protect(path, SCHEMA_VERSION)
            self.db = resources.enter_context(closing(sqlite3.connect(path)))
            self.initialize(path, resume_epoch, recent)
            reserve_space(self.db)
            self.resources = resources.pop_all()

    def initialize(self, path: Path, resume_epoch: str | None, recent: bool):
        self.db.row_factory = sqlite3.Row
        self.restore_point: ShowPoint | None = None
        version = self.db.execute("PRAGMA user_version").fetchone()[0]
        if version > SCHEMA_VERSION:
            raise RuntimeError("Эта база создана более новой версией «Эфира»")
        self.db.execute("PRAGMA foreign_keys=ON")
        self.db.executescript("""
            PRAGMA journal_mode=WAL;
            CREATE TABLE IF NOT EXISTS state (id INTEGER PRIMARY KEY CHECK (id = 1), document TEXT NOT NULL);
            CREATE TABLE IF NOT EXISTS commands (id TEXT PRIMARY KEY, payload TEXT NOT NULL);
            CREATE TABLE IF NOT EXISTS verses (
                translation TEXT NOT NULL, key TEXT NOT NULL, reference TEXT NOT NULL, text TEXT NOT NULL,
                PRIMARY KEY (translation, key)
            );
            CREATE INDEX IF NOT EXISTS verses_by_key ON verses(key, translation);
            CREATE VIRTUAL TABLE IF NOT EXISTS verse_search USING fts5(
                translation UNINDEXED, key UNINDEXED, reference, text, tokenize='unicode61'
            );
        """)
        self.db.executescript(SCHEMA)
        self.db.executescript(MEDIA_SCHEMA)
        self.media = MediaLibrary(self.db, path)
        self.library = Library(self.db, self.media.directory)
        self.media_collections = MediaCollections(self.db)
        row = self.db.execute("SELECT document FROM state WHERE id = 1").fetchone()
        if row:
            self.state = State.model_validate_json(row["document"])
            continue_live = self.state.epoch == resume_epoch
            self.state.epoch = uuid4().hex
            cancel_advance(self.state)
            self.state.slide_audio = None
            self.state.restore = ""
            if not continue_live:
                self.state.armed = False
                self.state.step_from = None
                self.state.scripture = None
                if self.state.program.media:
                    self.state.program.media.pending = []
                if not recent:
                    picture = self.state.program.media
                    logo = picture if picture and picture.asset.id == self.state.preferences.logo_asset_id else None
                    self.state.program = Output(media=logo, layers=self.state.program.layers.cleared())
                for stage in self.state.stages:
                    layers = stage.output.layers if recent else stage.output.layers.cleared()
                    stage.output = Output(enabled=False, layers=layers)
                for output in self.state.outputs.values():
                    output.frozen, output.held, output.held_next, output.held_base_id = False, None, None, None
                    output.held_presentation_id = output.held_item_id = None
                    output.base_presentation_id = output.base_item_id = None
                    output.base, output.overlay, output.base_id, output.base_next = None, None, None, None
                    output.media, output.held_media = None, None
                    output.layers, output.held_layers = ShowLayers(), ShowLayers()
        self.created = row is None
        if self.created:
            self.state = State(epoch=uuid4().hex, title=starter_content.name("service"), plan=starter_content.service(),
                               outputs={name: Output() for name in SURFACES})
        with self.db:
            if version < 3:
                for statement in COLLECTION_SCHEMA:
                    self.db.execute(statement)
            if version < 4:
                for statement in FOLDER_SCHEMA:
                    self.db.execute(statement)
            if version < 5:
                self.db.execute(PLAYLIST_SCHEMA)
            if version < 6:
                for statement in ORDER_SCHEMA:
                    self.db.execute(statement)
            if version < 7:
                for statement in OPTIONS_SCHEMA:
                    self.db.execute(statement)
            if version < 8:
                for statement in CATALOG_SCHEMA:
                    self.db.execute(statement)
            # Один и тот же импорт в разных базах может иметь одинаковые ID презентаций.
            if version < 9:
                self.state.library_id = uuid4().hex
            if not self.state.library_id:
                raise RuntimeError("В базе отсутствует идентификатор библиотеки")
            if version < 10:
                self.db.execute(VERSION_SCHEMA)
            if version < 11:
                for statement in TRASH_SCHEMA:
                    self.db.execute(statement)
            if version < 12:
                migrate_plans(self.db)
            if version < 13:
                self.db.execute(FAMILIES_SCHEMA)
            if version < 14:
                if not self.db.in_transaction:
                    self.db.execute("BEGIN")
                migrate_bindings(self.db)
            if version < 15:
                self.db.execute(DESK_SCHEMA)
            self.db.execute("DELETE FROM commands WHERE rowid <= (SELECT max(rowid) FROM commands) - ?", (COMMANDS_KEPT,))
            self.library.migrate(self.state, version)
            self.save(self.state)
            if version != SCHEMA_VERSION:
                self.db.execute(f"PRAGMA user_version = {SCHEMA_VERSION}")

    def close(self):
        self.resources.close()

    def save(self, state: State):
        self.db.execute("INSERT OR REPLACE INTO state VALUES (1, ?)", (state.model_dump_json(),))

    def advance_timed_layers(self, now_ms: int) -> bool:
        current = self.state
        if current.advance_ms is not None and now_ms >= current.advance_ms:
            following = current.program.base_next
            if following and not current.program.overlay and current.program.base_id:
                try:
                    self.apply(Publish(action="publish", targets="program", slide_id=following.id,
                                       id=uuid4(), revision=current.revision, epoch=current.epoch,
                                       owner=current.advance_owner, autoplay=current.autoplay), automatic=True)
                    return True
                except InvalidCommand as exc:
                    warning = f"Автопереход остановлен. {exc}"
                except sqlite3.Error:
                    # База временно занята. Вызывающий код повторит переход.
                    raise
                except Exception:
                    logging.exception("Автопереход не выполнен")
                    warning = "Автопереход остановлен из-за ошибки. Продолжите показ вручную."
            else:
                warning = ""
            updated = current.model_copy(deep=True)
            cancel_advance(updated)
            updated.slide_warning = warning
            updated.revision += 1
            with self.db:
                self.save(updated)
            self.state = updated
            return True
        cues = self.state.program.layers.props
        media_due = any(due <= now_ms for due in deadlines(self.state))
        if not media_due and not any(cue.ends_ms is not None and cue.ends_ms <= now_ms for cue in cues):
            return False
        updated = self.state.model_copy(deep=True)
        advance(updated, now_ms)
        layers = updated.program.layers
        if any(cue.ends_ms is not None and cue.ends_ms <= now_ms for cue in layers.props):
            layers.props = [cue for cue in layers.props if cue.ends_ms is None or cue.ends_ms > now_ms]
            sync_props(updated)
        updated.revision += 1
        with self.db:
            self.save(updated)
        self.state = updated
        return True

    def check_prop_media_by_id(self, identifier):
        self.check_blocks(next((p for p in self.state.props if p.id == identifier), None))

    def check_prop_media(self, operation):
        if operation.kind == "save":
            item = operation.prop
        elif operation.kind == "show":
            return self.check_prop_media_by_id(operation.id)
        else:
            return
        self.check_blocks(item)

    def check_blocks(self, item):
        for block in item.blocks if item else []:
            if block.asset_id:
                located = self.media.resolve(block.asset_id)
                if not located or located[0].kind != block.source:
                    raise InvalidCommand("Файл оверлея отсутствует или имеет другой тип")

    @contextmanager
    def command_transaction(self):
        # При отказе вставки всего сет-листа версия кэша слайдов тоже должна откатиться.
        version = self.library.content_version
        try:
            with self.db:
                yield
        except Exception:
            self.library.content_version = version
            raise

    def apply(self, command: Command, *, automatic=False) -> tuple[State, bool]:
        identity = str(command.id)
        payload = command.model_dump_json()
        previous = self.db.execute("SELECT payload FROM commands WHERE id = ?", (identity,)).fetchone()
        if previous:
            if previous["payload"] != payload:
                raise Conflict("Этот идентификатор уже использован для другой команды")
            return self.state, False
        if (command.epoch, command.revision) != (self.state.epoch, self.state.revision):
            raise Conflict("Состояние обновилось. Проверьте эфир и повторите действие.")
        library = self.state.library
        if command.action == "save_deck":
            if not library or command.presentation_id != library.presentation_id or command.before != self.state.plan:
                raise Conflict("Материал изменился в другом окне. Сверьте презентацию перед сохранением.")
        updated = self.state.model_copy(deep=True)
        updated.revision += 1
        now_ms = time_ns() // 1_000_000
        with self.command_transaction():
            if command.action == "step":
                command = step_publish(self.library, updated, command)
            if command.action == "restore_show":
                restore_show(self.library, updated, self.restore_point, now_ms)
            elif command.action == "library":
                self.library.apply(updated, command.operation)
                if (updated.library.presentation_id != library.presentation_id or
                        updated.library.item_id != library.item_id or updated.plan != self.state.plan):
                    cancel_advance(updated)
            else:
                if command.action == "prop_edit":
                    self.check_prop_media(command.operation)
                logo_id = self.state.preferences.logo_asset_id
                if (command.action == "save_preferences" and command.preferences.logo_asset_id
                        and command.preferences.logo_asset_id != logo_id):
                    located = self.media.resolve(command.preferences.logo_asset_id)
                    if located is None or located[0].kind != "image":
                        raise InvalidCommand("Для логотипа выберите изображение из медиатеки")
                asset = None
                missing: list[str] = []
                missing_logo = False
                if command.action == "clear_to_logo" and logo_id:
                    located = self.media.resolve(logo_id)
                    if located is None or logo_id not in entries(self, "image"):
                        # Файл логотипа удалили или архивировали. Экраны всё равно очищаются
                        # до чёрного, как без логотипа, а причину оператор видит в предупреждении.
                        missing_logo = True
                    else:
                        asset = located[0]
                elif command.action in {"background", "show_prop"} and command.asset_id is not None:
                    located = self.media.resolve(command.asset_id.hex)
                    if located is None:
                        raise InvalidCommand("Медиафайл отсутствует в библиотеке")
                    asset = located[0]
                pending = sequence(self, command, asset) if asset and command.action == "background" else []
                if command.action == "publish" and command.item_id:
                    self.library.prepare_item(updated, command.item_id)
                if command.action == "publish" and command.targets == "program":
                    slide = next((s for s in updated.plan if s.id == command.slide_id), None)
                    cue = slide.actions if slide and not slide.disabled else None
                    # Пропавший фон или оверлей не должен удерживать текст песни.
                    if cue and cue.media:
                        try:
                            asset, pending = slide_background(self, cue.media)
                        except InvalidCommand:
                            missing.append("фон")
                    if cue and cue.prop:
                        try:
                            self.check_prop_media_by_id(cue.prop)
                        except InvalidCommand:
                            missing.append("оверлей")
                apply_command(updated, command, now_ms=now_ms, media=asset, pending=pending, missing=missing)
                if command.action == "clear_to_logo":
                    updated.slide_warning = ("Логотип не найден в медиатеке — экраны очищены. "
                                              "Выберите логотип в настройках.") if missing_logo else ""
                if command.action in {"save_deck", "rename", "add", "edit", "remove", "move", "place_slide", "duplicate"}:
                    self.library.persist_presentation(updated)
                if (command.action == "publish" and updated.library and not updated.autoplay and
                        command.slide_id == next((s.id for s in reversed(updated.plan) if not s.disabled), None)):
                    upcoming = self.library.next_in_plan(updated.library)
                    if command.targets == "program":
                        updated.program.base_next = upcoming
                        for stage in updated.stages:
                            if updated.armed and stage.output.enabled:
                                stage.output.base_next = upcoming
                        targets = [key for key, output in updated.outputs.items() if updated.armed and output.enabled]
                    else:
                        targets = command.targets
                    for target in targets:
                        updated.outputs[target].base_next = upcoming
            remember_place(self.state, updated, command.action)
            # Автопереход продолжает выбор оператора, поэтому точку возврата не сдвигает.
            point = self.restore_point if automatic else next_point(
                self.restore_point, self.state, updated, command.action, now_ms)
            updated.restore = describe(point.state.program) if point else ""
            self.save(updated)
            self.db.execute("INSERT INTO commands VALUES (?, ?)", (identity, payload))
        self.state, self.restore_point = updated, point
        return updated, True

    def import_translation(self, collection: Translation) -> int:
        entries = [
            (collection.translation, reference_key(verse.reference), verse.reference, normalize("NFC", verse.text))
            for verse in collection.verses
        ]
        if len({entry[1] for entry in entries}) != len(entries):
            raise InvalidCommand("В переводе есть повторяющиеся ссылки")
        with self.db:
            for table in ("verses", "verse_search"):
                self.db.execute(f"DELETE FROM {table} WHERE translation = ?", (collection.translation,))
                self.db.executemany(f"INSERT INTO {table}(translation, key, reference, text) VALUES (?, ?, ?, ?)", entries)
        return len(entries)

    def verse_neighbors(self, reference: str) -> list[dict]:
        return neighbors(self.db, reference, self.translations())

    def translations(self) -> list[str]:
        return [row[0] for row in self.db.execute("SELECT DISTINCT translation FROM verses ORDER BY translation")]

    def spoken_translations(self, language: str) -> list[str]:
        """Переводы, где книги подписаны буквами языка речи. В остальных названный стих не найти."""
        return [row[0] for row in self.db.execute(
            "SELECT translation FROM verses GROUP BY translation HAVING (max(key) < 'а') = ? ORDER BY translation",
            (language == "en",))]

    def exact_verses(self, reference: str, translation: str | None = None) -> list[dict]:
        return manual_search.exact_verses(self.db, reference, translation)

    def quote_pool(self, words: list[str], translation: str | None, groups: list[list[str]]) -> list[dict]:
        # Обычные слова поодиночке дают широкую выдачу. Ищем пары соседних слов.
        pairs = dict.fromkeys(f'"{left} {right}"' for left, right in zip(words, words[1:]))
        expression = "text : (" + " OR ".join(pairs) + ")"

        def lookup(query):
            return self.db.execute(
                "SELECT translation, reference, text FROM verse_search WHERE verse_search MATCH ? "
                "AND (? IS NULL OR translation = ?) ORDER BY rank LIMIT 30",
                (query, translation, translation),
            )

        candidates = {(row["reference"], row["translation"]): dict(row) for row in lookup(expression)}
        if groups:
            # Раздельные лимиты сохраняют кандидатов из точных пар даже при частых основах.
            terms = ["(" + " OR ".join(f'"{key}"*' if len(key) >= 4 else f'"{key}"' for key in group)
                     + ")" for group in groups]
            for row in lookup("text : (" + " AND ".join(terms) + ")"):
                candidates[(row["reference"], row["translation"])] = dict(row)
        return list(candidates.values())

    def search(self, query: str, translation: str | None = None) -> list[dict]:
        return manual_search.search(self.db, query, translation)
