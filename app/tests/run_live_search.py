"""Живой поиск, клавиатура и голос, только на временном пульте."""
import argparse
import json
from pathlib import Path

from playwright.sync_api import expect, sync_playwright
from run_editor_browser import prepare, preview
from run_verse_browser import suggest


def check(page, shots):
    api = page.request
    names = ("Первый", "Второй")
    for name in names:
        verses = [dict(reference=f"Иоанна 3:{number}", translation=name, text=text)
                  for number, text in enumerate(["Новая жизнь", "Всё могу, всё переношу.",
                      "Ибо так возлюбил Бог мир, что отдал Сына Своего Единородного.",
                      "Бог возлюбил мир", "Текст 18"], 14)]
        response = api.post("/api/bible/import", data=dict(translation=name, verses=verses))
        assert response.ok, response.text()
    prepare(api)
    before = api.get("/api/state").json()
    sockets = []

    def ready(ws):
        sockets.append(ws)
        ws.send(json.dumps(dict(type="ready", translations=names)))

    page.add_init_script("localStorage.setItem('efir-voice-input','python')")
    page.route_web_socket("**/ws/voice*", ready)
    page.route("**/api/features", lambda route: route.fulfill(json=dict(meaning=True, web=False, ndi=False)))
    page.goto("/")
    dock = page.locator("#output-voice")
    tab = page.locator("button[aria-controls='output-voice']")
    text = dock.get_by_label("Место Писания или фраза")
    results = dock.locator(".verse-result")
    versions = dock.get_by_label("Перевод для ручного поиска")
    tab.click()
    text.fill("все, МОГУ!")
    expect(results).to_have_count(2)
    expect(results.first.locator("mark").first).to_have_text("Всё")
    expect(versions).to_have_value("")
    versions.select_option("Первый")
    expect(results).to_have_count(1)
    dock.get_by_role("button", name="Включить микрофон").click()
    expect(dock.get_by_text("Слушаю", exact=True)).to_be_visible()
    for width, height in ((1920, 1080), (1366, 768), (390, 844)):
        page.set_viewport_size(dict(width=width, height=height))
        text.fill("мир, возлю")
        expect(results).to_have_count(2)
        assert dock.evaluate("el => el.scrollWidth <= el.clientWidth + 1")
        dock.screenshot(path=shots / f"search-{width}.png")
        text.press("Escape")
        expect(results).to_have_count(0)
        text.fill("ин 3 16")
        expect(results).to_have_count(1)
        page.route("**/api/bible/search?*", lambda route: route.abort(), times=1)
        text.fill("ошибка связи")
        expect(dock).to_contain_text("Нет связи с сервером")
        dock.screenshot(path=shots / f"offline-{width}.png")
    page.set_viewport_size(dict(width=1920, height=1080))
    page.route("**/api/bible/search?*", lambda route: route.fulfill(json=[verses[1]]), times=1)
    text.fill("старый запрос")
    expect(results.first).to_contain_text("Всё могу")
    text.fill("Иоанна 3")
    expect(results).to_have_count(5)
    text.press("ArrowDown")
    expect(results.nth(1)).to_have_attribute("data-active", "true")
    suggest(sockets[-1], 18)
    expect(dock.locator(".speech-publish")).to_have_count(0)
    text.press("Enter")
    draft = dock.locator(".speech-verse")
    expect(draft).to_contain_text("Всё могу")
    suggest(sockets[-1], 17)
    expect(draft).to_contain_text("Всё могу")
    text.fill("Ин 3 16")
    text.press("Enter")
    expect(draft).to_contain_text("Ибо так")
    calls = []

    def semantic(route):
        calls.append(route.request.post_data_json)
        route.fulfill(json=[dict(verses=[dict(verses[0], translation="Первый")], reference="Иоанна 3:14")])

    page.route("**/api/bible/semantic", semantic)
    text.fill("всё с начала")
    expect(dock).to_contain_text("Совпадений нет")
    assert not calls
    dock.get_by_label("Поиск по смыслу вручную").click()
    expect(results.first).to_contain_text("Новая жизнь")
    assert calls == [dict(text="всё с начала", translation="Первый")]
    expect(draft).to_contain_text("Ибо так")
    results.first.click()
    expect(draft).to_contain_text("Новая жизнь")
    page.reload()
    tab.click()
    text.fill("ин 3 15")
    expect(versions).to_have_value("Первый")
    expect(results).to_have_count(1)
    assert api.get("/api/state").json() == before


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--dist", type=Path, required=True)
    parser.add_argument("--shots", type=Path, required=True)
    args = parser.parse_args()
    args.shots.mkdir(parents=True, exist_ok=True)
    with preview(args.dist.resolve()) as url, sync_playwright() as pw:
        browser = pw.chromium.launch(channel="chrome", args=["--mute-audio"])
        page = browser.new_page(base_url=url, viewport=dict(width=1920, height=1080), reduced_motion="reduce")
        page.set_default_timeout(5000)
        errors = []
        page.on("pageerror", lambda error: errors.append(str(error)))
        try:
            check(page, args.shots)
        finally:
            page.screenshot(path=args.shots / "last.png")
            browser.close()
        assert not errors, errors
        print("Живой поиск и сохранность кадра проверены.")
