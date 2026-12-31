"""Порядок служения, его папки и позиции без слайдов."""

from sqlite3 import IntegrityError
from uuid import uuid4

from backend.library_models import InsertReference, PlanDetail
from backend.media import MediaLibrary
from backend.transitions import InvalidCommand


def migrate_plans(db):
    # В версии 11 все позиции обязаны были ссылаться на презентацию.
    # Сохраняем прежние четыре столбца и порядок для импортёров и повторов.
    if not db.in_transaction:
        db.execute("BEGIN")
    fields = db.execute("PRAGMA table_info(service_items)").fetchall()
    if any(row["name"] == "presentation_id" and row["notnull"] for row in fields):
        db.execute("CREATE TABLE mixed_items (id TEXT PRIMARY KEY, "
                   "plan_id TEXT NOT NULL REFERENCES service_plans(id), "
                   "presentation_id TEXT REFERENCES presentations(id), position INTEGER NOT NULL)")
        db.execute("INSERT INTO mixed_items SELECT id, plan_id, presentation_id, position "
                   "FROM service_items ORDER BY rowid")
        db.execute("DROP TABLE service_items")
        db.execute("ALTER TABLE mixed_items RENAME TO service_items")
        db.execute("CREATE INDEX service_items_order ON service_items(plan_id, position)")
    db.execute("""CREATE TABLE IF NOT EXISTS service_extras (
        item_id TEXT PRIMARY KEY REFERENCES service_items(id) ON DELETE CASCADE,
        detail TEXT NOT NULL, asset_id TEXT REFERENCES media_assets(id))""")
    db.execute("""CREATE TABLE IF NOT EXISTS plan_folders (
        id TEXT PRIMARY KEY, title TEXT NOT NULL, title_key TEXT NOT NULL UNIQUE,
        position INTEGER NOT NULL)""")
    db.execute("""CREATE TABLE IF NOT EXISTS plan_locations (
        plan_id TEXT PRIMARY KEY REFERENCES service_plans(id) ON DELETE CASCADE,
        folder_id TEXT REFERENCES plan_folders(id) ON DELETE SET NULL, position INTEGER NOT NULL)""")
    db.execute("""CREATE TABLE IF NOT EXISTS plan_sources (
        plan_id TEXT PRIMARY KEY REFERENCES service_plans(id) ON DELETE CASCADE, snapshot TEXT NOT NULL)""")


def plan_summaries(db):
    return [dict(row) for row in db.execute("""
        SELECT p.id, p.title, COUNT(i.id) AS count, a.plan_id IS NOT NULL AS archived, l.folder_id
        FROM service_plans p LEFT JOIN archived_plans a ON a.plan_id = p.id
        LEFT JOIN plan_locations l ON l.plan_id=p.id
        LEFT JOIN service_items i ON p.id = i.plan_id
        GROUP BY p.id ORDER BY l.position IS NULL, l.position, p.rowid
    """)]


def folder_summaries(db):
    return [dict(row) for row in db.execute("""
        SELECT f.id, f.title, COUNT(l.plan_id) AS count
        FROM plan_folders f LEFT JOIN plan_locations l ON f.id=l.folder_id
        GROUP BY f.id ORDER BY f.position, f.rowid
    """)]


def reordered(keys, moving, before):
    chosen = set(moving)
    rest = [key for key in keys if key not in chosen]
    if not chosen.issubset(keys) or len(chosen) != len(moving) or (before and before not in rest):
        raise InvalidCommand("Порядок изменился. Проверьте место вставки.")
    index = rest.index(before) if before else len(rest)
    return rest[:index] + list(moving) + rest[index:]


def move_plan(db, identifier, folder, before=None):
    if folder and not db.execute("SELECT 1 FROM plan_folders WHERE id=?", (folder,)).fetchone():
        raise InvalidCommand("Папка плейлистов отсутствует")
    plans = plan_summaries(db)
    if before and not any(p["id"] == before and p["folder_id"] == folder for p in plans):
        raise InvalidCommand("Выберите место в этой папке")
    order = reordered([p["id"] for p in plans], [identifier], before)
    db.executemany("""INSERT INTO plan_locations(plan_id, position) VALUES (?, ?)
                   ON CONFLICT(plan_id) DO UPDATE SET position=excluded.position""",
                   [(key, position) for position, key in enumerate(order)])
    db.execute("UPDATE plan_locations SET folder_id=? WHERE plan_id=?", (folder, identifier))


def change_folder(db, operation):
    if operation.kind == "move_plan":
        move_plan(db, operation.id, operation.folder_id, operation.before)
        return
    if operation.kind == "move_plan_folder":
        keys = [f["id"] for f in folder_summaries(db)]
        order = reordered(keys, [operation.id], operation.before)
        db.executemany("UPDATE plan_folders SET position=? WHERE id=?", enumerate(order))
        return
    if operation.kind == "delete_plan_folder":
        if not db.execute("DELETE FROM plan_folders WHERE id=?", (operation.id,)).rowcount:
            raise InvalidCommand("Папка уже удалена")
        return
    title = " ".join(operation.title.split())
    if not title or not title.isprintable():
        raise InvalidCommand("Введите название папки")
    try:
        if operation.kind == "create_plan_folder":
            db.execute("INSERT INTO plan_folders SELECT ?,?,?,COALESCE(MAX(position),-1)+1 FROM plan_folders",
                       (uuid4().hex, title, title.casefold()))
        elif not db.execute("UPDATE plan_folders SET title=?,title_key=? WHERE id=?",
                            (title, title.casefold(), operation.id)).rowcount:
            raise InvalidCommand("Папка уже удалена")
    except IntegrityError as error:
        raise InvalidCommand("Папка плейлистов с таким названием уже есть") from error


def visible_items(db, plan, media_directory):
    rows = db.execute("""
        SELECT lang.pair, i.id AS item, i.presentation_id, e.detail, a.*, o.settings, o.original AS source_id
        FROM service_items i LEFT JOIN item_languages lang ON lang.item_id=i.id LEFT JOIN service_extras e ON e.item_id=i.id
        LEFT JOIN media_assets a ON a.id=e.asset_id LEFT JOIN media_options o ON o.asset_id=a.id
        WHERE i.plan_id=? ORDER BY i.position, i.rowid
    """, (plan,))
    for row in rows:
        item = {"id": row["item"], "presentation_id": row["presentation_id"] or ""}
        if row["pair"]:
            item["song_pair"] = row["pair"]
        if row["detail"]:
            detail = PlanDetail.model_validate_json(row["detail"])
            source = row["source_id"] or row["id"]
            if source and (media_directory / source).is_file():
                poster = row["kind"] == "video" and (media_directory / (source + ".jpg")).is_file()
                detail.asset = MediaLibrary.asset(row, poster)
                if detail.asset.options and detail.asset.options.duration:
                    detail.duration = detail.asset.options.duration
            item["extra"] = detail
        yield item


def append_extra(db, plan, extra):
    if extra.kind in {"note", "section"}:
        if extra.asset_id or extra.duration is not None:
            raise InvalidCommand("У заметки или раздела не должно быть файла")
    else:
        asset = db.execute("SELECT kind FROM media_assets WHERE id=?", (extra.asset_id,)).fetchone()
        allowed = {"image", "video"} if extra.kind == "background" else {extra.kind}
        if not asset or asset["kind"] not in allowed:
            raise InvalidCommand("Файл не найден или его тип не совпадает")
    identifier = uuid4().hex
    db.execute("INSERT INTO service_items SELECT ?,?,NULL,COALESCE(MAX(position),-1)+1 "
               "FROM service_items WHERE plan_id=?", (identifier, plan, plan))
    db.execute("INSERT INTO service_extras VALUES (?,?,?)",
               (identifier, extra.model_dump_json(), extra.asset_id))
    return identifier


def copy_plan(library, source, target):
    db = library.db
    for row in library.items(source):
        item = uuid4().hex
        db.execute("INSERT INTO service_items VALUES (?,?,?,?)",
                   (item, target, row["presentation_id"], row["position"]))
        db.execute("INSERT INTO item_languages SELECT ?,pair FROM item_languages WHERE item_id=?", (item, row["id"]))
        if row["presentation_id"] is None:
            db.execute("INSERT INTO service_extras SELECT ?,detail,asset_id FROM service_extras WHERE item_id=?",
                       (item, row["id"]))
    location = db.execute("SELECT folder_id FROM plan_locations WHERE plan_id=?", (source,)).fetchone()
    if location and location[0]:
        move_plan(db, target, location[0])


def place_items(library, state, plan, identifiers, before=None, replace=None):
    active = state.library
    if active.plan_id != plan:
        raise InvalidCommand("Сменился план. Проверьте место вставки.")
    if replace and (before or len(identifiers) != 1):
        raise InvalidCommand("Выберите один материал для замены")
    items = {row["id"]: row["presentation_id"] for row in library.items(plan)}
    order = reordered(list(items), identifiers, replace or before)
    if replace:
        library.db.execute("DELETE FROM service_items WHERE id=?", (replace,))
        order.remove(replace)
    library.db.executemany("UPDATE service_items SET position=? WHERE id=?", enumerate(order))
    if replace and active.item_id == replace:
        library.activate(state, plan, items[identifiers[0]], identifiers[0])
    else:
        state.library = library.view(plan, active.presentation_id, active.item_id)


def edit_items(library, state, op):
    """Применить групповую правку в транзакции команды. Новые ID выдаёт только сервер."""
    active = state.library
    plan = op.plan_id
    if plan != active.plan_id:
        raise InvalidCommand("Сменился план")
    current = [item["id"] for item in library.items(plan)]
    if current != op.expected:
        raise InvalidCommand("Состав плана изменился. Проверьте выделение.")
    retained = [row for row in op.rows if isinstance(row, str)]
    keep = set(retained)
    if len(keep) != len(retained) or not keep.issubset(current):
        raise InvalidCommand("Позиция повторяется или отсутствует в плане")
    order = []
    for row in op.rows:
        if isinstance(row, str):
            order.append(row)
        elif isinstance(row, InsertReference):
            order.append(library.append(plan, row.presentation_id))
        else:
            order.append(append_extra(library.db, plan, row))
    library.db.executemany("DELETE FROM service_items WHERE id=?", [(key,) for key in current if key not in keep])
    library.db.executemany("UPDATE service_items SET position=? WHERE id=?", enumerate(order))
    if active.item_id and active.item_id not in keep:
        rows = library.items(plan)
        index = current.index(active.item_id)
        item = rows[min(index, len(rows)-1)] if rows else None
        library.activate(state, plan, item["presentation_id"] if item else None, item["id"] if item else None)
    else:
        state.library = library.view(plan, active.presentation_id, active.item_id)


def change_plan(library, state, op):
    active = state.library
    if op.kind == "edit_items":
        edit_items(library, state, op)
    elif op.kind == "place_items":
        place_items(library, state, op.plan_id, op.item_ids, op.before)
    elif op.kind == "add_extra":
        if op.plan_id != active.plan_id:
            raise InvalidCommand("Сменился план. Проверьте место вставки.")
        identifier = append_extra(library.db, op.plan_id, op.extra)
        place_items(library, state, op.plan_id, [identifier], op.before, op.replace)
    else:
        change_folder(library.db, op)
        state.library = library.view(active.plan_id, active.presentation_id, active.item_id)
