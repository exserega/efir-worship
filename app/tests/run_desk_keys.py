"""Горячие клавиши после обычных щелчков. Только временная база."""
import argparse
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

from run_catalog_browser import capture, state
from run_editor_browser import prepare, preview, send


def check(page, shots):
    api = page.request
    prepare(api)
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
