"""Проверка контура GigaAM с WAV вместо микрофона и имитацией ProPresenter."""

import argparse
from contextlib import contextmanager
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import os
from pathlib import Path
import socket
import subprocess
from tempfile import TemporaryDirectory
from threading import Thread
from time import monotonic, sleep
from urllib.request import Request, urlopen
import wave

from playwright.sync_api import expect, sync_playwright


APP = Path(__file__).resolve().parents[1]
SERVER_PYTHON = APP / ".venv" / ("Scripts/python.exe" if os.name == "nt" else "bin/python")
TRIGGER = "/v1/message/199359DF-46DE-4F81-A04B-28418E5E78C7/trigger"


@contextmanager
def mock_presenter():
    calls = []

    class Handler(BaseHTTPRequestHandler):
        def log_message(self, *args):
            pass

        def reply(self, data):
            body = json.dumps(data).encode()
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)

        def do_GET(self):
            if self.path == "/version":
                self.reply({"api_version": "v1", "host_description": "ProPresenter mock"})
            elif self.path == "/v1/messages":
                self.reply([{
                    "id": {"name": "Эфир — Писание", "uuid": TRIGGER.split("/")[3]},
                    "message": "{Scripture}\n{Reference}",
                }])
            elif self.path == TRIGGER.replace("/trigger", "/clear"):
                calls.append((self.path, None))
                self.reply({})
            else:
                self.send_error(404)

        def do_POST(self):
            calls.append((self.path, json.loads(self.rfile.read(int(self.headers["Content-Length"])))))
            if self.path == TRIGGER:
                self.reply({})
            else:
                self.send_error(404)

    with ThreadingHTTPServer(("127.0.0.1", 0), Handler) as server:
        thread = Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            yield server.server_port, calls
        finally:
            server.shutdown()
            thread.join()


def prepare_audio(path, clips):
    with wave.open(str(path), "wb") as target:
        target.setparams((1, 2, 16_000, 0, "NONE", ""))
        target.writeframes(bytes(32_000 * 9))
        for name in ("02.wav", "05.wav", "01.wav"):
            with wave.open(str(clips / name), "rb") as source:
                if (source.getnchannels(), source.getsampwidth(), source.getframerate()) != (1, 2, 16_000):
                    raise ValueError(f"Нужен WAV PCM mono 16-bit, 16 кГц: {name}")
                target.writeframes(source.readframes(source.getnframes()))
            target.writeframes(bytes(32_000 * 2))
        target.writeframes(bytes(32_000 * 8))


@contextmanager
def preview(scratch, dist):
    with socket.socket() as probe:
        probe.bind(("127.0.0.1", 0))
        port = probe.getsockname()[1]
    address = f"http://127.0.0.1:{port}"
    env = dict(os.environ, EFIR_DB_PATH=str(scratch / "e2e.sqlite3"), EFIR_FRONTEND_DIST=str(dist),
               EFIR_TRANSLATIONS_DIR=str(scratch / "translations"))
    with subprocess.Popen(
        [str(SERVER_PYTHON), "-m", "uvicorn", "backend.main:app", "--host", "127.0.0.1", "--port", str(port)],
        cwd=APP, env=env,
    ) as process:
        try:
            deadline = monotonic() + 10
            while True:
                if process.poll() is not None or monotonic() > deadline:
                    raise RuntimeError("Тестовый сервер не запустился")
                try:
                    with urlopen(address + "/api/state", timeout=1):
                        break
                except OSError:
                    sleep(0.1)
            fixture = APP / "tests" / "fixtures" / "voice-scripture.json"
            with urlopen(Request(
                address + "/api/bible/import", data=fixture.read_bytes(), headers={"Content-Type": "application/json"},
            ), timeout=5) as response:
                assert json.load(response) == {"count": 1}
            yield address
        finally:
            process.terminate()
            process.wait(timeout=10)


def check_browser(address, port, calls, audio):
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(channel="chrome", args=[
            "--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream",
            f"--use-file-for-fake-audio-capture={audio}%noloop",
        ])
        page = browser.new_page()
        page_errors = []
        suggestions = []

        def read_voice_frame(payload):
            event = json.loads(payload)
            if event.get("type") == "suggestions":
                suggestions.extend(item["reference"] for item in event["matches"])

        def watch_voice_socket(connection):
            if "/ws/voice" in connection.url:
                connection.on("framereceived", read_voice_frame)

        page.on("websocket", watch_voice_socket)
        page.on("pageerror", lambda error: page_errors.append(error))
        page.goto(address + "/scripture")
        page.get_by_role("button", name="ProPresenter", exact=True).click()
        page.get_by_label("Порт API").fill(str(port))
        page.get_by_role("button", name="Проверить связь").click()
        expect(page.get_by_text("Слой Писания готов")).to_be_visible()
        page.get_by_role("button", name="Включить микрофон").click()
        expect(page.get_by_text("Микрофон включён.", exact=False)).to_be_visible(timeout=40_000)
        choice = page.get_by_role("button", name="В предпросмотр · Проверочный стих")
        expect(choice).to_be_visible(timeout=25_000)
        reference = page.get_by_label("Ссылка", exact=True)
        expect(reference).to_have_value("")
        assert not calls
        choice.click()
        expect(reference).to_have_value("Бытие 1:1")
        assert not calls
        page.get_by_role("button", name="Показать стих").click()
        expect(page.get_by_text("ProPresenter принял команду показа.", exact=False)).to_be_visible()
        assert len(calls) == 1 and calls[0][0] == TRIGGER, calls
        assert calls[0][1][1] == {"name": "Reference", "text": {"text": "Бытие 1:1"}}, calls
        expect(page.get_by_text("Ссылка распознана.", exact=False)).to_be_visible(timeout=20_000)
        expect(page.get_by_text("Бытие 1:2", exact=True)).to_be_visible()
        expect(reference).to_have_value("Бытие 1:1")
        assert len(calls) == 1
        page.get_by_role("button", name="Остановить микрофон").click()
        expect(page.get_by_role("button", name="Включить микрофон")).to_be_enabled(timeout=12_000)
        assert suggestions == ["Бытие 1:1", "Бытие 1:2"], suggestions
        assert not page_errors, page_errors


def check_assistant(address, port, calls, audio):
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(channel="chrome", args=[
            "--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream",
            f"--use-file-for-fake-audio-capture={audio}%noloop",
        ])
        page = browser.new_page(viewport={"width": 410, "height": 535})
        observed = {"pcm": 0, "ack": 0, "transcript": 0}

        def watch_voice(connection):
            if "/ws/voice?" not in connection.url:
                return
            def received(payload):
                event = json.loads(payload)["type"]
                if event in observed:
                    observed[event] += 1
            def sent(payload):
                if isinstance(payload, bytes):
                    observed["pcm"] += 1
            connection.on("framereceived", received)
            connection.on("framesent", sent)

        page.on("websocket", watch_voice)
        page.goto(f"{address}/scripture/assistant?port={port}")
        expect(page.get_by_role("button", name="ProPresenter готов")).to_be_visible()
        page.get_by_role("button", name="Включить микрофон").click()
        expect(page.get_by_text("Слушаю", exact=True)).to_be_visible(timeout=45_000)
        suggestions = page.get_by_role("region", name="Предложения Писания")
        choice = suggestions.get_by_role("button", name="Показать Бытие 1:1 · Проверочный стих")
        try:
            expect(choice).to_be_enabled(timeout=30_000)
        except AssertionError:
            print(observed, flush=True)
            raise
        assert page.get_by_role("region", name="Расшифровка").locator("li").count() > 0
        assert not calls
        choice.click()
        expect(page.get_by_text("Бытие 1:1 отправлен в ProPresenter")).to_be_visible()
        assert calls == [(TRIGGER, [
            {"name": "Scripture", "text": {"text": "В начале сотворил Бог небо и землю."}},
            {"name": "Reference", "text": {"text": "Бытие 1:1"}},
        ])], calls
        page.get_by_role("button", name="Скрыть стих").click()
        expect(page.get_by_text("Слой Писания скрыт")).to_be_visible()
        assert calls[-1] == (TRIGGER.replace("/trigger", "/clear"), None)
        page.get_by_role("button", name="Остановить микрофон").click()
        expect(page.get_by_role("button", name="Включить микрофон")).to_be_visible(timeout=12_000)
        page.get_by_text("Найти стих вручную").click()
        page.get_by_label("Библейская ссылка").fill("Бытие 1:1")
        page.get_by_role("button", name="Найти", exact=True).click()
        lookup = page.locator(".assistant-lookup").get_by_role("button", name="Показать Бытие 1:1 · Проверочный стих")
        expect(lookup).to_be_enabled()
        lookup.click()
        expect(page.get_by_text("Бытие 1:1 отправлен в ProPresenter")).to_be_visible()
        assert len(calls) == 3 and calls[-1][0] == TRIGGER
        assert page.evaluate("document.documentElement.scrollWidth === innerWidth")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--dist", type=Path, required=True)
    parser.add_argument("--clips", type=Path, required=True)
    parser.add_argument("--assistant", action="store_true", help="Проверить компактное окно")
    args = parser.parse_args()
    with TemporaryDirectory(prefix="efir-voice-") as directory:
        scratch = Path(directory)
        audio = scratch / "microphone.wav"
        prepare_audio(audio, args.clips)
        with mock_presenter() as (port, calls), preview(scratch, args.dist.resolve()) as address:
            check = check_assistant if args.assistant else check_browser
            check(address, port, calls, audio)
    print("Голосовой сценарий прошёл проверку.")


if __name__ == "__main__":
    main()
