"""Проверка только на временной базе, с подменой распознавания и ProPresenter."""

import argparse
import json
import time
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

from run_editor_browser import preview, send


def verse(number, name="Первый"):
    return {"reference": f"Иоанна 3:{number}", "text": f"Текст {number} · {name}", "translation": name}


def suggest(ws, number):
    ws.send(json.dumps({"type": "transcript", "text": f"Иоанна, глава 3, стих {number}"}))
    ws.send(json.dumps({"type": "suggestions", "matches": [{
        "reference": f"Иоанна 3:{number}", "verses": [verse(number), verse(number, "Второй")],
        "evidence": "exact", "intent": "show",
    }]}))


def check_restored_verse(page, api):
    send(api, "overlay", targets="program", material={
        **verse(16), "title": "Иоанна 3:16", "reference": "Иоанна 3:16 · Первый", "kind": "scripture",
    })
    page.goto("/")
    page.locator("button[aria-controls='output-voice']").click()
    nav = page.locator(".verse-nav")
    expect(nav.get_by_label("Следующий стих")).to_be_enabled()
    page.evaluate("""() => {
        window.flashes = []
        new MutationObserver(records => {
            for (const r of records) for (const node of r.addedNodes) {
                if (node.matches?.('.speech-draft')) window.flashes.push(node.textContent)
            }
        }).observe(document.querySelector('#output-voice'), {childList:true, subtree:true})
    }""")

    def delayed_command(route):
        response = route.fetch()
        time.sleep(.3)  # WebSocket delivers the new program before HTTP acknowledges it.
        route.fulfill(response=response)

    page.route("**/api/commands", delayed_command)
    for label, target in (("Следующий стих", 17), ("Предыдущий стих", 16)):
        button = nav.get_by_label(label)
        button.click()
        expect(nav.locator(".verse-location strong")).to_have_text(f"Иоанна 3:{target}")
        expect(button).to_be_enabled()
        assert page.evaluate("window.flashes") == [], page.evaluate("window.flashes")
    page.unroute("**/api/commands", delayed_command)
    send(api, "dismiss", targets="program")


def check_silent_input(ctx, shots):
    """Через двадцать секунд без звука пульт говорит об этом и снова слушает, как только звук появился."""
    page = ctx.new_page()
    page.clock.install()
    page.add_init_script("localStorage.setItem('efir-voice-input','python')")
    sockets = []

    def mock_voice(ws):
        sockets.append(ws)
        ws.send(json.dumps({"type": "ready", "translations": ["Первый"]}))

    page.route_web_socket("**/ws/voice*", mock_voice)
    page.goto("/")
    page.locator("button[aria-controls='output-voice']").click()
    dock = page.locator("#output-voice")
    dock.get_by_role("button", name="Включить микрофон").click()
    expect(dock.get_by_text("Слушаю", exact=True)).to_be_visible()
    sockets[0].send(json.dumps({"type": "level", "dbfs": -70}))
    page.clock.fast_forward(15_000)
    expect(dock.get_by_text("Слушаю", exact=True)).to_be_visible()
    page.clock.fast_forward(6_000)
    expect(dock.get_by_text("Нет сигнала", exact=True)).to_be_visible()
    expect(dock.get_by_text("Проверьте вход и громкость", exact=True)).to_be_visible()
    expect(page.locator("button[aria-controls='output-voice']")).to_have_attribute("data-status", "attention")
    if shots:
        dock.screenshot(path=shots / "silent-input.png")
    sockets[0].send(json.dumps({"type": "level", "dbfs": -20}))
    expect(dock.get_by_text("Слушаю", exact=True)).to_be_visible()
    page.close()


def check(ctx, shots):
    page = ctx.new_page()
    api = ctx.request
    for name in ("Первый", "Второй"):
        response = api.post("/api/bible/import", data={
            "translation": name, "verses": [verse(n, name) for n in (15, 16, 17, 18)]
        })
        assert response.ok, response.text()
    send(api, "publish", targets="program", slide_id="welcome")
    page.add_init_script("localStorage.setItem('efir-voice-input','python')")
    sockets = []

    def mock_voice(ws):
        sockets.append(ws)
        ws.send(json.dumps({"type": "ready", "translations": ["Первый", "Второй"]}))

    page.route_web_socket("**/ws/voice*", mock_voice)
    page.add_init_script("""localStorage.setItem('efir-desk-layout', JSON.stringify({outputs: 520}))""")
    check_restored_verse(page, api)
    page.goto("/")
    nav = page.locator(".verse-nav")
    forward = nav.get_by_label("Следующий стих")
    back = nav.get_by_label("Предыдущий стих")
    link = nav.locator(".verse-location strong")
    versions = nav.get_by_label("Показать в другом переводе")

    def program():
        return api.get("/api/state").json()["program"]

    def shot(name):
        assert nav.evaluate("el => el.scrollWidth <= el.clientWidth + 1")
        if shots:
            nav.locator("..").screenshot(path=shots / (name + ".png"))

    page.locator("button[aria-controls='output-voice']").click()
    expect(nav).to_have_count(0)
    dock = page.locator("#output-voice")
    publish = dock.get_by_role("button", name="Показать стих")
    mic = dock.get_by_role("button", name="Включить микрофон")
    mic.click()
    expect(dock.get_by_text("Слушаю", exact=True)).to_be_visible()
    expect(publish).to_have_count(0)
    dock.get_by_label("Настройки распознавания").click()
    expect(dock.get_by_label("Искать в")).to_be_visible()
    dock.get_by_label("Настройки распознавания").click()
    quote = {
        "reference": "Иоанна 3:16", "verses": [verse(16), verse(16, "Второй")],
        "intent": "quote", "evidence": "quote",
        "quote_stats": {
            "Первый": {"matched": 5, "total": 5, "consecutive": 7, "exact": True},
            "Второй": {"matched": 4, "total": 5, "consecutive": 3, "exact": False},
        },
    }
    sockets[0].send(json.dumps({"type": "suggestions", "matches": [quote]}))
    expect(dock.locator(".speech-evidence")).to_have_text("Дословно · 7 слов подряд")
    dock.get_by_label("В предпросмотр · Второй").click()
    expect(dock.locator(".speech-evidence")).to_have_text("Похоже · 4 из 5 ключевых слов")
    for width in (520, 276):
        page.locator(".deck-desk").evaluate("(el, w) => el.style.setProperty('--outputs-width', w + 'px')", width)
        assert dock.evaluate("el => el.scrollWidth <= el.clientWidth + 1")
        expect(publish).to_be_in_viewport(ratio=1)
        if shots:
            dock.screenshot(path=shots / f"quote-{width}.png")
    page.locator(".deck-desk").evaluate("el => el.style.setProperty('--outputs-width','520px')")
    assert not program()["overlay"]
    dock.locator(".speech-close").click()
    expect(publish).to_have_count(0)
    passage = dict(verse(15), reference="Иоанна 3:15–17",
                   text="\n".join(verse(i)["text"] for i in (15, 16, 17)))
    sockets[0].send(json.dumps({"type": "suggestions", "matches": [{
        "reference": passage["reference"], "verses": [passage], "evidence": "exact", "intent": "show"
    }]}))
    expect(dock.get_by_role("button", name="Показать отрывок")).to_be_enabled()
    dock.locator(".passage-start").click()
    expect(dock.locator(".speech-verse")).to_have_text(verse(15)["text"])
    assert not program()["overlay"]
    publish.click()
    expect(link).to_have_text("Иоанна 3:15")
    expect(dock.locator(".speech-draft")).to_have_count(0)
    send(api, "dismiss", targets="program")
    expect(link).to_have_count(0)
    suggest(sockets[0], 16)
    dock.get_by_label("В предпросмотр · Второй").click()
    expect(dock.locator(".speech-verse")).to_have_text(verse(16, "Второй")["text"])
    dock.get_by_label("В предпросмотр · Первый").click()
    suggest(sockets[0], 17)
    expect(dock.locator(".speech-other")).to_contain_text("Иоанна 3:17")
    expect(dock.locator(".speech-verse")).to_have_text(verse(16)["text"])
    assert not program()["overlay"]
    publish.click()
    expect(forward).to_be_enabled()
    forward.click()
    expect(link).to_have_text("Иоанна 3:17")
    expect(forward).to_be_enabled()
    suggest(sockets[0], 16)
    dock.get_by_label("В предпросмотр · Первый").click()
    forward.click()
    expect(link).to_have_text("Иоанна 3:18")
    expect(versions).to_have_value("Первый")
    expect(forward).to_be_disabled()
    back.click()
    expect(link).to_have_text("Иоанна 3:17")
    versions.select_option(label="Второй")
    expect(versions).to_have_value("Второй")
    assert program()["overlay"]["text"] == verse(17, "Второй")["text"]
    expect(dock.get_by_label("Остановить микрофон")).to_be_visible()
    assert len(sockets) == 1
    for name, width in (("wide", 520), ("narrow", 276)):
        page.set_viewport_size({"width": 1440, "height": 825 if name == "narrow" else 900})
        page.locator(".deck-desk").evaluate("(el, w) => el.style.setProperty('--outputs-width', w + 'px')", width)
        assert dock.evaluate("el => el.scrollWidth <= el.clientWidth + 1")
        assert forward.bounding_box()["height"] >= 40
        assert back.bounding_box()["height"] >= 40
        assert publish.bounding_box()["height"] >= 44
        # Вертикальные вкладки занимают отдельную колонку слева от поиска.
        available = dock.bounding_box()["width"]
        assert publish.bounding_box()["width"] > max(140, (available - 20) * .66)
        assert dock.evaluate("el => el.clientWidth <= el.closest('.output-dock').clientWidth")
        expect(publish).to_be_in_viewport(ratio=1)
        text = dock.locator(".speech-verse")
        expect(text).to_be_in_viewport(ratio=1)
        assert text.evaluate("el => el.getBoundingClientRect().bottom <= el.nextElementSibling.getBoundingClientRect().top")
        if shots:
            page.locator(".output-tools").screenshot(path=shots / (name + ".png"))
    page.locator(".deck-desk").evaluate("el => el.style.setProperty('--outputs-width','520px')")
    page.set_viewport_size({"width": 1024, "height": 760})
    shot("compact")
    page.locator(".speech-close").click()
    expect(publish).to_have_count(0)
    assert program()["overlay"]["reference"].startswith("Иоанна 3:17")
    suggest(sockets[0], 15)
    expect(publish).to_be_enabled()
    dock.get_by_label("Настройки распознавания").click()
    dock.get_by_label("Искать в").select_option(label="Первый")
    expect(publish).to_have_count(0)
    assert program()["overlay"]["translation"] == "Второй"
    dock.get_by_label("Настройки распознавания").click()
    sockets[0].send(json.dumps({"type": "error", "message": "Нет сигнала"}))
    expect(dock.get_by_role("alert")).to_have_text("Нет сигнала")
    expect(mic).to_be_enabled()
    expect(forward).to_be_enabled()
    assert program()["overlay"]["text"] == verse(17, "Второй")["text"]
    nav.get_by_label("История стихов").click()
    nav.locator(".verse-recent").filter(has_text="3:16").first.click()
    expect(link).to_have_text("Иоанна 3:16")
    page.get_by_label("Снять слой «Стих»").click()
    expect(link).to_have_count(0)
    assert program()["base_id"] == "welcome" and not program()["overlay"]

    page.set_viewport_size({"width": 1440, "height": 900})
    def check_quote_panel(container):
        before = program()
        page.get_by_role("button", name="Включить микрофон").click()
        expect(page.get_by_role("button", name="Остановить микрофон")).to_be_enabled()
        page.get_by_text("Все переводы", exact=True).first.wait_for(state="attached")
        sockets[-1].send(json.dumps({"type": "suggestions", "matches": [quote]}))
        expect(container).to_contain_text("Дословно · 7 слов подряд")
        expect(container).to_contain_text("Похоже · 4 из 5 ключевых слов")
        assert container.evaluate("el => el.scrollWidth <= el.clientWidth+1")
        assert program() == before
        page.get_by_role("button", name="Остановить микрофон").click()

    page.goto("/scripture")
    check_quote_panel(page.locator(".voice-matches"))
    page.get_by_label("Ссылка или фраза").fill("Иоанна 3:16")
    page.get_by_label("Найти стих").click()
    page.locator(".verse-result").filter(has_text="Первый").click()
    page.get_by_text("Показать стих", exact=True).click()
    forward.click()
    expect(link).to_have_text("Иоанна 3:17")
    page.get_by_text("OBS", exact=True).click()
    expect(nav).to_have_count(0)
    page.get_by_text("Показать стих", exact=True).click()
    back.click()
    expect(link).to_have_text("Иоанна 3:16")
    assert api.get("/api/state").json()["scripture"]["translation"] == "Первый"
    assert program()["overlay"]["reference"] == "Иоанна 3:17"
    page.get_by_label("Текст стиха").fill("Свой текст")
    page.get_by_text("Показать стих", exact=True).click()
    expect(forward).to_be_disabled()
    page.add_init_script("""{
        const Socket = WebSocket
        window.WebSocket = class extends Socket {
            constructor(...args) {
                super(...args)
                if (new URL(args[0]).pathname === '/ws') window.feed = this
            }
        }
    }""")
    page.goto("/scripture/assistant")
    page.set_viewport_size({"width": 390, "height": 780})
    forward.click()
    expect(link).to_have_text("Иоанна 3:18")
    expect(back).to_be_enabled()
    shot("assistant")
    check_quote_panel(page.locator(".assistant-suggestions"))
    page.evaluate("window.feed.close()")
    expect(back).to_be_disabled(timeout=15000)
    expect(back).to_be_enabled(timeout=15000)

    requests = []

    def bridge(route):
        if route.request.method == "GET":
            return route.fulfill(json={"template": "ready", "port": 50001, "active": False, "version": "Mock"})
        requests.append(route.request.post_data_json)
        if len(requests) == 2:
            return route.fulfill(status=503, json={"detail": "Сбой показа"})
        route.fulfill(json={})

    page.route("**/api/propresenter**", bridge)
    page.goto("/scripture/assistant?port=50001")
    page.get_by_text("Найти стих вручную").click()
    page.get_by_label("Библейская ссылка").fill("Иоанна 3:16")
    page.get_by_text("Найти", exact=True).click()
    page.get_by_label("Показать Иоанна 3:16 · Первый").click()
    forward.click()
    expect(page.get_by_text("Сбой показа")).to_be_visible()
    expect(link).to_have_text("Иоанна 3:16")
    forward.click()
    expect(link).to_have_text("Иоанна 3:17")
    assert requests[1] == requests[2] == {"port": 50001, "verse": {
        "reference": "Иоанна 3:17", "text": verse(17)["text"]}}
    assert program()["overlay"]["reference"] == "Иоанна 3:18"
    page.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--dist", type=Path, required=True)
    parser.add_argument("--shots", type=Path)
    args = parser.parse_args()
    with preview(args.dist.resolve()) as url, sync_playwright() as pw:
        browser = pw.chromium.launch(channel="chrome")
        ctx = browser.new_context(base_url=url, viewport={"width": 1440, "height": 900})
        ctx.set_default_timeout(10000)
        errors = []
        ctx.on("weberror", lambda event: errors.append(str(event.error)))
        try:
            check_silent_input(ctx, args.shots)
            check(ctx, args.shots)
            assert not errors, errors
            print("OK: silent input, voice, program, OBS, assistant, history, translation, offline, mock ProPresenter")
        finally:
            ctx.close()
            browser.close()
