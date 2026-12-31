"""Проверка перехода 12/13 → 14. Исходная база всегда открывается только для чтения."""
import argparse
from collections import Counter, defaultdict
from contextlib import closing
from hashlib import sha256
import json
from pathlib import Path
import sqlite3

from .agape import lyrics
from .bindings import migrate_bindings
from .families import SCHEMA


def audit(db):
    if db.execute("PRAGMA integrity_check").fetchone()[0] != "ok" or db.execute("PRAGMA foreign_key_check").fetchone():
        raise ValueError("Проверьте целостность базы и ссылки")
    return {table: sha256(repr(db.execute(f"SELECT * FROM {table} ORDER BY rowid").fetchall()).encode()).hexdigest()
            for table in ("presentations", "service_items", "service_plans", "song_links", "commands",
                          "presentation_trash", "media_assets", "state")}


def visible(slide):
    if slide.get("kind") != "song":
        return []
    layout = (slide.get("style") or {}).get("composition") or {}
    rows = [dict(layout.get("primary", {}), text=slide["text"]), *layout.get("additional", [])]
    return [words for box in sorted(rows, key=lambda b: b.get("y", 0))
            if not (box.get("field") or box.get("hidden") or box.get("opacity") == 0)
            and (words := lyrics(box.get("text", ""))[0])]


def inspect(db):
    counts = Counter()
    exact = Counter()
    pairs = []
    by_group = defaultdict(list)
    for pid, raw in db.execute("SELECT id,slides FROM active_presentations"):
        slides = json.loads(raw)
        if not any(s["kind"] == "song" for s in slides):
            continue
        counts["оформления"] += 1
        identity = [{k:v for k,v in s.items() if k not in {"id","song_id","reprise"}} for s in slides]
        exact[json.dumps(identity,sort_keys=True)] += 1
        for i, slide in enumerate(slides):
            if slide.get("languages"):
                codes = slide["languages"]["phrase"]["texts"]
                counts["двуязычные кадры" if len(codes) >= 2 else "неполные кадры"] += 1
                continue
            blocks = visible(slide)
            if not blocks:
                continue
            counts["кадры для сверки"] += 1
            where = {"presentation":pid, "slide":slide["id"], "number":i+1, "section":slide["section"]}
            if len(blocks) == 2:
                pairs.append((dict(where, kind="верх и низ"), *blocks))
            lines = [s for s in blocks[0].splitlines() if s.strip()]
            if len(blocks) == 1 and len(lines) >= 2:
                half = len(lines)//2
                pairs.append((dict(where, kind="две части рамки"), " ".join(lines[:half]), " ".join(lines[half:])))
                if len(lines) > 2:
                    pairs.append((dict(where, kind="через строку"), " ".join(lines[::2]), " ".join(lines[1::2])))
            by_group[pid].append((where, blocks[0]))
    counts["точные копии"] = sum(n-1 for n in exact.values())
    counts["связи"] = db.execute("SELECT count(*) FROM song_bindings").fetchone()[0]
    counts["утраченные ссылки"] = db.execute("""SELECT count(*) FROM song_links l LEFT JOIN presentations p
        ON p.id=l.presentation_id WHERE p.id IS NULL""").fetchone()[0]
    groups = defaultdict(list)
    for scope, leader, member in db.execute("SELECT scope,leader,member FROM song_family_members ORDER BY position"):
        if member.startswith("l:"):
            groups[scope,leader].append(member[2:])
    for group in groups.values():
        for other in group[1:]:
            for i, (where, text) in enumerate(by_group[group[0]]):
                for position, candidate in by_group[other][max(0,i-2):i+3]:
                    pairs.append((dict(where, kind="общая группа", candidate=position), text, candidate))
    return dict(counts), pairs


def score(pairs, folder):
    from semantic.encoder import E5Encoder

    model = E5Encoder(folder, 2)
    texts = list(dict.fromkeys(t for _, a, b in pairs for t in (a,b)))
    vectors = {}
    for i in range(0,len(texts),16):
        batch = texts[i:i+16]
        vectors.update(zip(batch, model.encode(batch), strict=True))
    return [dict(where, similarity=round(float(vectors[a] @ vectors[b]),5)) for where,a,b in pairs]


def rehearse(path, target=None, model=None):
    with closing(sqlite3.connect(path.resolve(strict=True).as_uri()+"?mode=ro", uri=True)) as source:
        version = source.execute("PRAGMA user_version").fetchone()[0]
        if version not in (12,13,14,15):
            raise ValueError("Требуется схема от 12 до 15")
        if target:
            target.touch(exist_ok=False)
        with closing(sqlite3.connect(target or ":memory:")) as db:
            source.backup(db)
            before = audit(db)
            db.execute("PRAGMA foreign_keys=ON")
            with db:
                db.execute("BEGIN IMMEDIATE")
                db.execute(SCHEMA)
                migrate_bindings(db)
                counts, pairs = inspect(db)
                migrate_bindings(db)
                if counts != inspect(db)[0] or before != audit(db):
                    raise ValueError("При повторном проходе изменились материалы, связи или порядок плана")
                db.execute(f"PRAGMA user_version={max(version, 14)}")
            return dict(schema=version, result=max(version, 14), counts=counts, candidates=score(pairs, model) if model else len(pairs))


if __name__ == "__main__":
    cli = argparse.ArgumentParser()
    cli.add_argument("database", type=Path)
    cli.add_argument("--copy-to", type=Path)
    cli.add_argument("--model", type=Path)
    args = cli.parse_args()
    print(json.dumps(rehearse(args.database, args.copy_to, args.model), ensure_ascii=False, indent=2))
