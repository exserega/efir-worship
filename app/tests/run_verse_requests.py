"""Настоящий сокет и обработка подсказок, вместо микрофона подставлены сегменты."""

import argparse
import asyncio
import json
from pathlib import Path
from queue import Queue
from types import SimpleNamespace
from unittest.mock import Mock, patch

from playwright.sync_api import expect, sync_playwright

from run_editor_browser import preview, send


SYN = "Синодальный перевод"
NRT = "НРП 2023"


class Segments:
    def __init__(self):
        self.contexts = Queue()

    async def connect(self, socket):
        from backend.voice import session
        await socket.accept()
        self.loop = asyncio.get_running_loop()
        self.reader = asyncio.StreamReader()
        self.reader.feed_data(b'{"type":"ready"}\n')

        async def receive():
            data = await socket.receive()
            if data.get("text", "").startswith("{"):
                self.contexts.put(json.loads(data["text"]))
            return data

        proxy = SimpleNamespace(app=socket.app, query_params=socket.query_params,
                                receive=receive, send_json=socket.send_json)
        await session(proxy, SimpleNamespace(stdout=self.reader, stdin=Mock()))

    def say(self, text):
        line = json.dumps({"type": "segment", "heads": {"raw": text, "e2e": text}})
        self.loop.call_soon_threadsafe(self.reader.feed_data, line.encode() + b"\n")


def check(ctx, segments, shots):
    api = ctx.request
    for name in (SYN, NRT):
        verses = [{"reference": f"Иоанна 3:{n}", "text": f"{name} · стих {n}"} for n in (15, 16, 17)]
        assert api.post("/api/bible/import", data=dict(translation=name, verses=verses)).ok

    def program():
        return api.get("/api/state").json()["program"]

    page = ctx.new_page()
    page.add_init_script("localStorage.setItem('efir-voice-input','python')")
    page.goto("/")
    page.locator("button[aria-controls='output-voice']").click()
    dock = page.locator("#output-voice")
    dock.get_by_label("Включить микрофон").click()
    expect(dock.get_by_text("Слушаю", exact=True)).to_be_visible()
    assert segments.contexts.get(timeout=4)["active"] == ""
    segments.say("Следующий стих")
    expect(dock).to_contain_text("Сначала покажите стих")
    send(api, "overlay", targets="program", material=dict(
        kind="scripture", reference="Иоанна 3:16 · " + SYN, title="Иоанна 3:16",
        translation=SYN, text=SYN + " · стих 16"))
    before = program()
    expect(page.locator(".verse-location strong")).to_have_text("Иоанна 3:16")
    initial = segments.contexts.get(timeout=4)
    assert initial["active"] == "Иоанна 3:16" and initial["activeTranslation"] == SYN
    publish = dock.get_by_role("button", name="Показать стих", exact=True)
    text = dock.locator(".speech-verse")
    segments.say("Следующий стих")
    expect(text).to_have_text(SYN + " · стих 17")
    dock.get_by_label("Предпросмотр на мониторе").click()
    segments.say("Предыдущий стих")
    expect(dock.locator(".speech-other")).to_contain_text("Иоанна 3:15")
    expect(text).to_have_text(SYN + " · стих 17")
    dock.locator(".speech-close").click()
    expect(text).to_have_text(SYN + " · стих 15")
    segments.say("В новом русском переводе")
    expect(text).to_have_text(NRT + " · стих 16")
    expect(dock.locator(".speech-evidence")).to_have_text("Смена перевода")
    expect(dock.locator(".meaning-find")).to_have_count(0)
    assert program() == before
    for width in (520, 276):
        page.locator(".deck-desk").evaluate("(el,w) => el.style.setProperty('--outputs-width', w+'px')", width)
        assert dock.evaluate("el => el.scrollWidth <= el.clientWidth+1")
        expect(publish).to_be_in_viewport(ratio=1)
        if shots:
            dock.screenshot(path=shots / f"command-{width}.png")
    publish.click()
    expect(page.locator(".verse-nav select")).to_have_value(NRT)
    switched = segments.contexts.get(timeout=4)
    assert switched["context"] != initial["context"] and switched["activeTranslation"] == NRT
    assert program()["overlay"]["text"] == NRT + " · стих 16"
    expect(publish).to_have_count(0)
    segments.say("Давайте следующий стих")
    expect(text).to_have_text(NRT + " · стих 17")
    send(api, "dismiss", targets="program")
    expect(publish).to_have_count(0)
    assert not segments.contexts.get(timeout=4)["active"]
    segments.say("В синодальном переводе")
    expect(dock).to_contain_text("Сначала покажите стих")
    assert not program()["overlay"] and segments.contexts.empty()
    page.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--dist", type=Path, required=True)
    parser.add_argument("--shots", type=Path)
    args = parser.parse_args()
    segments = Segments()
    with preview(args.dist.resolve()) as url, patch("backend.main.voice_socket", segments.connect), sync_playwright() as pw:
        browser = pw.chromium.launch(channel="chrome")
        ctx = browser.new_context(base_url=url, viewport={"width": 1440, "height": 900})
        ctx.set_default_timeout(8000)
        errors = []
        ctx.on("weberror", lambda event: errors.append(str(event.error)))
        try:
            check(ctx, segments, args.shots)
            assert not errors, errors
            print("OK: команды, смена перевода, закрепление, сброс и сохранение программы")
        finally:
            ctx.close()
            browser.close()
