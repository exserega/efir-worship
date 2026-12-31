"""Отдельный канал записи только для локального Firebase Emulator Suite."""
from hashlib import sha256
from http.client import HTTPConnection
import json
import os
import re

from .cache import cached_song


def source_for(catalog, pid):
    row = catalog.db.execute("""SELECT external_id FROM song_links
        WHERE scope=? AND presentation_id=?""", (catalog.scope, pid)).fetchone()
    if row:
        song = cached_song(catalog.db, catalog.scope, row[0])
        if song and not song.variant:
            return song


def enabled(catalog):
    return bool(re.fullmatch(r"demo-[a-z0-9-]+", catalog.project) and catalog.branch
                and os.getenv("EFIR_AGAPE_EMULATOR_TOKEN") and os.getenv("EFIR_AGAPE_EMULATOR_PORT"))


def send(catalog, song, body):
    if not enabled(catalog):
        raise ValueError("Запись разрешена только на тестовом стенде.")
    if body.sourceHash != sha256(song.text.encode()).hexdigest():
        raise ValueError("Изменился оригинал. Обновите каталог и проверьте слова.")
    data = dict(songId=song.id, branchId=catalog.branch, baseRevision=body.revision,
                sourceHash=body.sourceHash, phrases=[p.model_dump() for p in body.phrases])
    data["requestId"] = sha256(json.dumps(data, sort_keys=True).encode()).hexdigest()
    conn = HTTPConnection("127.0.0.1", int(os.environ["EFIR_AGAPE_EMULATOR_PORT"]), timeout=12)
    try:
        conn.request("POST", f"/{catalog.project}/us-central1/saveSongPhrasesV1",
                     json.dumps(dict(data=data)), {"Content-Type": "application/json",
                     "Authorization": "Bearer " + os.environ["EFIR_AGAPE_EMULATOR_TOKEN"]})
        response = conn.getresponse()
        result = json.loads(response.read())
        if response.status != 200 or result.get("result", {}).get("revision") != body.revision + 1:
            raise ValueError("Проверьте права и версию перевода в Agape.")
        return result["result"]
    finally:
        conn.close()
