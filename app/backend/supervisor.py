"""Держит сервер запущенным. После внезапной остановки поднимает его и возвращает прежний кадр."""

import argparse
from collections import deque
import ctypes
import locale
import os
from pathlib import Path
import socket
import sqlite3
import subprocess
import sys
import time

from backend.database_backup import readonly

ROOT = Path(__file__).resolve().parents[1]
ATTEMPTS, WINDOW = 3, 60
# На этих языках Windows первый запуск открывает русский пульт, на остальных английский.
RUSSIAN_DESK = {"ru", "be", "kk", "ky", "tg", "uz"}


def system_language() -> str:
    if os.name == "nt":
        name = locale.windows_locale.get(ctypes.windll.kernel32.GetUserDefaultUILanguage(), "")
    else:
        name = os.environ.get("LC_ALL") or os.environ.get("LANG") or ""
    return "ru" if name[:2].lower() in RUSSIAN_DESK else "en"


def live_epoch(database: Path) -> str | None:
    """С этим номером сервер продолжает показ. Обычный запуск начинается с пустого экрана."""
    try:
        with readonly(database) as db:
            return db.execute("SELECT json_extract(document, '$.epoch') FROM state WHERE id = 1").fetchone()[0]
    except (sqlite3.Error, TypeError):
        return None


def tie_to_this_process(child: subprocess.Popen):
    """Закрытие программы закрывает и сервер, иначе он останется с занятой базой и портом."""
    if os.name != "nt":
        return None
    from ctypes import wintypes

    class Limits(ctypes.Structure):
        _fields_ = [("process_time", ctypes.c_int64), ("job_time", ctypes.c_int64), ("flags", wintypes.DWORD),
                    ("minimum", ctypes.c_size_t), ("maximum", ctypes.c_size_t), ("active", wintypes.DWORD),
                    ("affinity", ctypes.c_size_t), ("priority", wintypes.DWORD), ("scheduling", wintypes.DWORD),
                    ("counters", ctypes.c_uint64 * 6), ("memory", ctypes.c_size_t * 4)]

    kernel = ctypes.WinDLL("kernel32", use_last_error=True)
    kernel.CreateJobObjectW.restype = wintypes.HANDLE
    kernel.SetInformationJobObject.argtypes = [wintypes.HANDLE, ctypes.c_int, ctypes.c_void_p, wintypes.DWORD]
    kernel.AssignProcessToJobObject.argtypes = [wintypes.HANDLE, wintypes.HANDLE]
    job = kernel.CreateJobObjectW(None, None)
    limits = Limits(flags=0x2000)  # KILL_ON_JOB_CLOSE
    kernel.SetInformationJobObject(job, 9, ctypes.byref(limits), ctypes.sizeof(limits))
    kernel.AssignProcessToJobObject(job, int(child._handle))
    return job


def answers(host: str, port: int) -> bool:
    try:
        socket.create_connection((host, port), timeout=0.3).close()
        return True
    except OSError:
        return False


def serve(command: list[str], host: str, port: int, database: Path) -> int:
    crashes: deque[float] = deque()
    environment = dict(os.environ)
    was_ready = False
    while True:
        child = subprocess.Popen(command, cwd=ROOT, env=environment)
        job = tie_to_this_process(child)  # noqa: F841 — дескриптор живёт вместе с процессом
        ready = False
        try:
            while child.poll() is None:
                ready = ready or answers(host, port)
                time.sleep(1 if ready else 0.2)
        except KeyboardInterrupt:
            child.wait(timeout=20)
            return 0
        was_ready = was_ready or ready
        now = time.monotonic()
        while crashes and now - crashes[0] > WINDOW:
            crashes.popleft()
        crashes.append(now)
        # Первый запуск не удался или сервер остановили штатно — решает запускающая программа.
        if child.returncode == 0 or not was_ready:
            return child.returncode
        if len(crashes) > ATTEMPTS:
            # Сбой повторяется. Пауза и пустой экран вместо кадра, который мог его вызвать.
            crashes.clear()
            environment.pop("EFIR_RESUME_EPOCH", None)
            time.sleep(10)
            continue
        print(f"{time.strftime('%d.%m.%Y %H:%M:%S')} Сервер остановился с кодом {child.returncode}. Запускаю снова.",
              file=sys.stderr, flush=True)
        if epoch := live_epoch(database):
            environment["EFIR_RESUME_EPOCH"] = epoch


def main():
    options = argparse.ArgumentParser()
    options.add_argument("--host", default="127.0.0.1")
    options.add_argument("--port", type=int, required=True)
    given = options.parse_args()
    os.environ.setdefault("EFIR_LANGUAGE", system_language())
    os.environ.setdefault("EFIR_STARTER_LIBRARY", "1")
    if answers(given.host, given.port):
        sys.exit(f"Порт {given.port} уже занят")
    database = Path(os.environ.get("EFIR_DB_PATH", ROOT / ".data" / "efir.sqlite3")).resolve()
    command = [sys.executable, "-m", "uvicorn", "backend.main:app", "--host", given.host, "--port", str(given.port)]
    sys.exit(serve(command, given.host, given.port, database))


if __name__ == "__main__":
    main()
