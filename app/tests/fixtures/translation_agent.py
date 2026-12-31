"""Локальный двойник без внешних соединений. Подтверждает звук только после получения PCM."""

from base64 import b64decode
import json
import sys


def emit(**data):
    print(json.dumps(data), flush=True)


config = json.loads(sys.stdin.buffer.readline())
assert config["project"] == "test-profile"
assert config["listen_url"] == "http://example.invalid/translate/"
assert config["allow_insecure"] and "kk" in config["langs"]
emit(type="ready", url=config["listen_url"])
emit(type="status", counts={"kk": 2}, active=["kk"])
for index, raw in enumerate(sys.stdin.buffer):
    command = json.loads(raw)
    if command.get("stop"):
        emit(type="stopped", warning="")
        break
    assert b64decode(command["pcm"]) == b"\x00\x10" * 2560
    if index % 10 == 0:
        emit(type="status", counts={"kk": 2}, active=["kk"], receiving=["kk"], estimated_usd=0.02)
