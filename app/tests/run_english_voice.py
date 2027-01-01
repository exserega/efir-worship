"""Offline English smoke test with Chrome's WAV microphone and an isolated desk."""
import argparse
import json
from pathlib import Path
from tempfile import TemporaryDirectory
import sys
import wave

from playwright.sync_api import expect, sync_playwright

from local_preview import preview

APP = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(APP))
from backend.bundled_translations import DIRECTORY, install
from backend.store import Store


def check(wav, dist):
    with TemporaryDirectory() as folder:
        path = Path(folder) / "demo.sqlite3"
        store = Store(path)
        try:
            install(store, DIRECTORY)
        finally:
            store.close()
        # Let the worker warm up before the first word. Flush the last phrase with silence.
        padded = Path(folder) / "microphone.wav"
        with wave.open(str(wav), "rb") as source, wave.open(str(padded), "wb") as out:
            assert source.getparams()[:3] == (1, 2, 16000)
            out.setparams(source.getparams())
            out.writeframes(bytes(32000 * 3))
            out.writeframes(source.readframes(source.getnframes()))
            out.writeframes(bytes(32000 * 3))

        with preview(dist, path) as url, sync_playwright() as pw:
            browser = pw.chromium.launch(channel="chrome", args=[
                "--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream",
                f"--use-file-for-fake-audio-capture={padded}%noloop", "--mute-audio",
            ])
            try:
                exercise(browser.new_page(base_url=url), url)
            finally:
                browser.close()


def exercise(page, url):
    events = []

    def watch(ws):
        if "/ws/voice?" in ws.url:
            ws.on("framereceived", lambda frame: events.append(json.loads(frame)))

    page.on("websocket", watch)
    page.goto(url + "/scripture/assistant")
    before = page.request.get("/api/state").json()["program"]
    page.get_by_text("Звуковой вход", exact=True).click()
    language = page.get_by_label("Язык речи")
    expect(language).to_have_value("ru")
    language.select_option("en")
    page.get_by_label("Источник").select_option("browser")
    page.get_by_role("button", name="Включить микрофон").click()
    expect(language).to_be_disabled()
    try:
        expect(page.locator(".assistant-choice strong")).to_have_text(["John 3:16"] * 3, timeout=30000)
        assert any(e["type"] == "transcript" and "john" in e["text"].lower() for e in events)
        assert any(e["type"] == "ack" for e in events)
        assert page.request.get("/api/state").json()["program"] == before
    except AssertionError:
        print([e for e in events if e["type"] in {"startup", "error", "transcript", "suggestions"}])
        raise
    page.get_by_role("button", name="Остановить микрофон").click()
    expect(language).to_be_enabled(timeout=12000)
    language.select_option("ru")
    expect(page.locator(".assistant-choice")).to_have_count(0)
    print("PASS: microphone, English worker, three translations, unchanged program and language reset")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("wav", type=Path, help="16 kHz mono PCM16 WAV saying John chapter three verse sixteen")
    parser.add_argument("--dist", type=Path, default=APP / "frontend/dist")
    args = parser.parse_args()
    check(args.wav, args.dist.resolve())
