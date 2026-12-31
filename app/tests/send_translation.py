"""Опциональный проход с тестовым HTTP-стендом Telegram Mini App."""
import json
from pathlib import Path
from types import SimpleNamespace
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from backend.catalog.agape import parse_song
from backend.catalog.cache import Song
from backend.catalog.phrase_exchange import send


if __name__ == "__main__":
    row = json.loads(Path(__file__).with_name("fixtures").joinpath("phrases-v1.json").read_text(encoding="utf8"))
    song = Song.model_validate(parse_song(row["id"], row)["song"])
    change = song.phrasesV1.model_copy(deep=True)
    change.phrases[0].texts["en"] = "Sent from ProSeek"
    catalog = SimpleNamespace(project="demo-efir", branch="test")
    for _ in range(2):
        assert send(catalog, song, change) == {"revision": 2}
    print("ProSeek -> Agape OK")
