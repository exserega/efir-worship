"""Раскладки пульта на временной базе с работающим отсчётом и тестовой дорожкой."""

import argparse
from pathlib import Path
from tempfile import TemporaryDirectory
import wave

from playwright.sync_api import expect, sync_playwright

from run_audio_drop import transfer
from run_catalog_browser import capture, populate, state
from run_editor_browser import prepare, preview


def choose(page, name):
    trigger = page.locator(".desk-menu-button")
    trigger.click()
    page.locator(".desk-menu").get_by_role("button", name=name, exact=True).click()
    expect(trigger).to_be_focused()
    expect(trigger).to_have_attribute("aria-description", name)


def playback(page):
    # Минута тишины. Любая замена элемента или перезапуск дорожки нарушит проверку.
    with TemporaryDirectory() as temp:
        path = Path(temp) / "Тестовая дорожка.wav"
        with wave.open(str(path), "wb") as stream:
            stream.setparams((1, 2, 16000, 0, "NONE", ""))
            stream.writeframes(bytes(16000 * 2 * 60))
        transfer(page, page.locator("#output-audio"), [path])
        page.locator(".audio-tracks button").first.click()
    player = page.locator("audio").first
    expect(player).to_have_js_property("paused", False)
    page.locator(".dock-tabs").get_by_title("Таймеры", exact=True).click()
    panel = page.locator(".timer-panel")
    add = panel.get_by_role("button", name="Добавить таймер", exact=True)
    add.click()
    panel.get_by_label("Название таймера").fill("Проповедь")
    add.click()
    panel.get_by_role("button", name="Старт", exact=True).click()
    expect(panel.get_by_role("button", name="Пауза", exact=True)).to_be_visible()
    return player.element_handle()


def check(page, shots):
    api = page.request
    page.add_init_script("""if (!localStorage.getItem('efir-desk-profiles-v1')) {
        localStorage.setItem('efir-catalog-view', 'catalog-classic')
        localStorage.setItem('efir-show-library', 'true')
        localStorage.setItem('efir-desk-layout', '{"library":381,"outputs":390,"media":211}')
        localStorage.setItem('efir-split-service-navigation', '243')
        localStorage.setItem('efir-split-output-preview', '400')
    }""")
    page.goto("/")
    rail = page.locator("#presentation-library")
    shelf = page.locator("#media-shelf")
    menu = page.locator(".desk-menu")
    trigger = page.locator(".desk-menu-button")
    library = page.locator(".divider-library")
    preview_size = page.locator(".divider-output-preview")
    expect(library).to_have_attribute("aria-valuenow", "381")
    expect(preview_size).to_have_attribute("aria-valuenow", "400")
    expect(page.locator(".divider-service-navigation")).to_have_attribute("aria-valuenow", "243")
    player = playback(page)
    rail.get_by_role("button", name="Создать в библиотеке или плане").click()
    rail.get_by_role("button", name="Папка библиотеки", exact=True).click()
    draft = rail.get_by_label("Название папки")
    draft.fill("Молитва и благословение детей")
    before = state(api)
    assert before["timers"][0]["ends_at_ms"]
    start = player.evaluate("p => p.currentTime")
    trigger.press("Enter")
    expect(menu.get_by_role("button", name="Обычная")).to_be_focused()
    page.keyboard.press("b")
    page.keyboard.press("ArrowDown")
    page.keyboard.press("Enter")
    expect(trigger).to_have_attribute("aria-description", "Подготовка")
    expect(trigger).to_be_focused()
    media_width = page.locator(".divider-media-navigation")
    media_width.press("ArrowRight")
    saved_width = media_width.get_attribute("aria-valuenow")
    choose(page, "Пение")
    expect(shelf).to_be_hidden()
    library.press("Shift+ArrowRight")
    preview_size.press("ArrowUp")
    size = library.get_attribute("aria-valuenow")
    monitor = preview_size.get_attribute("aria-valuenow")
    capture(page, shots, "singing")
    choose(page, "Проповедь")
    expect(shelf).to_be_hidden()
    expect(library).not_to_have_attribute("aria-valuenow", size)
    capture(page, shots, "sermon")
    choose(page, "Мультимедиа")
    expect(rail).to_be_hidden()
    expect(shelf).to_be_visible()
    page.locator(".divider-media").press("ArrowUp")
    height = page.locator(".divider-media").get_attribute("aria-valuenow")
    capture(page, shots, "media")
    choose(page, "Обычная")
    expect(library).to_have_attribute("aria-valuenow", "381")
    expect(preview_size).to_have_attribute("aria-valuenow", "400")
    expect(page.locator(".divider-media")).to_have_attribute("aria-valuenow", "211")
    expect(draft).to_have_value("Молитва и благословение детей")
    assert player.evaluate("p => p.isConnected && !p.paused && p.currentTime") > start
    after = state(api)
    for field in ("revision", "program", "outputs", "timers", "plan"):
        assert before[field] == after[field], field
    choose(page, "Подготовка")
    expect(media_width).to_have_attribute("aria-valuenow", saved_width)
    trigger.click()
    menu.get_by_label("Библиотека").uncheck()
    menu.get_by_label("Медиатека").uncheck()
    page.keyboard.press("Escape")
    expect(trigger).to_be_focused()
    expect(rail).to_be_hidden()
    expect(shelf).to_be_hidden()
    choose(page, "Пение")
    expect(draft).to_have_value("Молитва и благословение детей")
    rail.get_by_role("button", name="Отменить ввод").click()
    page.reload()
    expect(library).to_have_attribute("aria-valuenow", size)
    expect(preview_size).to_have_attribute("aria-valuenow", monitor)
    expect(shelf).to_be_hidden()
    choose(page, "Подготовка")
    expect(rail).to_be_hidden()
    expect(shelf).to_be_hidden()
    page.keyboard.press("Control+k")
    expect(page.locator(".bible-workspace .search-form input")).to_be_focused()
    expect(rail).to_be_hidden()
    page.keyboard.press("Control+k")
    choose(page, "Мультимедиа")
    expect(page.locator(".divider-media")).to_have_attribute("aria-valuenow", height)
    page.evaluate("""() => {
        window.write = Storage.prototype.setItem
        Storage.prototype.setItem = function(k,v) {
            if (k === 'efir-desk-profiles-v1') throw new Error('нет места')
            window.write.call(this,k,v)
        }
    }""")
    choose(page, "Обычная")
    trigger.click()
    expect(menu.get_by_role("status")).to_contain_text("Сохранить не удалось")
    page.evaluate("() => { Storage.prototype.setItem = window.write }")
    menu.get_by_label("Медиатека").uncheck()
    expect(menu.get_by_role("status")).not_to_contain_text("не удалось")
    page.keyboard.press("Escape")
    page.reload()
    expect(trigger).to_have_attribute("aria-description", "Обычная")
    expect(shelf).to_be_hidden()


def sizes(browser, url, shots):
    for width, height, scale in [(1920, 1080, 1), (2560, 1440, 1), (3440, 1440, 1),
                                 (1536, 864, 1.25), (1366, 768, 1), (920, 768, 1), (390, 844, 1)]:
        page = browser.new_page(base_url=url, viewport=dict(width=width, height=height),
                                device_scale_factor=scale, reduced_motion="reduce")
        page.goto("/")
        page.locator("#deck-slide-welcome").wait_for()
        page.locator(".desk-menu-button").click()
        dialog = page.locator(".desk-menu")
        expect(dialog).to_be_in_viewport(ratio=.99)
        assert dialog.evaluate("d => d.scrollWidth <= d.clientWidth")
        capture(page, shots, f"menu-{width}")
        page.keyboard.press("Escape")
        choose(page, "Мультимедиа")
        expect(page.locator(".output-dock")).to_be_visible()
        expect(page.locator(".catalog-rail")).to_be_hidden()
        choose(page, "Обычная")
        expect(page.locator(".catalog-rail")).to_be_visible()
        page.context.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--dist", type=Path, required=True)
    parser.add_argument("--shots", type=Path)
    args = parser.parse_args()
    if args.shots:
        args.shots.mkdir(exist_ok=True, parents=True)
    with preview(args.dist.resolve()) as url, sync_playwright() as pw:
        browser = pw.chromium.launch(channel="chrome", args=["--mute-audio"])
        page = browser.new_page(base_url=url, viewport=dict(width=1920, height=1080))
        errors = []
        page.on("pageerror", lambda error: errors.append(str(error)))
        prepare(page.request)
        populate(page.request)
        check(page, args.shots)
        assert not errors, errors
        page.context.close()
        sizes(browser, url, args.shots)
        browser.close()
    print("Раскладки, ввод, таймер, звук и сохранность программы проверены.")
