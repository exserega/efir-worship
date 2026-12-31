"""Повторяемая проверка всех песен из копии локальной библиотеки. Тексты не печатаются."""

import argparse
import json
import subprocess
from collections import Counter, defaultdict
from contextlib import closing
from pathlib import Path
import sqlite3
import sys
from tempfile import TemporaryDirectory
from time import perf_counter

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from backend.library_repository import SLIDES
from backend.song_index import tracks, words
from backend.song_search import SongQuery, SongSearch
from backend.store import Store


def samples(slides):
    previous = None
    for slide in slides:
        current = None
        for track, text in tracks(slide):
            tokens = words(text)
            if not tokens:
                continue
            yield "дополнительный" if track else "основной", slide.id, tokens[-16:]
            if track:
                continue
            current = slide.song_id, tokens
            if previous and previous[0] == slide.song_id:
                yield "с предыдущим", slide.id, (previous[1] + tokens)[-16:]
            for i in range(len(tokens)-4):
                phrase = tokens[i:i+5]
                yield "5 слов", slide.id, phrase
                yield "пропуск", slide.id, phrase[:2] + phrase[3:]
                yield "замена", slide.id, phrase[:2] + ["и" if phrase[2] != "и" else "а"] + phrase[3:]
        previous = current


def check(database):
    search = SongSearch(database)
    stats = defaultdict(Counter)
    durations = []
    with closing(Store(database)) as store:
        library = store.state.library
        plan = {item.presentation_id for item in library.items}
        for key, raw in store.db.execute("SELECT id, slides FROM presentations"):
            for kind, slide, tokens in samples(SLIDES.validate_json(raw)):
                query = SongQuery(text=" ".join(tokens)[:400])
                start = perf_counter()
                result = search.search(query, library, store.library.content_version)
                durations.append((perf_counter()-start)*1000)
                positions = [(hit.presentation_id, hit.slide_id) for hit in result.hits]
                correct = (key, slide)
                for label in ([kind, "пропуск вне плана"] if kind == "пропуск" and key not in plan else [kind]):
                    row = stats[label]
                    row["всего"] += 1
                    row["первая песня"] += bool(positions and positions[0][0] == key)
                    row["первый слайд"] += correct in positions[:1]
                    row["однозначно верно"] += result.tied == 1 and correct in positions[:1]
                    row["однозначно ошибочно"] += result.tied == 1 and correct not in positions[:1]
                    row["в тройке"] += correct in positions[:3]
                    row["в выдаче"] += correct in positions
    for label, row in stats.items():
        print(label, dict(row))
    if not durations:
        raise RuntimeError("В библиотеке нет доступных текстов песен")
    print(f"Первый запрос {durations[0]:.1f} мс, p95 {sorted(durations)[int(len(durations)*.95)]:.2f} мс")
    if any(row["всего"] != row["в выдаче"] for label, row in stats.items()
           if label in {"5 слов", "основной", "дополнительный"}):
        print("Проверьте повторы и пропуски в первых 50 результатах.")


def check_singing(database):
    # Оригиналы остаются в копии. В отчёт попадают только суммарные счётчики.
    with closing(sqlite3.connect(database)) as db:
        pages = [json.loads(raw) for raw, in db.execute("SELECT slides FROM presentations")]
    script = Path(__file__).with_name("benchmark_singing.mjs")
    subprocess.run(["node", "--experimental-strip-types", str(script)],
                   input=json.dumps(pages).encode(), check=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--library", type=Path, required=True)
    parser.add_argument("--singing", action="store_true", help="Проверить индекс открытой страницы на искажениях")
    args = parser.parse_args()
    with TemporaryDirectory() as tmp:
        db = Path(tmp) / "songs.sqlite3"
        with closing(sqlite3.connect(args.library.resolve().as_uri() + "?mode=ro", uri=True)) as source:
            with closing(sqlite3.connect(db)) as copy:
                source.backup(copy)
        if args.singing:
            check_singing(db)
        else:
            check(db)
