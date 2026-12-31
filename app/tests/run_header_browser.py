"""Геометрия верхней панели и навигация по песне на отдельном сервере."""

import argparse
from pathlib import Path

from playwright.sync_api import expect, sync_playwright
from run_editor_browser import preview, prepare, send
from run_screens_browser import HOST


def check_section_focus(page, shots):
    api = page.request
    style = api.get("/api/state").json()["plan"][0]["style"]
    style["section_color"] = "#4a657a"
    for number in range(7, 28):
        section = "Бридж" if number >= 9 else "Припев"
        send(api, "add", section=section,
             material=dict(title=f"Строка {number}", kind="song", style=style, text=f"Строка {number}\nВторая строка"))
    send(api, "add", section="Тег", material=dict(title="Вместе", kind="song", text="Вместе",
                                                  style={**style, "section_color": "#ffff00"}))
    before = api.get("/api/state").json()
    bridge = page.get_by_role("navigation", name="Разделы презентации").get_by_text("Бридж")
    tile = page.locator(".slide-tile").nth(8)
    for width, view in [(1920, "Сетка слайдов"), (1280, "Строки")]:
        page.set_viewport_size({"width": width, "height": 800})
        page.get_by_role("button", name=view, exact=True).click()
        if view == "Сетка слайдов":
            page.get_by_label("Размер миниатюр", exact=True).fill("415")
        bridge.click()
        expect(tile).to_be_focused()
        bars = page.locator(".slide-tile .tile-label")
        expect(bars).to_have_count(28)
        color_area = bars.locator(".tile-number") if view == "Сетка слайдов" else bars
        colors = color_area.evaluate_all("els => els.map(el => getComputedStyle(el).backgroundColor)")
        assert colors[6] == colors[7] != colors[8] == colors[26]
        assert colors[-1] not in ("rgb(255, 255, 0)", colors[8])
        top, bottom, stroke, glow = tile.evaluate("""el => {
            const viewport = el.closest('.deck-scroll').getBoundingClientRect()
            const rect = el.getBoundingClientRect()
            const style = getComputedStyle(el)
            return [rect.top - viewport.top, viewport.bottom - rect.bottom,
                    parseFloat(style.outlineWidth), style.boxShadow]
        }""")
        if shots:
            page.locator(".deck-panel").screenshot(path=shots / f"bridge-{width}.png")
        assert min(top, bottom) >= 7 and stroke >= 3 and glow != "none", (view, top, bottom, stroke, glow)
    after = api.get("/api/state").json()
    assert before["revision"] == after["revision"] and before["outputs"] == after["outputs"]
    assert after["plan"][-1]["style"]["section_color"] == "#ffff00"


def check(page, shots):
    page.goto("/")
    header = page.locator(".topbar")
    expect(header.locator(".workspace-switch, .operator-brand")).to_have_count(0)
    app = header.get_by_role("button", name="Эфир", exact=True)
    menu = header.get_by_role("menu", name="Эфир", exact=True)
    settings = menu.get_by_role("menuitem", name="Настройки…", exact=True)
    dialog = page.get_by_role("dialog", name="Настройки", exact=True)
    expect(app).to_be_visible()
    expect(header.locator(".server-state")).to_be_hidden()
    voice = header.get_by_role("button", name="Стих по речи", exact=True)
    translation = header.get_by_role("button", name="Перевод", exact=True)
    expect(voice).to_be_visible()
    expect(translation).to_be_visible()
    generation = page.request.get("/api/translation/status").json()["generation"]
    revision = page.request.get("/api/state").json()["revision"]
    expect(voice.locator("small")).to_be_hidden()
    expect(voice).to_have_attribute("aria-description", "Выключен")
    if shots:
        page.set_viewport_size({"width": 2560, "height": 1362})
        header.screenshot(path=shots / "idle.png")
    failures = []
    for width in (2560, 1480, 1479, 1440, 1366, 1300, 1299, 1200, 1199, 1100, 1099, 1024, 1021, 960, 959, 941, 940, 921, 881, 880,
                  761, 760, 701, 700, 681, 680, 611, 610, 541, 540, 390, 380, 379, 360, 320):
        page.set_viewport_size({"width": width, "height": 860})
        box = header.bounding_box()
        expect(header.get_by_role("button")).to_have_count(14)
        expect(header.get_by_role("button", name="Темы", exact=True)).to_be_visible()
        expect(header.get_by_role("button", name="Панели", exact=True)).to_be_visible()
        expect(header.get_by_role("button", name="По вокалу", exact=True)).to_be_visible()
        expect(app).to_be_visible()
        if width in (2560, 1366, 881, 390, 320):
            voice.click()
            expect(page.locator("#output-voice")).to_be_visible()
            expect(voice).to_have_attribute("aria-pressed", "true")
            expect(translation).to_have_attribute("aria-pressed", "false")
            translation.click()
            expect(page.locator("#output-translation")).to_be_visible()
            expect(page.locator("#output-voice")).to_be_hidden()
            expect(translation).to_have_attribute("aria-pressed", "true")
            expect(voice).to_have_attribute("aria-pressed", "false")
            if shots and width == 1366:
                page.screenshot(path=shots / "translation.png")
        sizes = header.evaluate("""header => {
            const buttons = [...header.querySelectorAll('button:not([role="menuitem"])')]
            const rects = buttons.map(b => b.getBoundingClientRect())
            if (window.innerWidth > 940) {
                const icons = buttons.slice(1).map(b => b.querySelector('svg').getBoundingClientRect())
                if (icons.some(r => r.width < 20 || Math.abs(r.top - icons[0].top) > 1 ||
                        r.bottom > rects[1].bottom - 14)) return [0, 'misaligned toolbar icons']
            }
            if (buttons[0].innerText.trim() !== 'Эфир' || rects[0].left > 16 ||
                buttons[1].innerText.trim() !== 'Поиск') return [0, 'application menu or search misplaced']
            if (rects.some((a,i) => rects.slice(i+1).some(b => b.left < a.right && b.right > a.left &&
                b.top < a.bottom && b.bottom > a.top))) return [0, 'overlap']
            return [header.scrollWidth, ...buttons.filter((b,i) => b.scrollWidth > b.clientWidth + 1 ||
                rects[i].right > window.innerWidth || rects[i].width < 30).map(b => b.innerText)]
        }""")
        if sizes[0] > width or len(sizes) > 1 or (width > 940 and box["height"] > 52) or (610 < width <= 940 and not 98 <= box["height"] <= 104):
            failures.append((width, sizes, box["height"]))
        if shots:
            header.screenshot(path=shots / f"bar-{width}.png")
    page.set_viewport_size({"width": 1366, "height": 768})
    header.get_by_role("button", name="Медиа").click()
    expect(header.get_by_role("button", name="Медиа")).to_have_attribute("aria-expanded", "false")
    app.press("ArrowDown")
    expect(settings).to_be_focused()
    page.keyboard.press("Escape")
    expect(menu).to_be_hidden()
    expect(app).to_be_focused()
    app.click()
    settings.click()
    expect(dialog).to_be_visible()
    expect(dialog.get_by_role("heading", name="Общее", exact=True)).to_be_visible()
    if shots:
        page.screenshot(path=shots / "general.png")
    page.keyboard.press("Escape")
    page.keyboard.press("Control+,")
    expect(dialog).to_be_visible()
    page.keyboard.press("Escape")
    assert page.request.get("/api/state").json()["revision"] == revision
    assert page.request.get("/api/translation/status").json()["generation"] == generation
    assert not failures, failures

    page.goto("/scripture")
    expect(app).to_have_count(0)
    expect(header.locator(".quick-outputs")).to_have_count(0)
    header.get_by_role("link", name="К пульту").click()
    expect(header.get_by_role("button", name="Поиск", exact=True)).to_be_visible()
    prepare(page.request)
    before = page.request.get("/api/state").json()
    grid = page.locator(".slide-deck")
    expect(grid.locator("#deck-slide-welcome")).to_have_attribute("aria-current", "true")
    page.get_by_role("button", name="Строки", exact=True).click()
    expect(grid.get_by_text("Первая строка")).to_be_visible()
    expect(grid.get_by_text("Вторая строка")).to_have_count(0)
    page.get_by_label("Дополнительные тексты").click()
    expect(grid.get_by_text("Вторая строка").first).to_be_visible()
    toggle = page.get_by_role("button", name="Показать разделы")
    expect(toggle).to_have_attribute("aria-expanded", "false")
    toggle.click()
    page.locator("#find-slide").fill("нет совпадений")
    expect(page.locator(".slide-empty")).to_be_visible()
    page.get_by_role("navigation", name="Разделы презентации").get_by_text("Припев").first.click()
    expect(grid.locator("#deck-slide-prayer")).to_be_focused()
    expect(grid.locator("#deck-slide-welcome")).to_have_attribute("aria-current", "true")
    page.get_by_label("Фильтр разделов").select_option("Куплет")
    expect(grid.locator("#deck-slide-prayer")).to_have_count(0)
    page.get_by_label("Фильтр разделов").select_option("")
    if shots:
        page.screenshot(path=shots / "lines.png")
    page.get_by_label("Сетка слайдов").click()
    expect(grid.locator("#deck-slide-welcome .song-box")).to_have_count(2)
    after = page.request.get("/api/state").json()
    assert before["revision"] == after["revision"] and before["outputs"] == after["outputs"]
    send(page.request, "screen", surface="obs", value=True)
    expect(header.get_by_role("button", name="OBS")).to_contain_text("Включён")
    expect(header.get_by_role("button", name="Экран для зала")).to_have_attribute("data-live", "false")
    for width in [1366, 1200, 1199, 1101, 1100, 1024, 1023, 941, 940, 881, 611, 610, 390, 320]:
        page.set_viewport_size({"width": width, "height": 860})
        assert header.evaluate("h => h.scrollWidth <= window.innerWidth"), width
        expect(header.get_by_role("button", name="OBS")).to_be_in_viewport()
    app.click()
    expect(settings).to_be_in_viewport()
    if shots:
        page.screenshot(path=shots / "menu-320.png")
    page.keyboard.press("Escape")
    page.reload()
    page.get_by_role("button", name="Строки", exact=True).click()
    expect(page.get_by_label("Дополнительные тексты")).to_have_attribute("aria-pressed", "true")
    if shots:
        for width in [2560, 1366, 1024, 390]:
            page.set_viewport_size({"width": width, "height": 860})
            page.screenshot(path=shots / f"song-{width}.png")
    send(page.request, "black", targets=["audience"], value=True)
    expect(header.get_by_role("button", name="Экран для зала")).to_contain_text("Затемнён")
    check_section_focus(page, shots)


def check_host(browser, address):
    page = browser.new_page(base_url=address)
    page.add_init_script(HOST)
    page.goto("/")
    header = page.locator(".topbar")
    expect(header.locator(".server-state")).to_have_attribute("data-connected", "true")
    expect(header.get_by_role("button", name="Эфир", exact=True)).to_have_count(0)
    page.evaluate("message('settings')")
    expect(page.get_by_role("dialog", name="Настройки", exact=True)).to_be_visible()
    page.keyboard.press("Escape")
    with page.expect_response("**/api/commands") as result:
        page.evaluate("message('clear_logo')")
    assert result.value.ok and result.value.request.post_data_json["action"] == "clear_to_logo"
    page.context.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--dist", type=Path, required=True)
    parser.add_argument("--shots", type=Path)
    args = parser.parse_args()
    with preview(args.dist.resolve()) as address, sync_playwright() as pw:
        browser = pw.chromium.launch(channel="chrome")
        page = browser.new_page(base_url=address)
        errors = []
        page.on("pageerror", lambda error: errors.append(str(error)))
        check(page, args.shots)
        check_host(browser, address)
        browser.close()
        assert not errors, errors
    print("Верхняя панель и переходы проверены.")
