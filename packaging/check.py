"""Starts an assembled or installed Efir the way a user does and checks what it can do.

Run it with the Python inside the package, which also proves that the package is complete:

    & "$folder\\server\\python\\python.exe" packaging\\check.py $folder --shots .local\\shots

--hidden opens the windows on a separate Windows desktop, so the check can run next to other work.
"""

import argparse
import asyncio
from contextlib import contextmanager
import ctypes
from ctypes import wintypes
import json
import os
from pathlib import Path
import sqlite3
import subprocess
from tempfile import TemporaryDirectory
import time
from urllib.parse import urlencode
from urllib.request import urlopen
import wave
import winreg

from playwright.sync_api import expect, sync_playwright
import websockets


DEBUG_PORT = 9377
FIRST_PORT, PORTS = 8772, 10
SPOKEN = {"en": ("en-US", "John chapter three verse sixteen.", "John 3:16"),
          "ru": ("ru-RU", "Иоанна, третья глава, шестнадцатый стих.", "Иоанна 3:16")}
PACKET = 5120  # 160 ms of mono PCM16 at 16 kHz
user32, kernel32 = ctypes.WinDLL("user32", use_last_error=True), ctypes.WinDLL("kernel32", use_last_error=True)


class StartupInfo(ctypes.Structure):
    _fields_ = [("size", wintypes.DWORD), ("reserved", wintypes.LPWSTR), ("desktop", wintypes.LPWSTR),
                ("title", wintypes.LPWSTR), *((name, wintypes.DWORD) for name in
                ("x", "y", "width", "height", "columns", "rows", "fill", "flags")),
                ("show", wintypes.WORD), ("extra", wintypes.WORD), ("data", ctypes.c_void_p),
                ("input", wintypes.HANDLE), ("output", wintypes.HANDLE), ("error", wintypes.HANDLE)]


class ProcessInfo(ctypes.Structure):
    _fields_ = [("process", wintypes.HANDLE), ("thread", wintypes.HANDLE),
                ("process_id", wintypes.DWORD), ("thread_id", wintypes.DWORD)]


user32.CreateDesktopW.restype = user32.GetThreadDesktop.restype = wintypes.HANDLE
user32.CreateDesktopW.argtypes = [wintypes.LPCWSTR, ctypes.c_void_p, ctypes.c_void_p, wintypes.DWORD, wintypes.DWORD, ctypes.c_void_p]
VisitWindow = ctypes.WINFUNCTYPE(wintypes.BOOL, wintypes.HWND, wintypes.LPARAM)
user32.EnumDesktopWindows.argtypes = [wintypes.HANDLE, VisitWindow, wintypes.LPARAM]
user32.PostMessageW.argtypes = [wintypes.HWND, wintypes.UINT, wintypes.WPARAM, wintypes.LPARAM]
user32.IsWindow.argtypes = [wintypes.HWND]
kernel32.WaitForSingleObject.argtypes = [wintypes.HANDLE, wintypes.DWORD]


def wait_for(ready, message, seconds=60, pause=0.1):
    end = time.monotonic() + seconds
    while time.monotonic() < end:
        if result := ready():
            return result
        time.sleep(pause)
    raise TimeoutError(message)


def read(address, path):
    with urlopen(address + path, timeout=15) as response:
        return json.load(response)


class Desk:
    """One run of the program from its icon to the closed window."""

    def __init__(self, program: Path, hidden: bool):
        self.program = program
        self.desktop_name = "efir-package-check" if hidden else None
        self.desktop = (user32.CreateDesktopW(self.desktop_name, None, None, 0, 0x10000000, None) if hidden
                        else user32.GetThreadDesktop(kernel32.GetCurrentThreadId()))
        self.info = ProcessInfo()

    def launch(self):
        startup = StartupInfo(size=ctypes.sizeof(StartupInfo), desktop=self.desktop_name)
        command = ctypes.create_unicode_buffer(f'"{self.program}"')
        info = ProcessInfo()
        if not kernel32.CreateProcessW(None, command, None, None, False, 0, None, str(self.program.parent),
                                       ctypes.byref(startup), ctypes.byref(info)):
            raise ctypes.WinError(ctypes.get_last_error())
        return info

    def __enter__(self):
        self.info = self.launch()
        return self

    def address(self):
        def find():
            if kernel32.WaitForSingleObject(self.info.process, 0) == 0:
                raise RuntimeError("The program closed during startup")
            for port in range(FIRST_PORT, FIRST_PORT + PORTS):
                if (owner := listener(port)) and self.owns(owner):
                    base = f"http://127.0.0.1:{port}"
                    try:
                        read(base, "/api/state")
                        return base
                    except OSError:
                        return None
            return None

        return wait_for(find, "The server did not start", 120)

    def owns(self, pid):
        """The server is a grandchild: desk, supervisor, server."""
        parents = parent_processes()
        # Windows reuses process numbers, so the recorded parents can form a circle.
        while pid and pid != self.info.process_id:
            pid = parents.pop(pid, None)
        return bool(pid)

    def windows(self):
        found = []

        def visit(window, _):
            owner = wintypes.DWORD()
            user32.GetWindowThreadProcessId(window, ctypes.byref(owner))
            if owner.value == self.info.process_id and user32.IsWindowVisible(window):
                title = ctypes.create_unicode_buffer(200)
                user32.GetWindowTextW(window, title, 200)
                found.append((window, title.value))
            return True

        user32.EnumDesktopWindows(self.desktop, VisitWindow(visit), 0)
        return found

    def close_windows(self):
        for window, title in self.windows():
            if title:
                user32.PostMessageW(window, 0x0010, 0, 0)  # WM_CLOSE
                wait_for(lambda: not user32.IsWindow(window), "The desk did not close its window", 20, 0.01)

    def close(self):
        self.close_windows()
        if kernel32.WaitForSingleObject(self.info.process, 20000) != 0:
            raise RuntimeError("The program did not close")

    def __exit__(self, *_):
        if self.info.process and kernel32.WaitForSingleObject(self.info.process, 0) != 0:
            subprocess.run(["taskkill", "/pid", str(self.info.process_id), "/t", "/f"], capture_output=True)


def parent_processes():
    class Entry(ctypes.Structure):
        _fields_ = [("size", wintypes.DWORD), ("usage", wintypes.DWORD), ("pid", wintypes.DWORD), ("heap", ctypes.c_size_t),
                    ("module", wintypes.DWORD), ("threads", wintypes.DWORD), ("parent", wintypes.DWORD),
                    ("priority", wintypes.LONG), ("flags", wintypes.DWORD), ("name", wintypes.WCHAR * 260)]

    kernel32.CreateToolhelp32Snapshot.restype = wintypes.HANDLE
    snapshot = wintypes.HANDLE(kernel32.CreateToolhelp32Snapshot(2, 0))
    entry, parents = Entry(size=ctypes.sizeof(Entry)), {}
    more = kernel32.Process32FirstW(snapshot, ctypes.byref(entry))
    while more:
        parents[entry.pid] = entry.parent
        more = kernel32.Process32NextW(snapshot, ctypes.byref(entry))
    kernel32.CloseHandle(snapshot)
    return parents


def listener(port):
    lines = subprocess.run(["netstat", "-ano", "-p", "TCP"], capture_output=True, text=True, errors="replace").stdout.splitlines()
    for line in lines:
        parts = line.split()
        if len(parts) >= 5 and parts[1] == f"127.0.0.1:{port}" and parts[2].endswith(":0"):
            return int(parts[-1])
    return None


def speak(folder: Path, culture: str, words: str) -> dict[str, bytes]:
    """The same words in every voice of this computer for the language."""
    script = f"""
Add-Type -AssemblyName System.Speech
$speaker = New-Object System.Speech.Synthesis.SpeechSynthesizer
$format = New-Object System.Speech.AudioFormat.SpeechAudioFormatInfo(16000, 'Sixteen', 'Mono')
foreach ($voice in $speaker.GetInstalledVoices([Globalization.CultureInfo]'{culture}')) {{
  $speaker.SelectVoice($voice.VoiceInfo.Name)
  $speaker.SetOutputToWaveFile((Join-Path '{folder}' ($voice.VoiceInfo.Name + '.wav')), $format)
  $speaker.Speak('{words}')
}}
$speaker.Dispose()
"""
    subprocess.run(["powershell.exe", "-NoProfile", "-NonInteractive", "-Command", script], check=True)
    spoken = {}
    for audio in sorted(folder.glob("*.wav")):
        with wave.open(str(audio)) as source:
            spoken[audio.stem] = source.readframes(source.getnframes())
    return spoken


async def recognize(address, language, speech):
    """Sends speech through the same socket as the microphone button and reads until the last answer."""
    silence = bytes(PACKET)
    packets = [silence] * 3 + [speech[i:i + PACKET].ljust(PACKET, b"\0") for i in range(0, len(speech), PACKET)] + [silence] * 12
    url = address.replace("http", "ws") + f"/ws/voice?language={language}&mode=scripture&transcript=1"
    heard, references, sender = [], [], None

    async def send(socket):
        for packet in packets:
            await socket.send(packet)
            await asyncio.sleep(0.16)
        await socket.send("finish")

    async with asyncio.timeout(120), websockets.connect(url, origin=address, proxy=None) as socket:
        async for message in socket:
            event = json.loads(message)
            if event["type"] == "error":
                raise AssertionError(event["message"])
            if event["type"] == "ready":
                sender = asyncio.create_task(send(socket))
            if event["type"] == "transcript":
                heard.append(event["text"])
            if event["type"] == "suggestions":
                references += [match["reference"] for match in event["matches"]]
    assert sender, "Speech recognition did not start"
    await sender
    return heard, references


def check_speech(address):
    """Any voice that gives exactly the spoken verse proves the language. Windows on GitHub has no Russian voice,
    there the Russian model, which also knows English, has to write down English words."""
    voices = {}
    for language, (culture, words, verse) in SPOKEN.items():
        with TemporaryDirectory() as folder:
            own = speak(Path(folder), culture, words)
        voices |= {language: own}
        results = {}
        for voice, speech in (own or voices["en"]).items():
            started = time.monotonic()
            heard, found = results[voice] = asyncio.run(recognize(address, language, speech))
            print(f"{language}, {voice}, {time.monotonic() - started:.0f} s: heard {heard}, found {found}")
        if own:
            assert any(found == [verse] for _, found in results.values()), results
        else:
            assert language != "en", "This computer has no English voice to test with"
            assert any("john" in " ".join(heard) for heard, _ in results.values()), results


def describe_failure(folder: Path):
    """Saves what a person at the computer would see, plus the browser processes and their arguments."""
    script = f"""
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
$area = [Windows.Forms.SystemInformation]::VirtualScreen
$picture = New-Object Drawing.Bitmap $area.Width, $area.Height
[Drawing.Graphics]::FromImage($picture).CopyFromScreen($area.Location, [Drawing.Point]::Empty, $area.Size)
$picture.Save('{folder / "failure.png"}')
Get-CimInstance Win32_Process | Where-Object Name -in 'EfirWorship.exe', 'msedgewebview2.exe', 'python.exe' |
    Select-Object ProcessId, ParentProcessId, CommandLine | Format-List | Out-File '{folder / "failure.txt"}' -Width 2000 -Encoding utf8
"""
    subprocess.run(["powershell.exe", "-NoProfile", "-NonInteractive", "-Command", script])


@contextmanager
def browser_arguments(text: str):
    """Opens the desk page to this check. WebView2 in an elevated program, as on GitHub, listens only to a machine policy."""
    os.environ["WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS"] = text
    if not ctypes.windll.shell32.IsUserAnAdmin():
        yield
        return
    path = r"SOFTWARE\Policies\Microsoft\Edge\WebView2\AdditionalBrowserArguments"
    with winreg.CreateKey(winreg.HKEY_LOCAL_MACHINE, path) as key:
        winreg.SetValueEx(key, "EfirWorship.exe", 0, winreg.REG_SZ, text)
        try:
            yield
        finally:
            winreg.DeleteValue(key, "EfirWorship.exe")


def debugger():
    try:
        return read(f"http://127.0.0.1:{DEBUG_PORT}", "/json/version")
    except OSError:
        return None


def check_page(address, shots, language):
    # The very first WebView2 start on a slow machine takes longer than the server.
    wait_for(debugger, "The desk window did not open", 90)
    with sync_playwright() as pw:
        browser = pw.chromium.connect_over_cdp(f"http://127.0.0.1:{DEBUG_PORT}")
        wait_for(lambda: browser.contexts and browser.contexts[0].pages, "The desk has no page")
        page = browser.contexts[0].pages[0]
        errors = []
        page.on("pageerror", lambda error: errors.append(str(error)))
        expect(page.locator("#deck-slide-welcome")).to_be_visible(timeout=30000)
        if language:
            expect(page.locator("html")).to_have_attribute("lang", language)
        page.keyboard.press("Control+k")
        search = page.locator(".bible-workspace .search-form input")
        search.fill("Jn 3:16")
        expect(page.locator(".bible-workspace").get_by_text("John 3:16", exact=True)).to_have_count(3)
        if shots:
            page.screenshot(path=shots / "bible.png")
        page.keyboard.press("Escape")
        page.keyboard.press("Escape")
        if shots:
            page.screenshot(path=shots / "desk.png")
        assert not errors, errors


def check(program: Path, data: Path, *, shots=None, hidden=False, language=None, kept=False):
    database = data / "library" / "efir.sqlite3"
    assert database.exists() == kept, f"Unexpected library state: {database}"
    arguments = f"--remote-debugging-port={DEBUG_PORT} --disable-features=CalculateNativeWinOcclusion"
    started = time.monotonic()
    with browser_arguments(arguments), Desk(program, hidden) as desk:
        address = desk.address()
        print(f"Server ready in {time.monotonic() - started:.1f} s at {address}")
        assert len(read(address, "/api/bible/translations")) == 4
        found = read(address, "/api/bible/search?" + urlencode(dict(q="God so loved the world")))
        assert any(row["reference"] == "John 3:16" for row in found), found
        try:
            check_page(address, shots, language)
        except Exception:
            if shots and not hidden:
                describe_failure(shots)
            raise
        print("Desk window, Bible search and English editions work")
        check_speech(address)

        second = desk.launch()
        assert kernel32.WaitForSingleObject(second.process, 15000) == 0, "A second start must only show the open desk"
        assert read(address, "/api/state"), "The first desk must keep running"
        port = int(address.rsplit(":", 1)[1])
        first = listener(port)
        desk.close_windows()
        # Whoever restarts the desk does not wait until the first one has saved the library.
        with Desk(program, hidden) as again:
            assert again.address() == address, "A start right after closing must open the desk at the same address"
            assert first not in parent_processes(), "Two servers are running"
            server = listener(port)
            again.close()
        wait_for(lambda: server not in parent_processes(), "The server is still running", 10)
        print("The second start, closing and an immediate restart work")
    with sqlite3.connect(database.as_uri() + "?mode=ro", uri=True) as library:
        assert library.execute("PRAGMA integrity_check").fetchone()[0] == "ok"
    print("PASS")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("folder", type=Path)
    parser.add_argument("--data", type=Path, help="data folder; portable copies use their own")
    parser.add_argument("--shots", type=Path)
    parser.add_argument("--language", choices=("en", "ru"))
    parser.add_argument("--kept", action="store_true", help="expect the library from an earlier run")
    parser.add_argument("--hidden", action="store_true")
    options = parser.parse_args()
    root = options.folder.resolve()
    if options.shots:
        options.shots.mkdir(parents=True, exist_ok=True)
    check(root / "EfirWorship.exe", (options.data or root / "data").resolve(), shots=options.shots and options.shots.resolve(),
          hidden=options.hidden, language=options.language, kept=options.kept)
