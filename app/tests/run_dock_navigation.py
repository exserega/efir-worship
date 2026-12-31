"""Правая панель в Chrome, изолированные SQLite и сервер."""
import argparse
from pathlib import Path

from playwright.sync_api import expect, sync_playwright
from run_editor_browser import prepare, preview, send
from run_verse_browser import verse


def check(page, root):
    api = page.request
    read = lambda: api.get("/api/state").json()
    page.goto("/")
    dock = page.locator(".output-dock")
    tabs = dock.locator(".dock-tabs")
    caption = dock.locator(".monitor-caption")
    menu = dock.locator(".monitor-controls .dock-menu")
    trigger = dock.get_by_role("button", name="Режим и команды показа")
    tab = lambda name: tabs.get_by_role("button", name=name, exact=True)
    settings = page.get_by_role("dialog", name="Настроить панель")

    def shot(name):
        if root:
            dock.screenshot(path=root / (name + ".png"))

    expect(tab("Аудио")).to_be_visible()
    before = read()
    expect(tabs.get_by_role("button")).to_have_count(6)
    expect(tab("Устный перевод")).to_be_visible()
    expect(dock.locator(".monitor-actions")).to_be_hidden()
    assert dock.locator(".monitor-controls").bounding_box()["height"] <= 36
    dock.locator(".monitor-well").click(button="right")
    expect(menu).to_be_visible()
    expect(menu.get_by_role("button", name="Программа")).to_be_focused()
    shot("commands")
    page.keyboard.press("Escape")
    expect(trigger).to_be_focused()
    tab("Ещё инструменты").press("Enter")
    expect(tab("Сцена")).to_be_visible()
    shot("more")
    page.keyboard.press("End")
    page.keyboard.press("Enter")
    expect(settings).to_be_visible()
    settings.get_by_label("Сцена", exact=True).check()
    settings.get_by_label("Сообщение", exact=True).uncheck()
    if root:
        page.screenshot(path=root / "settings.png")
    settings.get_by_text("Сохранить", exact=True).click()
    page.reload()
    expect(tab("Сцена")).to_be_visible()
    message = dock.locator('.layer-clears [aria-label*="Сообщение"]')
    expect(message).to_be_hidden()
    assert read()["revision"] == before["revision"]
    send(api, "show_note", layer="message", text="Начало собрания")
    expect(message).to_be_visible()
    message.click()
    expect(message).to_be_hidden()
    before = read()
    tab("Сцена").click(button="right")
    settings.get_by_text("По умолчанию").click()
    settings.get_by_text("Сохранить", exact=True).click()
    expect(tab("Сцена")).to_be_hidden()
    tab("Тексты").click()
    words = page.get_by_label("Слова песни", exact=True)
    expect(words).to_be_focused()
    words.fill("Первая строка")
    expect(page.locator("#output-songs .song-matches button").first).to_be_visible()
    shot("songs")
    tab("Писание").click()
    search = dock.get_by_label("Место Писания или фраза")
    expect(search).to_be_focused()
    search.fill("Иоанна 3:16")
    expect(dock.locator(".verse-result")).to_be_visible()
    search.press("Enter")
    expect(caption).to_contain_text("Предпросмотр")
    expect(dock.locator(".speech-verse")).to_contain_text("Текст 16")
    shot("scripture")
    after = read()
    for key in ("revision", "program", "outputs"):
        assert before[key] == after[key], key

    tab("Таймеры").click()
    add = dock.get_by_role("button", name="Добавить таймер")
    add.click()
    dock.get_by_label("Название таймера").fill("До начала служения")
    add.click()
    dock.get_by_role("button", name="Старт", exact=True).click()
    tab("Аудио").click()
    counter = tabs.locator("time")
    expect(counter).to_be_visible()
    expect(counter).not_to_have_text(counter.inner_text(), timeout=3000)
    shot("countdown")
    trigger.focus()
    page.keyboard.press("KeyF")
    recover = dock.get_by_role("button", name="Снять удержание")
    expect(recover).to_be_visible()
    page.keyboard.press("KeyB")
    expect(recover).to_be_hidden()
    shot("black")
    dock.get_by_role("button", name="Снять затемнение").click()
    recover.click()
    expect(dock.locator(".monitor-warning")).to_be_hidden()
    send(api, "screen", surface="stage", value=True)
    send(api, "black", targets=["stage"], value=True)
    expect(dock.locator(".monitor-warning")).to_have_text("Затемнение части выходов")
    expect(dock.locator(".monitor-warning button")).to_have_count(0)


def sizes(browser, url, root):
    for width, height in [(1920, 1080), (1366, 768), (390, 844), (1536, 864), (2560, 1440), (3440, 1440)]:
        page = browser.new_page(base_url=url, viewport=dict(width=width, height=height), reduced_motion="reduce")
        page.goto("/")
        dock = page.locator(".output-dock")
        tabs = dock.locator(".dock-tabs")
        expect(tabs).to_be_visible()
        page.evaluate("document.fonts.ready")
        if root:
            page.screenshot(path=root / f"desk-{width}.png")
            dock.screenshot(path=root / f"panel-{width}.png")
        assert tabs.evaluate("e => e.scrollWidth <= e.clientWidth + 1")
        if width == 1920:
            page.get_by_role("separator", name="Ширина панели выхода").press("Home")
            expect(page.get_by_role("separator", name="Ширина панели выхода")).to_have_attribute("aria-valuenow", "266")
            assert tabs.evaluate("e => e.scrollWidth <= e.clientWidth + 1")
            if root:
                dock.screenshot(path=root / "minimum.png")
        page.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--dist", type=Path, required=True)
    parser.add_argument("--shots", type=Path)
    args = parser.parse_args()
    if args.shots:
        args.shots.mkdir(parents=True, exist_ok=True)
    with preview(args.dist.resolve()) as url, sync_playwright() as pw:
        browser = pw.chromium.launch(channel="chrome")
        page = browser.new_page(base_url=url, viewport=dict(width=1920, height=1080), reduced_motion="reduce")
        page.set_default_timeout(5000)
        errors = []
        page.on("pageerror", lambda error: errors.append(str(error)))
        response = page.request.post("/api/bible/import", data={"translation": "Первый", "verses": [verse(16)]})
        assert response.ok, response.text()
        prepare(page.request)
        sizes(browser, url, args.shots)
        check(page, args.shots)
        browser.close()
        assert not errors, errors
    print("Панель, меню, поиск и независимость программы проверены.")
