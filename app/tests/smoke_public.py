"""End-to-end release check. No production database, credentials, mic or remote API."""
from pathlib import Path
import json
import os
import socket
import sys
from tempfile import TemporaryDirectory
from threading import Thread
from time import monotonic, sleep
from urllib.parse import urlencode
from urllib.request import urlopen

import uvicorn


APP = Path(__file__).resolve().parents[1]


def check():
    sys.path.insert(0, str(APP))
    for key in list(os.environ):
        if key.startswith("EFIR_"):
            del os.environ[key]
    with TemporaryDirectory() as tmp, socket.socket() as listener:
        os.environ.update(EFIR_DB_PATH=str(Path(tmp) / "check.sqlite3"),
                          EFIR_TRANSLATION_ENV=str(Path(tmp) / "disabled.env"))
        listener.bind(("127.0.0.1", 0))
        base = f"http://127.0.0.1:{listener.getsockname()[1]}"
        server = uvicorn.Server(uvicorn.Config("backend.main:app", log_level="warning"))
        thread = Thread(target=server.run, kwargs={"sockets": [listener]}, daemon=True)
        thread.start()

        def read(path):
            with urlopen(base + path, timeout=15) as response:
                return response.read()

        try:
            end = monotonic() + 90
            while not server.started:
                if not thread.is_alive() or monotonic() > end:
                    raise RuntimeError("Local startup failed")
                sleep(.1)
            for path in ("/", "/scripture/assistant", "/display/audience", "/display/stage", "/display/obs"):
                assert b'id="root"' in read(path), path
            assert len(json.loads(read("/api/state"))["plan"]) == 6
            editions = json.loads(read("/api/bible/translations"))
            assert len(editions) == 4, editions
            for name, phrase, ref in (
                ("Синодальный перевод", "Ин 3:16", "Иоанна 3:16"),
                ("World English Bible Updated (WEBP)", "God so loved the world", "John 3:16"),
                ("Berean Standard Bible (BSB)", "1 Cor 13:4-7", "1 Corinthians 13:4–7"),
                ("American Standard Version 1901 (ASV)", "Ps 23:1", "Psalms 23:1"),
            ):
                assert name in editions
                books = json.loads(read("/api/bible/books?" + urlencode(dict(translation=name))))
                assert len(books) == 66
                query = urlencode(dict(q=phrase, translation=name))
                assert json.loads(read("/api/bible/search?" + query))[0]["reference"] == ref
            print("PASS: operator, assistant, audience, stage, OBS, demo service and all four Bible editions")
        finally:
            server.should_exit = True
            thread.join(10)
            if thread.is_alive():
                raise RuntimeError("Local shutdown timed out")


if __name__ == "__main__":
    check()
