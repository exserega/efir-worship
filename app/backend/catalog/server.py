"""Чтение песен и сет-листов с сервера Agape на Hetzner. Нет операций записи."""
from collections import defaultdict
from http.client import HTTPSConnection
import json
import re
from urllib.parse import urlsplit

from .agape import assemble, parse_song
from .changes import BLOCK_FIELDS

LIMIT = 20_000_000


def download(profile):
    address = urlsplit(profile["url"])
    # Ключ уходит только по HTTPS с проверкой сертификата, перенаправления не выполняются.
    if address.scheme != "https" or not address.hostname or address.query or address.username:
        raise ValueError("Неверный адрес сервера Agape")
    if not re.fullmatch(r"[\w-]{43}", profile["token"], re.ASCII):
        raise ValueError("Неверный ключ сервера Agape")
    conn = HTTPSConnection(address.hostname, address.port or 443, timeout=30)
    try:
        conn.request("GET", address.path, headers={"Authorization": "Bearer " + profile["token"]})
        response = conn.getresponse()
        body = response.read(LIMIT + 1)
        if response.status != 200 or len(body) > LIMIT:
            raise ValueError("Сервер Agape не отдал каталог")
        return json.loads(body)
    finally:
        conn.close()


def read_catalog(data, branch):
    if data["format"] != 1 or data["branch"] != branch:
        raise ValueError("Ответ для другого филиала или версии")
    # Каталог Agape не бывает пустым. Такой ответ не должен считаться успешным обновлением.
    if not data["songs"]:
        raise ValueError("Пустой каталог Agape")
    songs = {row["id"]: parse_song(row["id"], row) for row in data["songs"]}
    parents, lists = [], {}
    for row in data["lists"]:
        parents.append((row["id"], dict(name=row["name"], isArchived=row["archived"], updatedAt=row["updatedAt"])))
        lists[row["id"]] = dict(items=[
            dict(position_id=item["id"], song=item["songUuid"] or item["id"], order=order, key=item["key"] or "",
                 blocks=[{key: block.get(key) for key in BLOCK_FIELDS} for block in item["attachedBlocks"] or []])
            for order, item in enumerate(row["items"])])
    events = defaultdict(list)
    for row in data["events"]:
        label = " · ".join(filter(None, [row["title"], (row["date"] or "")[:10]]))
        if label and label not in events[row["setlistId"]]:
            events[row["setlistId"]].append(label)
    return assemble(parents, events, dict(songs=songs, lists=lists), branch)
