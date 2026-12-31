"""Повторяемая проверка текстовых сегментов на временной копии локальной библиотеки."""

import argparse
from contextlib import closing
import json
from math import ceil
from pathlib import Path
from random import Random
import sqlite3
import sys
from tempfile import TemporaryDirectory
from time import perf_counter

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from backend.store import Store
from backend.voice_suggestions import VoiceSuggestions
from scripture.quotes import excerpt


def measure(store, cases, translation):
    durations = []
    hits = top = false = positives = 0
    for i, (expected, phrase) in enumerate(cases, 1):
        voice = VoiceSuggestions(store)
        voice.settings("", translation)
        start = perf_counter()
        result = voice.segment({"raw": phrase, "e2e": phrase}) or []
        durations.append((perf_counter() - start) * 1000)
        refs = [match["reference"] for match in result]
        if expected:
            positives += 1
            hits += expected in refs[:3]
            top += refs[:1] == [expected]
        elif refs:
            false += 1
        print(i, expected or "—", "=>", ", ".join(refs) or "—", f"{durations[-1]:.1f} мс")
    p95 = sorted(durations)[ceil(.95 * len(durations)) - 1]
    print(translation or "Все", f"top1={top}/{positives} top3={hits}/{positives}",
          f"false={false}/{len(cases) - positives} p95={p95:.1f} мс")


def sampled_fragments(store, size):
    # Другая выборка, без выгрузки исходных текстов. Меняем порядок двух
    # частей и убираем одно слово из случайного фрагмента длиной десять слов.
    rng = Random(316)
    source = store.db.execute("SELECT translation, reference, text FROM verses ORDER BY translation, key")
    population = [(row["reference"], row["text"]) for row in source if len(row["text"].split()) >= 10]
    rng.shuffle(population)
    fragments = []
    for ref, text in population:
        words = excerpt(text)
        if len(words) < 10:
            continue
        start = rng.randrange(len(words) - 9)
        phrase = words[start:start + 10]
        fragments.append((ref, " ".join(phrase[5:] + phrase[:4])))
        if len(fragments) == size:
            return fragments
    raise ValueError("Для выборки недостаточно стихов")


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--db", required=True, type=Path, help="Копия базы с локальными переводами")
    parser.add_argument("--sample", type=int, default=0, help="Число дополнительных переставленных фрагментов")
    args = parser.parse_args()
    fixture = Path(__file__).with_name("fixtures") / "quote-cases.json"
    cases = json.loads(fixture.read_text(encoding="utf-8"))
    with TemporaryDirectory() as directory:
        target = Path(directory) / "test.sqlite3"
        with closing(sqlite3.connect(args.db.resolve().as_uri() + "?mode=ro", uri=True)) as source:
            with closing(sqlite3.connect(target)) as dest:
                source.backup(dest)
        with closing(Store(target)) as store:
            for translation in [None, *store.translations()]:
                measure(store, cases, translation)
            if args.sample > 0:
                print("Дополнительная выборка")
                measure(store, sampled_fragments(store, args.sample), None)


if __name__ == "__main__":
    main()
