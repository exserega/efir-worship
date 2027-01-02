"""Updates an installed Efir from its own window and checks that the new copy opens with the same library.

GitHub is played by a small server on this computer. It offers the given setup program as version 99
and drops the first connection halfway. Run it with the Python inside a package, as check.py:

    & "$folder\\server\\python\\python.exe" packaging\\check_update.py $folder --setup Efir-Worship-Setup.exe
"""

import argparse
import ctypes
from ctypes import wintypes
import hashlib
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import os
from pathlib import Path
import sys
import threading

# The Python inside a package does not look next to the script.
sys.path.insert(0, str(Path(__file__).parent))
from check import Desk, describe_failure, kernel32, read, user32, wait_for


TITLE, UPDATE, INSTALL = "Efir update", "Update", "Install now"
VisitChild = ctypes.WINFUNCTYPE(wintypes.BOOL, wintypes.HWND, wintypes.LPARAM)
user32.EnumChildWindows.argtypes = [wintypes.HWND, VisitChild, wintypes.LPARAM]
user32.SendMessageTimeoutW.argtypes = [wintypes.HWND, wintypes.UINT, wintypes.WPARAM, ctypes.c_void_p, wintypes.UINT, wintypes.UINT, ctypes.c_void_p]
kernel32.OpenProcess.restype = wintypes.HANDLE


class GitHub(ThreadingHTTPServer):
    def __init__(self, setup: Path):
        super().__init__(("127.0.0.1", 0), Answer)
        self.setup, self.size, self.ranges = setup, setup.stat().st_size, []
        with setup.open("rb") as source:
            self.digest = hashlib.file_digest(source, "sha256").hexdigest()
        self.address = f"http://127.0.0.1:{self.server_port}"
        threading.Thread(target=self.serve_forever, daemon=True).start()


class Answer(BaseHTTPRequestHandler):
    def log_message(self, *_):
        pass

    def do_GET(self):
        if self.path == "/latest":
            body = json.dumps({"tag_name": "v99.0.0", "assets": [{
                "name": "Efir-Worship-Setup.exe", "size": self.server.size, "digest": "sha256:" + self.server.digest,
                "browser_download_url": self.server.address + "/setup"}]}).encode()
            self.send_response(200)
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)
            return
        start = int(self.headers.get("Range", "bytes=0-")[6:].split("-")[0])
        end = self.server.size if self.server.ranges else self.server.size // 2
        self.server.ranges.append(start)
        self.send_response(206 if start else 200)
        self.send_header("Content-Length", str(self.server.size - start))
        self.end_headers()
        with self.server.setup.open("rb") as source:
            source.seek(start)
            while start < end and (block := source.read(min(1 << 18, end - start))):
                self.wfile.write(block)
                start += len(block)
        self.close_connection = True


def text_of(window):
    text = ctypes.create_unicode_buffer(300)
    user32.SendMessageTimeoutW(window, 0x000D, 300, text, 2, 1000, None)  # WM_GETTEXT
    return text.value


def button(window, text):
    found = []

    def visit(child, _):
        if user32.IsWindowVisible(child) and text_of(child) == text:
            found.append(child)
        return True

    user32.EnumChildWindows(window, VisitChild(visit), 0)
    return found[0] if found else None


def press(desk, text, seconds):
    def find():
        window = next((window for window, title in desk.windows() if title == TITLE), None)
        return window and button(window, text)

    user32.PostMessageW(wait_for(find, f"The update window has no button “{text}”", seconds), 0x00F5, 0, 0)  # BM_CLICK


def check(program: Path, setup: Path, *, hidden=False, seen=lambda desk, name: None, relaunched=True):
    github = GitHub(setup)
    os.environ["EFIR_UPDATE_REHEARSAL"] = github.address + "/latest"
    with Desk(program, hidden) as desk:
        before = read(desk.address(), "/api/state")
        wait_for(lambda: any(title == TITLE for _, title in desk.windows()), "The desk did not tell about the new version", 60)
        seen(desk, "offer")
        press(desk, UPDATE, 5)
        wait_for(lambda: any(title == TITLE and button(window, INSTALL) for window, title in desk.windows()),
                 "The update was not downloaded", 180)
        assert len(github.ranges) == 2 and github.ranges[1] > 0, f"The download did not continue: {github.ranges}"
        seen(desk, "ready")
        press(desk, INSTALL, 5)
        if kernel32.WaitForSingleObject(desk.info.process, 30000) != 0:
            raise RuntimeError("The desk did not close for the update")
        print("The new version was announced, downloaded after a break and started")
        if not relaunched:
            return
        attach(desk, program)
        after = read(desk.address(), "/api/state")
        assert [slide["id"] for slide in after["plan"]] == [slide["id"] for slide in before["plan"]], "The library changed"
        desk.close()
    print("PASS: the desk updated itself and opened with the same library")


def attach(desk, program):
    """The updated desk was opened by setup, so it is found by its file."""
    def find():
        pids = (wintypes.DWORD * 4096)()
        size = wintypes.DWORD()
        ctypes.windll.psapi.EnumProcesses(pids, ctypes.sizeof(pids), ctypes.byref(size))
        for pid in pids[:size.value // 4]:
            process = kernel32.OpenProcess(0x00100000 | 0x1000, False, pid)  # SYNCHRONIZE, QUERY_LIMITED_INFORMATION
            if not process:
                continue
            name, length = ctypes.create_unicode_buffer(1000), wintypes.DWORD(1000)
            kernel32.QueryFullProcessImageNameW(wintypes.HANDLE(process), 0, name, ctypes.byref(length))
            if Path(name.value) == program:
                return pid, process
            kernel32.CloseHandle(wintypes.HANDLE(process))
        return None

    desk.info.process_id, desk.info.process = wait_for(find, "Setup did not open the new version", 300, 0.5)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("folder", type=Path)
    parser.add_argument("--setup", type=Path, required=True)
    parser.add_argument("--shots", type=Path)
    options = parser.parse_args()
    try:
        check(options.folder.resolve() / "EfirWorship.exe", options.setup.resolve())
    except Exception:
        if options.shots:
            describe_failure(options.shots.resolve())
        raise
