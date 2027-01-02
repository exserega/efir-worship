"""Проверка окна настроек в Chrome на временном сервере."""

import argparse
from pathlib import Path
from urllib.parse import urljoin

from playwright.sync_api import expect, sync_playwright

from local_preview import preview
from run_catalog_browser import capture, state
from run_editor_browser import prepare, send
from run_media_menu import track_feeds
from browser_helpers import close_feeds
from run_screens_browser import HOST

PAGES = ("Общее", "Экраны", "Аудио", "Видеоввод", "Сеть")
VIEWPORTS = ((1920, 1080), (1366, 768), (390, 844))
COMMANDS = "**/api/commands"


def settings(page):
    return page.get_by_role("dialog", name="Настройки", exact=True)


def sections(dialog):
    return dialog.get_by_role("navigation", name="Разделы настроек")


def open_settings(page):
    page.keyboard.press("Control+,")
    dialog = settings(page)
    expect(dialog).to_be_visible()
    return dialog


def check_size(page, content, name):
    client_w, scroll_w, client_h, scroll_h = content.evaluate(
        "e => [e.clientWidth, e.scrollWidth, e.clientHeight, e.scrollHeight]"
    )
    assert scroll_w <= client_w + 1, (name, page.viewport_size, client_w, scroll_w)
    if page.viewport_size["height"] >= 1080:
        assert scroll_h <= client_h + 1, (name, page.viewport_size, client_h, scroll_h)


def check_pages(page, dialog, shots):
    for name in PAGES:
        button = sections(dialog).get_by_role("button", name=name, exact=True)
        button.click()
        expect(button).to_have_attribute("aria-current", "page")
        expect(dialog.get_by_role("heading", level=2, name=name, exact=True)).to_be_visible()
        check_size(page, dialog.locator(".pref-content"), name)
        capture(page, shots, "page-" + name)


def check_contrast(dialog):
    ratio = dialog.evaluate("""e => {
        const style = getComputedStyle(e)
        const canvas = document.createElement('canvas').getContext('2d')
        function luminance(property) {
            canvas.fillStyle = style.getPropertyValue(property).trim()
            canvas.fillRect(0, 0, 1, 1)
            const [r, g, b] = Array.from(canvas.getImageData(0, 0, 1, 1).data, value => {
                const s = value / 255
                return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
            })
            return 0.2126 * r + 0.7152 * g + 0.0722 * b
        }
        const values = [luminance('--muted'), luminance('--shell')]
        return (Math.max(...values) + 0.05) / (Math.min(...values) + 0.05)
    }""")
    assert ratio >= 4.5, f"Контраст приглушённого текста на фоне окна: {ratio:.2f}∶1"


def check_search_and_hint(page, dialog, shots):
    sections(dialog).get_by_role("button", name="Общее", exact=True).click()
    search = dialog.get_by_role("searchbox", name="Поиск настроек")
    hint = dialog.locator('[data-setting="logo.targets"]').get_by_role("button", name="Пояснение")
    tip = dialog.get_by_role("tooltip")
    search.press("Tab")
    hint.focus()
    expect(hint).to_be_focused()
    expect(tip).to_be_visible()
    assert hint.evaluate("e => e.matches(':focus-visible') && getComputedStyle(e).outlineStyle !== 'none'")
    expect(tip).to_be_in_viewport(ratio=1)
    assert tip.evaluate("""e => {
        const tip = e.getBoundingClientRect()
        const content = e.closest('.pref-content').getBoundingClientRect()
        return tip.left >= content.left && tip.right <= content.right &&
            tip.top >= content.top && tip.bottom <= content.bottom
    }"""), "Подсказка обрезана областью настроек"
    capture(page, shots, "general-hint")
    page.keyboard.press("Escape")
    expect(tip).to_be_hidden()
    expect(dialog).to_be_visible()
    expect(hint).to_be_focused()

    search.press("l")
    expect(search).to_have_value("l")
    assert state(page.request)["program"]["base"] is not None
    search.fill("порт")
    search.press("Enter")
    row = dialog.locator('[data-setting="network.propresenter"]')
    expect(row).to_have_attribute("data-found", "")
    expect(row.get_by_role("textbox")).to_be_focused()
    capture(page, shots, "network-search")


def check_logo(page, dialog, shots):
    from test_media import PNG

    api = page.request
    sections(dialog).get_by_role("button", name="Общее", exact=True).click()
    assert state(api)["preferences"]["logo_asset_id"] is None
    dialog.locator('[data-setting="logo.file"] input[type=file]').set_input_files(
        files=[dict(name="logo.png", mimeType="image/png", buffer=PNG)]
    )
    logo = dialog.get_by_role("img", name="Логотип", exact=True)
    expect(logo).to_be_visible()
    logo.evaluate("img => img.decode()")
    logo_id = state(api)["preferences"]["logo_asset_id"]
    assert logo_id
    before = state(api)["program"]
    assert before["base"] is not None and before["media"] is None
    capture(page, shots, "general-logo")
    page.keyboard.press("Escape")
    expect(dialog).to_be_hidden()

    with page.expect_response(COMMANDS) as result:
        page.keyboard.press("l")
    response = result.value
    assert response.ok and response.request.post_data_json["action"] == "clear_to_logo"
    after = state(api)
    assert after["program"]["base"] is None
    assert after["program"]["media"]["asset"]["id"] == logo_id
    assert after["outputs"]["audience"]["media"]["asset"]["id"] == logo_id


def check_obs_background(page, shots):
    """Фон зала не закрывает камеру в OBS, пока оператор сам этого не захочет."""
    api = page.request
    logo = state(api)["preferences"]["logo_asset_id"]
    send(api, "arm", value=True)
    send(api, "screen", surface="obs", value=True)
    send(api, "publish", targets="program", slide_id="welcome")
    send(api, "background", targets="program", asset_id=logo, fit="cover")
    obs = page.context.browser.new_page()
    track_feeds(obs)
    obs.goto(urljoin(page.url, "/display/obs"))
    expect(obs.locator(".viewer .lower-third")).to_be_visible()
    expect(obs.locator(".viewer .cue-stage")).to_have_count(0)
    dialog = open_settings(page)
    sections(dialog).get_by_role("button", name="Экраны", exact=True).click()
    switch = dialog.get_by_role("switch", name="Фон зала в OBS", exact=True)
    expect(switch).not_to_be_checked()
    switch.click()
    expect(switch).to_be_checked()
    expect(obs.locator(".viewer .cue-stage")).to_have_count(1)
    capture(page, shots, "page-screens-obs")
    switch.click()
    expect(obs.locator(".viewer .cue-stage")).to_have_count(0)
    send(api, "background", targets="program", asset_id=None)
    send(api, "screen", surface="obs", value=False)
    close_feeds(obs)
    obs.close()
    page.keyboard.press("Escape")
    expect(dialog).to_be_hidden()


def check_connection(page, shots):
    dialog = open_settings(page)
    startup = dialog.get_by_role("switch", name="Включать сцену", exact=True)
    checked = startup.is_checked()
    expect(startup).to_be_enabled()
    group = dialog.locator('.pref-group[aria-label="При запуске пульта"]')
    error = group.get_by_role("alert")
    retry = error.get_by_role("button", name="Повторить", exact=True)
    page.route(COMMANDS, lambda route: route.fulfill(status=503, json={"detail": "Нет связи"}))
    try:
        startup.click()
        expect(error).to_contain_text("Не удалось сохранить")
        assert startup.is_checked() == checked
        assert state(page.request)["preferences"]["startup_stage"] == checked
        capture(page, shots, "general-save-error")

        # «Повторить» внутри группы пересылает тот же неудавшийся набор изменений.
        # Активируем клавиатурой: наведение мыши на соседнюю строку при сдвиге
        # разметки может случайно раскрыть чужую подсказку «?».
        retry.focus()
        retry.press("Enter")
        expect(error).to_contain_text("Не удалось сохранить")
        assert startup.is_checked() == checked
        assert state(page.request)["preferences"]["startup_stage"] == checked
    finally:
        page.unroute(COMMANDS)
    retry.focus()
    retry.press("Enter")
    expect(error).to_have_count(0)
    if checked:
        expect(startup).not_to_be_checked()
    else:
        expect(startup).to_be_checked()
    assert state(page.request)["preferences"]["startup_stage"] != checked
    expect(dialog.get_by_text("Не удалось сохранить", exact=False)).to_have_count(0)

    page.evaluate("window.feed.close(1000)")
    alert = dialog.get_by_role("alert").filter(has_text="Нет связи с сервером")
    expect(alert).to_be_visible(timeout=2000)
    expect(startup).to_be_disabled()
    expect(alert).to_be_hidden()
    expect(startup).to_be_enabled()
    page.keyboard.press("Escape")
    expect(dialog).to_be_hidden()


def check_library(page, shots):
    rail = page.locator(".catalog-rail")
    folders = rail.get_by_label("Папки презентаций")
    before = state(page.request)

    def button(name):
        return rail.get_by_role("button", name=name, exact=True)

    def materials():
        sources = rail.get_by_role("navigation", name="Источники", include_hidden=True)
        sources.wait_for(state="attached")
        if rail.locator('.catalog-fold[aria-expanded="false"]').is_visible():
            rail.locator(".catalog-fold").click()
        sources.get_by_text("Материалы", exact=True).click()

    materials()
    expect(folders).to_have_count(0)
    button("Создать плейлист или папку").click()
    expect(button("Новый плейлист")).to_be_focused()
    expect(button("Папка библиотеки")).to_have_count(0)
    capture(page, shots, "plans-only")
    page.keyboard.press("Escape")
    button("Свернуть плейлисты").click()
    button("Развернуть плейлисты").click()
    button("Добавить материал").click()
    button("Из библиотеки").click()
    expect(folders).to_be_visible()
    expect(rail.locator(".catalog-file").first).to_be_visible()
    button("Закрыть папку").click()
    expect(folders).to_have_count(0)
    dialog = open_settings(page)
    search = dialog.get_by_role("searchbox", name="Поиск настроек")
    search.fill("библиотека")
    search.press("Enter")
    switch = dialog.get_by_role("switch", name="Показывать библиотеку", exact=True)
    expect(switch).to_be_focused()
    expect(switch).not_to_be_checked()
    switch.press("Space")
    expect(switch).to_be_checked()
    capture(page, shots, "library-setting")
    page.keyboard.press("Escape")
    expect(folders).to_be_visible()
    page.reload()
    materials()
    expect(folders).to_be_visible()
    button("Создать в библиотеке или плане").click()
    expect(button("Папка библиотеки")).to_be_visible()
    page.keyboard.press("Escape")
    open_settings(page)
    switch.click()
    page.keyboard.press("Escape")
    expect(folders).to_have_count(0)
    page.reload()
    materials()
    expect(folders).to_have_count(0)
    after = state(page.request)
    for key in ("library", "program", "plan", "stages", "outputs"):
        assert before[key] == after[key], key


def check_browser(page, shots):
    page.goto("/")
    header = page.locator(".topbar")
    expect(header.locator(".server-state")).to_have_attribute("data-connected", "true")
    expect(header.get_by_role("button", name="Настройки", exact=True)).to_have_count(0)
    header.get_by_role("button", name="Эфир", exact=True).click()
    menu = header.get_by_role("menu", name="Эфир", exact=True)
    expect(menu).to_be_visible()
    capture(page, shots, "app-menu")
    menu.get_by_role("menuitem", name="Настройки…", exact=True).click()
    dialog = settings(page)
    expect(dialog.get_by_role("heading", name="Общее", exact=True)).to_be_visible()
    page.keyboard.press("Escape")
    expect(dialog).to_be_hidden()
    check_library(page, shots)

    dialog = open_settings(page)
    check_contrast(dialog)
    check_pages(page, dialog, shots)
    check_search_and_hint(page, dialog, shots)
    check_logo(page, dialog, shots)
    check_obs_background(page, shots)
    check_connection(page, shots)


def check_host_screens(page, shots):
    page.add_init_script(HOST)
    page.goto("/")
    expect(page.locator(".topbar .server-state")).to_have_attribute("data-connected", "true")
    dialog = open_settings(page)
    sections(dialog).get_by_role("button", name="Экраны", exact=True).click()
    displays = dialog.locator(".embedded-screens")
    expect(displays.get_by_role("button", name="Монитор 2 · 2560×1440 · основной")).to_be_visible()
    check_size(page, dialog.locator(".pref-content"), "Экраны Windows")
    expect(displays.get_by_role("switch", name="Выход «Зал»", exact=True)).to_be_visible()
    expect(displays.get_by_role("button", name="Определить экраны", exact=True)).to_be_in_viewport(ratio=1)
    capture(page, shots, "page-screens-windows")


def run_page(browser, url, viewport, shots, check, prepare_page=False):
    page = browser.new_page(base_url=url, viewport=viewport, reduced_motion="reduce")
    page.set_default_timeout(5000)
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    track_feeds(page)
    try:
        if prepare_page:
            prepare(page.request)
            send(page.request, "edit", slide_id="prayer", section="Припев", material=dict(
                title="Воскресное собрание · Песня после общей молитвы", kind="song",
                text="Вторая длинная строка для проверки пульта в узком окне",
            ))
        check(page, shots)
        assert not errors, errors
    except Exception:
        capture(page, shots, f"failure-{check.__name__}")
        raise
    else:
        close_feeds(page)
    finally:
        page.context.close()


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--dist", type=Path, required=True)
    parser.add_argument("--shots", type=Path)
    args = parser.parse_args()
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel="chrome")
        try:
            for width, height in VIEWPORTS:
                shots = args.shots / str(width) if args.shots else None
                if shots:
                    shots.mkdir(exist_ok=True, parents=True)
                with preview(args.dist.resolve()) as url:
                    viewport = dict(width=width, height=height)
                    run_page(browser, url, viewport, shots, check_browser, prepare_page=True)
                    run_page(browser, url, viewport, shots, check_host_screens)
        finally:
            browser.close()
    print("Настройки: вход, страницы, поиск, подсказки, логотип и ошибка записи проверены.")


if __name__ == "__main__":
    main()
