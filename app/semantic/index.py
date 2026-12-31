"""Одноразовая сборка или проверка локального индекса стихов."""

import argparse
from contextlib import closing
from hashlib import sha256
import os
from pathlib import Path
import sqlite3
from time import perf_counter

import numpy as np

from .encoder import MODELS
from .weights import prepare


def read_rows(path):
    with closing(sqlite3.connect(path.resolve().as_uri() + "?mode=ro", uri=True)) as db:
        return db.execute("SELECT translation, reference, text FROM verses ORDER BY translation, key").fetchall()


def cache_path(folder, model, rows):
    digest = sha256(b"efir-verses-1")
    for row in rows:
        for field in row:
            digest.update(field.encode("utf8") + b"\0")
    return folder / f"{model}-{digest.hexdigest()}.npy"


def build(rows, encoder, batch_size):
    if not rows:
        raise ValueError("Нет импортированных стихов")
    matrix = np.empty((len(rows), 384), dtype=np.float32)
    order = sorted(range(len(rows)), key=lambda i: len(rows[i][2]))
    start = perf_counter()
    for pos in range(0, len(rows), batch_size):
        batch = order[pos:pos + batch_size]
        matrix[batch] = encoder.encode([rows[i][2] for i in batch])
        if pos // batch_size % 50 == 0:
            print(pos + len(batch), "/", len(rows), round(perf_counter() - start, 2), flush=True)
    return matrix


def load_index(path, count):
    matrix = np.load(path, allow_pickle=False)
    if matrix.shape != (count, 384) or matrix.dtype != np.float32:
        raise ValueError("Размер индекса не соответствует библиотеке")
    if not np.allclose(np.linalg.norm(matrix, axis=1), 1, atol=1e-4):
        raise ValueError("Повреждены векторы")
    return matrix


def arguments():
    parser = argparse.ArgumentParser()
    parser.add_argument("--db", type=Path, required=True, help="Резервная копия, только чтение")
    parser.add_argument("--models", type=Path, default=Path("../.local/models"))
    parser.add_argument("--model", choices=MODELS, required=True)
    parser.add_argument("--out", type=Path, default=Path("../.local/benchmarks/3d"))
    parser.add_argument("--threads", type=int, default=4)
    return parser


def main():
    parser = arguments()
    parser.add_argument("--batch", type=int, default=64)
    args = parser.parse_args()
    args.out.mkdir(exist_ok=True, parents=True)
    prepare(args.models, args.model)
    rows = read_rows(args.db)
    path = cache_path(args.out, args.model, rows)
    if path.exists():
        load_index(path, len(rows))
        print("Индекс уже готов", path)
        return
    start = perf_counter()
    encoder = MODELS[args.model](args.models / args.model, args.threads)
    matrix = build(rows, encoder, args.batch)
    tmp = path.with_suffix(".tmp")
    with tmp.open("wb") as file:
        np.save(file, matrix, allow_pickle=False)
    os.replace(tmp, path)
    print(path.name, matrix.shape, round(perf_counter() - start, 1), flush=True)


if __name__ == "__main__":
    main()
