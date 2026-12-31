"""Состав сет-листа на момент создания самостоятельного местного плана."""
import json

from backend.transitions import InvalidCommand
from .cache import Setlist, cached_song


def snapshot_for(library, operation):
    scope = operation.scope
    row = library.db.execute(
        "SELECT payload FROM agape_cache WHERE scope=? AND kind='list' AND external_id=?",
        (scope, operation.setlist_id),
    ).fetchone()
    if scope != library.agape_scope or not row:
        raise InvalidCommand("Сет-лист недоступен. Обновите каталог.")
    source = Setlist.model_validate_json(row[0])
    if (any(item.unresolved for item in source.items)
            or [item.song for item in source.items] != [entry.external for entry in operation.entries]):
        raise InvalidCommand("Состав сет-листа изменился. Проверьте порядок песен.")
    items = []
    for item in source.items:
        song = cached_song(library.db, scope, item.song)
        if not song:
            raise InvalidCommand("В сет-листе есть недоступная песня.")
        items.append({"song": song.id, "title": song.title, "key": item.key, "position_id": item.position_id})
    if operation.expected_positions and operation.expected_positions != [i.position_id for i in source.items]:
        raise InvalidCommand("Изменились позиции сет-листа. Проверьте повторы.")
    return {"scope": scope, "id": source.id, "items": items}


def bind_source(library, target, operation, inserted):
    snapshot = snapshot_for(library, operation)
    for item, local in zip(snapshot["items"], inserted, strict=True):
        item["local"] = local
    library.db.execute("INSERT OR REPLACE INTO plan_sources(plan_id, snapshot) VALUES (?, ?)",
                       (target, json.dumps(snapshot, ensure_ascii=False)))


def get_source(library, plan):
    row = library.db.execute("SELECT snapshot FROM plan_sources WHERE plan_id=?", (plan,)).fetchone()
    return json.loads(row[0]) if row else None


def apply_update(library, state, operation, materialize):
    from backend.service_plan import copy_plan

    plan = state.library.plan_id
    previous = get_source(library, plan)
    if (not previous or previous["scope"] != operation.scope or previous["id"] != operation.setlist_id
            or operation.mode != "append" or operation.new_plan or operation.destination or operation.replace
            or operation.before or not operation.expected_positions or not all(operation.expected_positions)):
        raise InvalidCommand("Нельзя сопоставить позиции. Создайте отдельный план.")
    current = snapshot_for(library, operation)
    if not all(i.get("local") and i.get("position_id") for i in previous["items"]):
        raise InvalidCommand("В старом плане нет ID исходных позиций.")
    original = {(i["position_id"], i["song"]): i["local"] for i in previous["items"]}
    known = set(original.values())
    before = [row["id"] for row in library.items(plan)]
    backup = library.create_plan(next(p.title for p in state.library.plans if p.id == plan)[:78] + " · до обновления")
    copy_plan(library, plan, backup)
    incoming = []
    for row, entry in zip(current["items"], operation.entries, strict=True):
        local = original.get((row["position_id"], row["song"]))
        if local not in before:
            local = library.append(plan, materialize(library, entry, operation.scope))
        incoming.append(local)
    # Сохраняем местные вставки в их слотах. Удалённые позиции остаются в резервном плане.
    pending = iter(incoming)
    ordered = [next(pending, None) if key in known else key for key in before]
    ordered = [key for key in ordered if key] + list(pending)
    db = library.db
    db.executemany("DELETE FROM service_items WHERE id=? AND plan_id=?",
                   [(key, plan) for key in known.difference(incoming)])
    db.executemany("UPDATE service_items SET position=? WHERE id=?", enumerate(ordered))
    bind_source(library, plan, operation, incoming)
    library.open_plan(state, plan)
