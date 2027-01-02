"""Поиск по последней фразе, без микрофона и реальных выходов."""

import argparse
import json
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

from run_editor_browser import preview
from run_verse_browser import verse


PHRASE = "Из любви к людям Бог пожертвовал единственным сыном ради их вечной жизни"


def check(context, width, shots):
    page = context.new_page()
    page.add_init_script("localStorage.setItem('efir-voice-input','python')")
    sockets = []

    def voice(socket):
        sockets.append(socket)
        socket.send(json.dumps({"type": "ready", "translations": ["Первый", "Второй"]}))

    page.route_web_socket("**/ws/voice*", voice)
    page.route("**/api/features", lambda route: route.fulfill(json=dict(meaning=True, web=False, ndi=False)))
    page.goto("/")
    page.locator("button[aria-controls='output-voice']").click()
    page.locator(".deck-desk").evaluate("(el,w) => el.style.setProperty('--outputs-width', w+'px')", width)
    dock = page.locator("#output-voice")
    dock.get_by_label("Включить микрофон").click()
    expect(dock.get_by_text("Слушаю", exact=True)).to_be_visible()
    find = dock.get_by_role("button", name="Найти по смыслу")
    expect(find).to_have_count(0)
    before = context.request.get("/api/state").json()

    def transcript(text):
        sockets[0].send(json.dumps({"type": "transcript", "text": text}))

    transcript(PHRASE)
    delayed = []
    page.route("**/api/bible/semantic", lambda route: delayed.append(route))
    find.click()
    expect(dock.get_by_text("Ищу…")).to_be_visible()
    transcript("Новая фраза о другом месте")
    expect(dock.locator(".speech-heard")).to_have_attribute("title", "Новая фраза о другом месте")
    assert delayed[0].request.post_data_json == dict(text=PHRASE, translation=None)
    choices = []
    for i in range(16, 19):
        variants = [dict(verse(i, name), text=f"{name} · {i} · " + PHRASE) for name in ("Первый", "Второй")]
        choices.append(dict(reference=verse(i)["reference"], evidence="semantic", intent="quote", verses=variants))
    delayed.pop().fulfill(json=choices)
    hits = dock.locator(".meaning-hit")
    expect(hits).to_have_count(3)
    expect(dock.locator(".meaning-snapshot")).to_contain_text(PHRASE)
    expect(dock.locator(".meaning-query span")).to_have_text("Новая фраза о другом месте")
    assert dock.evaluate("el => el.scrollWidth <= el.clientWidth + 1")
    if shots:
        dock.screenshot(path=shots / f"meaning-{width}.png")
    hits.first.click()
    expect(dock.locator(".speech-evidence")).to_have_text("По смыслу · проверьте")
    dock.get_by_label("В предпросмотр · Второй").click()
    expect(dock.locator(".speech-verse")).to_have_text(choices[0]["verses"][1]["text"])
    expect(dock.get_by_text("Показать стих", exact=True)).to_be_enabled()
    expect(dock.get_by_text("Слушаю", exact=True)).to_be_visible()
    dock.locator(".speech-close").click()
    dock.get_by_label("Настройки распознавания").click()
    dock.get_by_label("Искать в").select_option("Второй")
    dock.get_by_label("Настройки распознавания").click()
    page.unroute("**/api/bible/semantic")

    def empty(route):
        assert route.request.post_data_json == dict(text="Новая фраза о другом месте", translation="Второй")
        route.fulfill(json=[])

    page.route("**/api/bible/semantic", empty)
    find.click()
    expect(dock.get_by_text("Подходящих стихов нет.", exact=False)).to_be_visible()
    page.unroute("**/api/bible/semantic")
    page.route("**/api/bible/semantic", lambda route: route.abort())
    find.click()
    expect(dock.locator(".meaning [role=alert]")).to_contain_text("Нет связи")
    dock.get_by_label("Закрыть поиск по смыслу").click()
    expect(dock.locator(".meaning [role=alert]")).to_have_count(0)
    assert context.request.get("/api/state").json() == before
    page.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--dist", type=Path, required=True)
    parser.add_argument("--shots", type=Path)
    args = parser.parse_args()
    with preview(args.dist.resolve()) as url, sync_playwright() as pw:
        browser = pw.chromium.launch(channel="chrome")
        ctx = browser.new_context(base_url=url, viewport={"width": 1440, "height": 900})
        errors = []
        ctx.on("weberror", lambda event: errors.append(str(event.error)))
        api = ctx.request
        endpoint = "/api/bible/semantic"
        assert api.post(endpoint, data={"text": " "}).status == 422
        assert api.post(endpoint, data={"text": PHRASE}).status == 503
        assert api.post(endpoint, data={"text": PHRASE}, headers={"Origin": "https://example.org"}).status == 403
        assert api.post("/api/bible/import", data={"translation": "Первый", "verses": [verse(16)]}).ok
        exact = api.post(endpoint, data={"text": "Иоанна 3:16"}).json()
        assert exact[0]["verses"] == [verse(16)] and exact[0]["evidence"] == "exact"
        for width in (520, 276):
            check(ctx, width, args.shots)
        assert not errors, errors
        print("OK: адрес, два размера, предпросмотр, перевод, пустая выдача и обрыв связи")
        ctx.close()
        browser.close()
