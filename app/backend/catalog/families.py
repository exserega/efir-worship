"""Подтверждённые связи изданий. Источники, планы и кэш Agape остаются независимыми."""
from hashlib import sha256
import json

SCHEMA = """CREATE TABLE IF NOT EXISTS song_family_members (
    scope TEXT NOT NULL, leader TEXT NOT NULL, member TEXT NOT NULL,
    position INTEGER NOT NULL CHECK (position >= 0), label TEXT NOT NULL,
    fingerprint TEXT NOT NULL, PRIMARY KEY(scope,member), UNIQUE(scope,leader,position)
)"""


def fingerprint(title, raw):
    # Оформление и порядок в папках могут меняться без изменения текста.
    rows = [title]
    for s in json.loads(raw):
        if s["kind"] != "song":
            continue
        composition = (s.get("style") or {}).get("composition") or {}
        rows.append([s["text"], [b.get("text", "") for b in composition.get("additional", [])
                                if not b.get("field") and b.get("text", "").strip()]])
    return sha256(json.dumps(rows).encode()).hexdigest()


def sources(db, scope):
    from .cache import Song

    result = {"l:" + pid: fingerprint(title, raw) for pid, title, raw in db.execute("""
        SELECT p.id, p.title, p.slides FROM active_presentations p
        LEFT JOIN song_links s ON p.id=s.presentation_id WHERE s.presentation_id IS NULL""")}
    for identifier, raw in db.execute(
            "SELECT external_id,payload FROM agape_cache WHERE scope=? AND kind='song'", (scope,)):
        song = Song.model_validate_json(raw)
        if not song.variant:
            result["a:" + identifier] = song.version
    return result


def install(db, manifest):
    """Импорт только проверенного списка для данной библиотеки внутри транзакции вызывающего кода."""
    state = json.loads(db.execute("SELECT document FROM state WHERE id=1").fetchone()[0])
    scope = manifest["scope"]
    if manifest["version"] != 1 or manifest["library"] != state["library_id"] or not scope:
        raise ValueError("Чужая библиотека или версия списка")
    known = sources(db, scope)
    rows = []
    for group in manifest["groups"]:
        if len(group) < 2:
            raise ValueError("Неполная группа")
        for position, member in enumerate(group):
            key = member["key"]
            if key not in known or known[key] != member["fingerprint"]:
                raise ValueError("Состав или текст изменился. Повторите сверку.")
            rows.append((scope, group[0]["key"], key, position, member["label"], known[key]))
    if not rows or len(set(row[2] for row in rows)) != len(rows):
        raise ValueError("Пустой список или повтор участника")
    previous = db.execute("SELECT * FROM song_family_members WHERE scope=?", (scope,)).fetchall()
    if previous:
        if set(map(tuple, previous)) != set(rows):
            raise ValueError("Связи уже существуют. Проверьте их до замены.")
        return
    db.executemany("INSERT INTO song_family_members VALUES (?,?,?,?,?,?)", rows)


def read_groups(db, scope, local, remote):
    """Непроверенный текст снова виден отдельно. Смена основной версии распускает группу."""
    rows = db.execute("""SELECT leader,member,label,fingerprint FROM song_family_members
                         WHERE scope=? ORDER BY leader,position""", (scope,)).fetchall()
    if not rows:
        return []
    known = {"l:" + s["id"]: s.get("fingerprint") for s in local if not s["imported"]}
    known.update({"a:" + s["id"]: s["version"] for s in remote if not s["variant"]})
    groups = {}
    for leader, member, label, digest in rows:
        if known.get(member) != digest:
            continue
        if member == leader:
            groups[leader] = []
        if leader in groups:
            groups[leader].append(dict(key=member, label=label))
    return [group for group in groups.values() if len(group) > 1]
