"""Сравнение трёх режимов на одинаковых фразах, без подключения к пульту."""

from contextlib import closing
import json
from math import ceil
from pathlib import Path
import sqlite3
from tempfile import TemporaryDirectory
from time import perf_counter

import psutil

from backend.store import Store
from backend.voice_suggestions import VoiceSuggestions
from tests.benchmark_quotes import sampled_fragments
from semantic.index import MODELS, arguments, cache_path, load_index, read_rows
from semantic.search import top
from semantic.weights import prepare
from .ranking import accepted, calibrate, fuse, suggest


FIXTURES = Path(__file__).resolve().parents[2] / "tests/fixtures"


def groups(store):
    original = json.loads((FIXTURES / "quote-cases.json").read_text(encoding="utf8"))
    negative = (FIXTURES / "quote-negatives.txt").read_text(encoding="utf8").splitlines()
    return {
        "calibration": [(None, text) for text in negative[:40]],
        "quotes": [(ref, text) for ref, text in original if ref],
        "paraphrases": json.loads((FIXTURES / "paraphrases.json").read_text(encoding="utf8")),
        "negative": [(None, text) for text in negative[40:]] + [(ref, text) for ref, text in original if not ref],
        "shuffled": sampled_fragments(store, 200),
    }


def timed(call):
    start = perf_counter()
    result = call()
    return result, round(1000 * (perf_counter() - start), 3)


def evaluate(store, encoder, matrix, refs):
    before = store.state.model_dump()
    examples = groups(store)
    assert len({text for _, text in examples["calibration"] + examples["negative"]}) == 200
    records = []
    for name, cases in examples.items():
        for i, (expected, text) in enumerate(cases, 1):
            voice = VoiceSuggestions(store)
            words, lexical_ms = timed(lambda: voice.segment({"raw": text, "e2e": text}))
            lexical = [match["reference"] for match in words or []]
            hits, dense_ms = timed(lambda: top(matrix, refs, encoder.encode([text], query=True)[0]))
            records.append(dict(group=name, case=i, expected=expected, lexical=lexical,
                                hits=hits, lexical_ms=lexical_ms, dense_ms=dense_ms))
        print(name, len(cases), flush=True)
    assert store.state.model_dump() == before
    return records


def metrics(rows, key):
    values = [r[key] for r in rows]
    if rows[0]["expected"] is None:
        return {"false": sum(bool(v) for v in values), "n": len(rows)}
    return {"top1": sum(v[:1] == [r["expected"]] for r, v in zip(rows, values)),
            "top3": sum(r["expected"] in v[:3] for r, v in zip(rows, values)), "n": len(rows)}


def summary(records):
    threshold = calibrate([r["hits"][0][1] for r in records if r["group"] == "calibration"])
    test = [r for r in records if r["group"] != "calibration"]
    for row in test:
        words, hits = row["lexical"], row["hits"]
        row["dense"] = [ref for ref, score in hits]
        row["filtered"] = accepted(hits, threshold)
        row["rrf"] = fuse(words, row["filtered"])
        row["fallback"] = suggest(words, lambda: hits, threshold)
        row["fallback_ms"] = row["lexical_ms"] + (0 if words else row["dense_ms"])
    report = {"threshold": threshold}
    for name in ("quotes", "paraphrases", "negative", "shuffled"):
        rows = [r for r in test if r["group"] == name]
        report[name] = {key: metrics(rows, key) for key in ("lexical", "dense", "filtered", "rrf", "fallback")}
    for key in ("lexical_ms", "dense_ms", "fallback_ms"):
        timings = sorted(r[key] for r in test)
        report[key] = {f"p{p}": timings[ceil(p / 100 * len(test)) - 1] for p in (50, 95)}
    return report


def rss():
    return round(psutil.Process().memory_info().rss / 2**20, 1)


def main():
    args = arguments().parse_args()
    prepare(args.models, args.model)
    with TemporaryDirectory() as tmp:
        path = Path(tmp) / "test.sqlite3"
        with closing(sqlite3.connect(args.db.resolve().as_uri() + "?mode=ro", uri=True)) as src:
            with closing(sqlite3.connect(path)) as dst:
                src.backup(dst)
        with closing(Store(path)) as store:
            rows = read_rows(path)
            refs = [row[1] for row in rows]
            file = cache_path(args.out, args.model, rows)
            del rows
            baseline = rss()
            start = perf_counter()
            encoder = MODELS[args.model](args.models / args.model, args.threads)
            matrix = load_index(file, len(refs))
            top(matrix, refs, encoder.encode(["Проверка индекса"], query=True)[0])
            startup = round(perf_counter() - start, 2)
            records = evaluate(store, encoder, matrix, refs)
            report = summary(records)
            report.update(model=args.model, corpus=file.stem[-64:], count=len(refs), rss_before_mib=baseline, rss_after_mib=rss(),
                          index_mib=round(matrix.nbytes / 2**20, 1), startup_seconds=startup)
            print(json.dumps(report, ensure_ascii=False, indent=2))
            # Без исходных фраз и текстов библиотеки.
            result = {"report": report, "rows": records}
            (args.out / f"{args.model}.json").write_text(
                json.dumps(result, ensure_ascii=False, indent=2), encoding="utf8")


if __name__ == "__main__":
    main()
