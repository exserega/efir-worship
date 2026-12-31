"""Привязка к материалу не зависит от текущей версии названия и слов."""
from .cache import cached_song


def migrate_bindings(db):
    db.execute("""CREATE TABLE IF NOT EXISTS item_languages(
        item_id TEXT PRIMARY KEY REFERENCES service_items(id) ON DELETE CASCADE, pair TEXT NOT NULL)""")
    db.execute("""CREATE TABLE IF NOT EXISTS song_bindings(
        scope TEXT NOT NULL, external_id TEXT NOT NULL,
        presentation_id TEXT NOT NULL REFERENCES presentations(id) ON DELETE CASCADE,
        version TEXT NOT NULL, payload TEXT, origin TEXT NOT NULL,
        PRIMARY KEY(scope,external_id))""")
    # Последняя прямая связь важнее предположений по группе.
    for scope, key, version, pid in db.execute("""SELECT scope,external_id,version,presentation_id
            FROM song_links JOIN active_presentations ON id=presentation_id ORDER BY song_links.rowid DESC"""):
        source = cached_song(db, scope, key)
        payload = source.model_dump_json() if source and version == source.version else None
        db.execute("INSERT OR IGNORE INTO song_bindings VALUES(?,?,?,?,?,'direct')",
                   (scope, key, pid, version, payload))
    for scope, in db.execute("SELECT DISTINCT scope FROM song_family_members").fetchall():
        bind_families(db, scope)


def bind_families(db, scope):
    # Неоднозначные группы требуют выбора. Сходство слов само по себе не основание для связи.
    from .families import sources
    known = sources(db, scope)
    rows = db.execute("""SELECT a.member, l.member, a.fingerprint, l.fingerprint
        FROM song_family_members a JOIN song_family_members l
        ON a.scope=l.scope AND a.leader=l.leader
        WHERE a.scope=? AND a.member LIKE 'a:%' AND l.member LIKE 'l:%'
        GROUP BY a.member HAVING COUNT(*)=1""", (scope,))
    for remote, local, version, fingerprint in rows:
        if known.get(remote) != version or known.get(local) != fingerprint:
            continue
        source = cached_song(db, scope, remote[2:])
        db.execute("INSERT OR IGNORE INTO song_bindings VALUES(?,?,?,?,?,'family')",
                   (scope, source.id, local[2:], version, source.model_dump_json()))


def preferences(db, scope):
    return {key: (pid, version, payload) for key, pid, version, payload in db.execute("""
        SELECT external_id,presentation_id,version,payload FROM song_bindings
        JOIN active_presentations ON id=presentation_id WHERE scope=?""", (scope,))}


def preferred(db, scope, source):
    row = db.execute("""SELECT presentation_id FROM song_bindings JOIN active_presentations
        ON id=presentation_id WHERE scope=? AND external_id=?""", (scope, source.id)).fetchone()
    return row[0] if row else None


def remember(db, scope, source, pid):
    db.execute("INSERT OR REPLACE INTO song_bindings VALUES(?,?,?,?,?,'direct')",
               (scope, source.id, pid, source.version, source.model_dump_json()))


def change_binding(library, state, op):
    from backend.stage_control import InvalidCommand

    source = cached_song(library.db, op.scope, op.external)
    active = state.library
    if not source or source.variant or source.version != op.version or op.scope != library.agape_scope:
        raise InvalidCommand("Источник изменился. Повторите сверку.")
    linked = preferred(library.db, op.scope, source)
    if op.unlink:
        result = library.db.execute("""DELETE FROM song_bindings
            WHERE scope=? AND external_id=? AND presentation_id=? AND origin='manual'""",
            (op.scope, op.external, op.presentation_id))
        if not result.rowcount:
            raise InvalidCommand("Ручная связь уже изменилась.")
    else:
        if linked or active.presentation_id != op.presentation_id or not any(s.kind == "song" for s in state.plan):
            raise InvalidCommand("Проверьте выбранную песню и существующую связь.")
        library.db.execute("""INSERT OR REPLACE INTO song_bindings VALUES(?,?,?,?,?,'manual')""",
            (op.scope, source.id, op.presentation_id, source.version, source.model_dump_json()))
    library.content_version += 1
    state.library = library.view(active.plan_id, active.presentation_id, active.item_id)
