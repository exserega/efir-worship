"""Сравнение согласия моделей по уже сохранённым выдачам, без повторного вывода."""

import argparse
import json
from pathlib import Path

from .ranking import calibrate


def gap(hits):
    return hits[0][1] - hits[1][1] if len(hits) >= 2 else 0.0


def combine(first, second, limits):
    if first["lexical"]:
        return first["lexical"]
    a, b = first["hits"], second["hits"]
    if not a or not b or a[0][0] != b[0][0]:
        return []
    if gap(a) > limits[0] or gap(b) > limits[1]:
        return [a[0][0]]
    return []


def compare(left, right):
    limits = [calibrate([gap(r["hits"]) for r in rows if r["group"] == "calibration"])
              for rows in (left, right)]
    summary = {}
    for a, b in zip(left, right, strict=True):
        if any(a[k] != b[k] for k in ("case", "group", "expected", "lexical")):
            raise ValueError("Наборы примеров или результаты поиска по словам не совпадают")
        if a["group"] == "calibration":
            continue
        totals = summary.setdefault(a["group"], dict(count=0, offered=0, top1=0, top3=0, wrong=0))
        refs = combine(a, b, limits)
        totals["count"] += 1
        totals["offered"] += bool(refs)
        totals["top1"] += refs[:1] == [a["expected"]]
        totals["top3"] += a["expected"] in refs
        totals["wrong"] += bool(refs) and a["expected"] not in refs
    return {"limits": limits, "groups": summary}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", type=Path, default=Path("../.local/benchmarks/3d"))
    folder = parser.parse_args().out
    data = [json.loads((folder / f"{key}.json").read_text(encoding="utf8"))
            for key in ("USER2-small", "multilingual-e5-small")]
    if data[0]["report"]["corpus"] != data[1]["report"]["corpus"]:
        raise ValueError("Библиотеки не совпадают")
    result = compare(data[0]["rows"], data[1]["rows"])
    print(json.dumps(result, indent=2))


if __name__ == "__main__":
    main()
