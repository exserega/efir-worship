"""Горячие клавиши после обычных щелчков. Только временная база."""
import argparse
import os
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

from run_catalog_browser import capture, state
from run_editor_browser import prepare, preview, send


def check_rail(page):
    page.goto("/")
    rail = page.locator(".catalog-source")
    press = page.keyboard.press
    hall = page.locator(".quick-outputs").get_by_role("button", name="Экран для зала")
    bible = page.locator(".bible-workspace")
    first, second, third = [s["id"] for s in state(page.request)["plan"][:3]]

    def shown(slide):
        expect(page.locator("#deck-slide-" + slide)).to_have_attribute("aria-current", "true")
        assert state(page.request)["program"]["base_id"] == slide

    def check_keys(target, song=False, letters=True):
        target.click()
        if song:
            expect(page.locator(".song-reader")).to_be_visible()
            press("Escape")
        expect(target).to_be_focused()
        press("ArrowRight")
        shown(second)
        target.focus()
        press("PageDown")
        shown(third)
        press("PageUp")
        shown(second)
        press("ArrowLeft")
        shown(first)
        for value, label in ((True, "Затемнён"), (False, "Включён")) if letters else ():
            target.focus()
            press("KeyB")
            expect(hall).to_have_attribute("aria-description", label)
            assert state(page.request)["outputs"]["audience"]["black"] == value
        target.focus()
        press("Control+k")
        expect(bible.locator(".search-form input")).to_be_focused()
        press("Control+k")
        expect(bible).to_have_count(0)

    shown(first)
    check_keys(rail.get_by_role("button", name="Материалы", exact=True))
    check_keys(rail.locator(".plan-node .catalog-row").first)
    check_keys(rail.get_by_role("button", name="Сет-листы", exact=True), letters=False)
    songs = rail.get_by_role("button", name="Песни", exact=True)
    check_keys(songs, letters=False)
    # Название набирают сразу после щелчка по вкладке. Оно попадает в поиск и не трогает экран зала.
    songs.click()
    page.keyboard.type("bfl")
    field = rail.get_by_role("searchbox")
    expect(field).to_be_focused()
    expect(field).to_have_value("bfl")
    expect(hall).to_have_attribute("aria-description", "Включён")
    shown(first)
    field.fill("")
    song = rail.locator(".song-result").first
    check_keys(song, song=True)
    reader = page.locator(".song-reader")
    # Пробел открывает песню, к которой вернулись стрелками, и ведёт показ после щелчка по ней.
    song.click()
    expect(reader).to_be_visible()
    page.get_by_role("dialog").get_by_role("button", name="Закрыть", exact=True).first.click()
    expect(reader).to_have_count(0)
    expect(song).to_be_focused()
    press("Space")
    shown(second)
    expect(reader).to_have_count(0)
    press("ArrowLeft")
    shown(first)
    press("ArrowDown")
    press("ArrowUp")
    expect(song).to_be_focused()
    press("Space")
    expect(reader).to_be_visible()
    shown(first)
    press("Escape")
    expect(reader).to_have_count(0)
    # Стрелка, которая никуда не ведёт, не возвращает пробел нажатой кнопке.
    media = page.locator(".operator-bar").get_by_role("button", name="Медиа", exact=True)
    shelf = media.get_attribute("aria-pressed")
    media.click()
    expect(media).not_to_have_attribute("aria-pressed", shelf)
    press("ArrowDown")
    press("Space")
    shown(second)
    expect(media).not_to_have_attribute("aria-pressed", shelf)
    media.click()
    press("ArrowLeft")
    shown(first)
    rail.locator(".song-result").first.focus()
    press("ArrowDown")
    expect(rail.locator(".song-result").nth(1)).to_be_focused()
    shown(first)


def check(page, shots):
    api = page.request
    prepare(api)
    check_rail(page)
    start = state(api)
    library = start["library"]
    plan = library["plan_id"]
    send(api, "library", operation=dict(kind="add_extra", plan_id=plan,
                                      extra=dict(kind="note", title="Проверить микрофоны")))
    page.goto("/")
    press = page.keyboard.press
    rail = page.locator(".catalog-rail")
    rows = rail.locator(".plan-rows .catalog-row")
    expect(rows).to_have_count(2)
    expect(rows.first.locator(".item-folder")).to_have_count(0)
    picker = rail.get_by_label("Текущий план", exact=True)
    picker.focus()
    if shots:
        rail.screenshot(path=shots / "picker.png")
    rows.first.click(button="right")
    menu = rail.locator(".rail-popup")
    expect(menu).to_be_visible()
    if shots:
        menu.screenshot(path=shots / "menu.png")
    press("Escape")
    rows.first.click()
    rows.last.click(modifiers=["Shift"])
    press("Control+c")
    press("Control+v")
    expect(rows).to_have_count(4)
    pasted = state(api)["library"]["items"]
    assert pasted[2]["presentation_id"] == pasted[0]["presentation_id"]
    assert pasted[3]["extra"] == pasted[1]["extra"] and len({r["id"] for r in pasted}) == 4
    press("Control+z")
    expect(rows).to_have_count(2)
    rows.last.click()
    expect(rows.last).to_have_attribute("aria-pressed","true")
    expect(rows.last).to_be_focused()
    press("Delete")
    expect(rows).to_have_count(1)
    press("Control+z")
    expect(rows).to_have_count(2)
    expect(rows.last).to_contain_text("Проверить микрофоны")
    assert state(api)["program"] == start["program"]
    assert state(api)["outputs"] == start["outputs"]

    tile = page.locator("#deck-slide-prayer")
    tile.click()
    expect(tile).to_have_attribute("aria-current","true")
    expect(tile).to_be_focused()
    actual = state(api)
    tiles = page.locator(".slide-tile[id]")
    length = len(actual["plan"])
    press("Control+c")
    press("Control+v")
    expect(tiles).to_have_count(length+1)
    press("Control+z")
    expect(tiles).to_have_count(length)
    expect(tile).to_be_focused()
    press("Delete")
    page.get_by_role("dialog").get_by_role("button",name="Удалить",exact=True).click()
    expect(tiles).to_have_count(length-1)
    press("Control+z")
    expect(tiles).to_have_count(length)
    assert state(api)["plan"] == actual["plan"]
    assert state(api)["program"] == actual["program"]
    assert state(api)["outputs"] == actual["outputs"]

    tile.click(button="right")
    page.get_by_role("menuitem",name="Редактировать слайд").click()
    current = page.locator(".grid-card[data-current=true]")
    blocks = current.locator(".grid-line")
    expect(blocks).to_have_count(2)
    blocks.last.click()
    press("Control+c")
    press("Control+v")
    expect(blocks).to_have_count(3)
    expect(blocks.last).to_be_focused()
    press("Delete")
    expect(blocks).to_have_count(2)
    press("Control+z")
    expect(blocks).to_have_count(3)
    press("Control+z")
    expect(blocks).to_have_count(2)
    current.locator(".grid-caption").click()
    press("Control+c")
    press("Control+v")
    expect(page.locator(".grid-card")).to_have_count(length+1)
    press("Control+z")
    expect(page.locator(".grid-card")).to_have_count(length)
    page.get_by_role("button",name="Кадры",exact=True).click()
    objects = page.locator(".canvas-object")
    objects.last.click()
    press("Control+c")
    press("Control+v")
    expect(objects).to_have_count(3)
    expect(objects.last).to_be_focused()
    press("Delete")
    expect(objects).to_have_count(2)
    press("Control+z")
    expect(objects).to_have_count(3)
    press("Control+z")
    expect(objects).to_have_count(2)
    assert state(api)["program"] == actual["program"]


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--dist", type=Path, required=True)
    parser.add_argument("--shots", type=Path)
    args = parser.parse_args()
    os.environ.update(EFIR_AGAPE_FILE=str(Path(__file__).parent / "fixtures" / "agape.json"),
                      EFIR_AGAPE_PROJECT="example", EFIR_AGAPE_BRANCH="test")
    with preview(args.dist.resolve()) as address, sync_playwright() as pw:
        browser = pw.chromium.launch(channel="chrome",ignore_default_args=["--hide-scrollbars"])
        page = browser.new_page(base_url=address, viewport={"width":1366,"height":768})
        page.set_default_timeout(4500)
        errors = []
        page.on("pageerror", lambda e: errors.append(str(e)))
        try:
            check(page, args.shots)
            assert not errors, errors
        except Exception:
            print(page.evaluate("document.activeElement.outerHTML.slice(0,220)"),errors)
            capture(page, args.shots,"failure")
            raise
        finally:
            browser.close()
    print("Клавиши плана, сетки, кадров и объектов проверены.")
