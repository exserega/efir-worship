"""Дочерний процесс без доступа к командам показа. Фразы только в канале stdin."""

import argparse
import json
from pathlib import Path
import sys

import numpy as np

from .encoder import UserEncoder
from .index import cache_path, load_index, read_rows
from .search import top
from .weights import prepare


MODEL = "USER2-small"


def reply(**data):
    print(json.dumps(data), flush=True)


def serve(database: Path, models: Path):
    rows = read_rows(database)
    folder = models / MODEL
    path = cache_path(folder / "index", MODEL, rows)
    if not rows or not path.is_file():
        reply(error="index")
        return
    matrix = load_index(path, len(rows))
    refs = [row[1] for row in rows]
    versions = np.array([row[0] for row in rows])
    del rows
    prepare(models, MODEL)
    encoder = UserEncoder(folder, threads=4)
    for line in sys.stdin.buffer:
        request = json.loads(line)
        allowed = versions == request["translation"] if request["translation"] else None
        vector = encoder.encode([request["text"]], query=True)[0]
        hits = top(matrix, refs, vector, allowed)
        reply(refs=[reference for reference, _ in hits])


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("database", type=Path)
    parser.add_argument("models", type=Path)
    args = parser.parse_args()
    serve(args.database, args.models)
