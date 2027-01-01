"""Проверка режима служения на временном пульте, без подключения физических выходов."""

import argparse
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

from run_catalog_browser import capture, populate, state
from run_editor_browser import open_editor, prepare, preview, send
from run_media_menu import track_feeds
from browser_helpers import close_feeds
from run_screens_browser import HOST


def library(api):
    prepare(api)
    populate(api)
    current = state(api)["library"]
    send(api, "library", operation=dict(kind="create_presentation", title="Вне плана", add_to_plan=False))
    other = state(api)["library"]["presentation_id"]
    send(api, "save_deck", presentation_id=other, before=[], slides=[
        dict(id="outside", title="Вне плана", section="Припев", kind="song", text="Новый день над рекой"),
        dict(id="line-two", title="Вне плана", section="Припев", kind="song", text="Виден дальний берег"),
    ])
    send(api, "library", operation=dict(kind="open_presentation", presentation_id=current["presentation_id"],
                                        item_id=current["item_id"]))
    send(api, "screen", surface="stage", value=False)


def protect(page, value, shots=None):
    trigger = page.locator(".desk-menu-button")
    trigger.press("Enter")
    mode = page.get_by_role("checkbox", name="Режим служения")
    mode.press("Space")
    expect(mode).to_be_checked(checked=value)
    if shots:
        capture(page, shots, "service-" + str(page.viewport_size["width"]))
    page.keyboard.press("Escape")
    expect(trigger).to_be_focused()
    expect(trigger).to_have_text("Служение" if value else "Панели")


def exercise(page, shots):
    api = page.request
    track_feeds(page)
    page.add_init_script(HOST)
    requests = []
    page.on("request", lambda req: requests.append(req.post_data_json) if req.url.endswith("/api/commands") else None)
    page.goto("/")
    first = page.locator("#deck-slide-welcome")
    second = page.locator("#deck-slide-prayer")
    rows = page.locator(".catalog-plan-items .catalog-row")
    button = lambda name: page.get_by_role("button", name=name, exact=True)
    option = lambda name: page.get_by_role("menuitem", name=name, exact=True)
    hall = page.locator(".quick-outputs button").first
    expect(rows).to_have_count(11)
    before = state(api)
    assert before["armed"] and before["outputs"]["audience"]["enabled"]
    protect(page, True, shots)
    expect(hall).to_be_disabled()
    expect(hall).to_have_attribute("aria-pressed", "true")
    close_feeds(page)
    page.reload()
    expect(button("Служение")).to_be_visible()
    expect(hall).to_be_disabled()
    assert page.evaluate("commands.includes('service-mode:on')")
    for key in ("Control+1", "Control+2", "Control+Alt+1"):
        page.keyboard.press(key)
    expect(page.locator("#presentation-outputs")).to_contain_text("Выходы защищены")
    expect(page.locator(".screen-setup")).to_have_count(0)
    expect(page.locator(".destinations input:enabled")).to_have_count(0)
    for action in ("audience", "stage-output", "screens", "delete"):
        page.evaluate("name => message(name)", action)
    page.keyboard.press("Control+,")
    prefs = page.get_by_role("dialog", name="Настройки")
    prefs.get_by_text("Экраны", exact=True).first.click()
    expect(prefs).to_contain_text("Выходы защищены")
    page.keyboard.press("Escape")
    assert not page.evaluate("""commands.some(c => c.startsWith('stage-target:') ||
        (c.startsWith('displays:') && !['sync','stop-test'].includes(JSON.parse(c.slice(9)).action)))""")
    rows.last.press("Delete")
    expect(rows).to_have_count(11)
    rows.last.click(button="right")
    expect(option("Убрать из плана")).to_be_disabled()
    expect(option("Переместить в другой план…")).to_be_disabled()
    page.keyboard.press("Escape")
    for key in ("Delete", "Control+x"):
        second.press(key)
    expect(page.locator(".quick-slide")).to_have_count(0)
    first.click(button="right")
    expect(option("Удалить слайд…")).to_be_disabled()
    expect(option("Вырезать")).to_be_disabled()
    page.keyboard.press("Escape")
    open_editor(page)
    editor = page.locator(".studio-editor")
    expect(editor.locator('[data-surface="stage"] button').first).to_be_disabled()
    editor.locator("[data-slide]").first.press("Delete")
    expect(editor.get_by_role("button", name="Сохранить", exact=True)).to_be_disabled()
    button("К показу").click()
    assert requests == [], requests
    assert state(api)["revision"] == before["revision"]

    # Исправляем оригинал без изменения слайда в зале.
    first.click(button="right")
    option("Быстрое редактирование").click()
    quick = page.locator(".quick-slide")
    quick.locator(".canvas-entry").fill("Срочная правка")
    quick.get_by_role("button", name="Сохранить", exact=True).click()
    expect(quick).to_have_count(0)
    assert state(api)["plan"][0]["text"] == "Срочная правка"
    button("Подготовить следующий слайд").click()
    expect(second).to_have_attribute("aria-pressed", "true")
    page.locator(".catalog-source").get_by_role("button", name="Песни", exact=True).click()
    page.locator(".song-result").filter(has_text="Вне плана").first.click()
    button("Открыть в сетке").click()
    outside = page.locator("#deck-slide-outside")
    expect(outside).to_be_visible()
    expect(page.locator(".song-history")).to_be_visible()
    capture(page, shots, "outside")
    after = state(api)
    assert after["library"]["items"] == before["library"]["items"]
    assert after["outputs"] == before["outputs"] and after["program"] == before["program"]
    outside.click(button="right")
    option("Переразбить песню…").click()
    flow = page.locator(".reflow-dialog")
    expect(flow.get_by_role("alert")).to_contain_text("Разбивка удалит слайды")
    expect(flow.get_by_role("button", name="В черновик")).to_be_disabled()
    capture(page, shots, "protected-reflow")
    flow.get_by_role("button", name="Отмена").click()
    expect(editor).to_have_count(0)
    outside.click()
    expect(outside.locator(".on-output")).to_be_visible()
    live = state(api)
    assert live["program"]["base_id"] == "outside"
    page.keyboard.press("Alt+ArrowLeft")
    expect(second).to_have_attribute("aria-pressed", "true")
    returned = state(api)
    assert returned["library"]["item_id"] == before["library"]["item_id"]
    assert returned["program"] == live["program"] and returned["outputs"] == live["outputs"]
    capture(page, shots, "returned")
    second.focus()
    for key, field in [("b", "black"), ("f", "frozen")]:
        for value in [True, False]:
            expect(second).to_be_enabled()
            with page.expect_response("**/api/commands"):
                page.keyboard.press(key)
            assert state(api)["outputs"]["audience"][field] is value
    protect(page, False)
    expect(hall).to_be_enabled()
    page.keyboard.press("Control+Alt+1")
    expect(page.locator(".screen-setup")).to_be_visible()
    page.keyboard.press("Escape")
    second.press("Delete")
    expect(page.get_by_role("dialog", name="Удалить слайд?")).to_be_visible()
    page.keyboard.press("Escape")
    rows.last.press("Delete")
    expect(rows).to_have_count(10)


def sizes(browser, address, shots):
    for width, height, scale in [(2560, 1440, 1), (3440, 1440, 1), (1536, 864, 1.25),
                                 (1366, 768, 1), (941, 650, 1), (390, 844, 1)]:
        page = browser.new_page(base_url=address, viewport=dict(width=width, height=height),
                                device_scale_factor=scale, reduced_motion="reduce")
        track_feeds(page)
        page.goto("/")
        protect(page, True, shots)
        assert page.locator(".topbar").evaluate("h => h.scrollWidth <= innerWidth"), width
        page.locator(".desk-menu-button").click()
        expect(page.locator(".service-toggle")).to_be_in_viewport(ratio=.99)
        close_feeds(page)
        page.context.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--dist", type=Path, required=True)
    parser.add_argument("--shots", type=Path)
    args = parser.parse_args()
    if args.shots:
        args.shots.mkdir(exist_ok=True, parents=True)
    with preview(args.dist.resolve()) as url, sync_playwright() as pw:
        browser = pw.chromium.launch(channel="chrome")
        page = browser.new_page(base_url=url, viewport=dict(width=1920, height=1080))
        page.set_default_timeout(5000)
        errors = []
        page.on("pageerror", lambda error: errors.append(str(error)))
        library(page.request)
        try:
            exercise(page, args.shots)
            assert not errors, errors
        except Exception:
            capture(page, args.shots, "failure")
            raise
        close_feeds(page)
        page.context.close()
        sizes(browser, url, args.shots)
        browser.close()
    print("Защита, срочная правка, показ и возврат к прежнему слайду проверены.")
