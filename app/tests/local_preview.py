"""Изолированный пульт для локальных проверок."""

from contextlib import contextmanager
import os
from pathlib import Path
import socket
import sys
from tempfile import TemporaryDirectory
from threading import Thread
from time import monotonic, sleep

import sqlite3
import shutil
import uvicorn


@contextmanager
def preview(dist, library=None, *, translation_env=None):
    if not (dist / "index.html").is_file():
        raise RuntimeError("Сначала соберите интерфейс в указанный каталог")
    sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
    with TemporaryDirectory() as tmp, socket.socket() as listener:
        os.environ.update(EFIR_FRONTEND_DIST=str(dist), EFIR_DB_PATH=str(Path(tmp) / "test.sqlite3"),
                          EFIR_TRANSLATIONS_DIR=str(Path(tmp) / "translations"))
        if library:
            target = Path(tmp) / "test.sqlite3"
            source = sqlite3.connect(library.resolve().as_uri() + "?mode=ro", uri=True)
            copy = sqlite3.connect(target)
            try:
                source.backup(copy)
            finally:
                source.close()
                copy.close()
            media = Path(str(library) + ".media")
            if media.is_dir():
                shutil.copytree(media, str(target) + ".media")
        # Не наследуем подключение рабочего филиала на изолированном стенде.
        os.environ.pop("EFIR_AGAPE_CREDENTIALS", None)
        os.environ["EFIR_TRANSLATION_ENV"] = str(translation_env or Path(tmp) / "disabled.env")
        listener.bind(("127.0.0.1", 0))
        address = f"http://127.0.0.1:{listener.getsockname()[1]}"
        server = uvicorn.Server(uvicorn.Config("backend.main:app", log_level="warning", timeout_graceful_shutdown=3))
        worker = Thread(target=server.run, kwargs={"sockets": [listener]}, daemon=True)
        worker.start()
        try:
            deadline = monotonic() + 10
            while not server.started:
                if not worker.is_alive() or monotonic() >= deadline:
                    raise RuntimeError("Не удалось запустить изолированный сервер")
                sleep(.05)
            yield address
        finally:
            server.should_exit = True
            worker.join(timeout=10)
