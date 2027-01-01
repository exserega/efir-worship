"""Корзина библиотеки в Chrome на изолированном пульте."""
import argparse
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

from run_catalog_browser import capture, state
from run_editor_browser import preview, send
from run_media_menu import track_feeds
from browser_helpers import close_feeds
from run_service_guard import protect
from run_versions import fixture


def check(page, shots):
    api = page.request
    pid = fixture(api)
    path = "/api/presentations/trash"
    versions = "/api/presentations/" + pid + "/versions"
    live = state(api)
    page.add_init_script("localStorage.setItem('efir-show-library','true')")
    page.goto("/")
    rail = page.locator(".catalog-rail")
    rail.get_by_role("button", name="Песни", exact=True).click()
    song = rail.locator(".song-result").filter(has_text="Жаңа күн").first
    rows = rail.locator(".catalog-plan-items .catalog-row")
    dialog = page.locator(".trash-dialog")
    trigger = rail.get_by_role("button", name="Библиотека · Просмотр и корзина", exact=True)
    trash = rail.get_by_role("button", name="Корзина", exact=True)
    confirm = rail.get_by_role("button", name="В корзину", exact=True)

    def command(kind, **args):
        send(api, "library", operation=dict(kind=kind, **args))

    def close():
        page.keyboard.press("Escape")
        expect(dialog).to_have_count(0)
        expect(trigger).to_be_focused()

    rows.last.press("Delete")
    expect(rows).to_have_count(2)
    song.press("Delete")
    expect(confirm).to_be_disabled()
    page.keyboard.press("Escape")
    rows.last.press("Delete")
    expect(rows).to_have_count(1)
    assert not api.get(path).json()
    song.press("Delete")
    expect(confirm).to_be_enabled()
    capture(page, shots, "confirm")
    page.keyboard.press("Escape")
    command("create_folder", title="Песни на двух языках")
    folder = state(api)["library"]["folders"][0]["id"]
    command("move_presentation", presentation_id=pid, folder_id=folder)
    command("rename_presentation", id=pid, title="Жаңа күн · Новый день")
    expect(song).to_contain_text("Новый день")
    history = api.get(versions).json()
    song.click(button="right")
    rail.get_by_role("menuitem", name="Переместить в корзину…").click()
    confirm.click()
    expect(song).to_have_count(0)
    assert api.get(versions).status == 404
    for title in ("Новый день", "Молитва благодарности за всё, что мы получили в этом году · заключительное пение на двух языках"):
        command("duplicate_presentation", id=live["library"]["presentations"][0]["id"], title=title)
        command("delete_presentation", id=state(api)["library"]["presentations"][-1]["id"])
    rail.get_by_role("button", name="Материалы", exact=True).click()
    expect(trigger).to_be_visible()
    trigger.press("Enter")
    trash.press("Enter")
    expect(dialog.locator("li")).to_have_count(3)
    search = dialog.get_by_role("searchbox")
    expect(search).to_be_focused()
    restore = dialog.get_by_role("button", name="Вернуть «Жаңа күн · Новый день»")
    for w, h in [(3440,1440), (2560,1440), (1920,1080), (1536,864), (1366,768), (390,844)]:
        page.set_viewport_size(dict(width=w, height=h))
        assert dialog.evaluate("d => d.scrollWidth <= d.clientWidth + 1")
        capture(page, shots, f"trash-{w}")
    search.fill("нет совпадений")
    expect(dialog).to_contain_text("Совпадений нет")
    search.fill("ҮЙІМІЗГЕ")
    expect(dialog.locator("li")).to_have_count(1)
    expect(restore).to_be_in_viewport()
    page.set_viewport_size(dict(width=1920, height=1080))
    close()
    protect(page, True)
    trigger.click()
    trash.click()
    expect(restore).to_be_disabled()
    close()
    protect(page, False)
    page.route("**/api/presentations/trash", lambda route: route.abort(), times=1)
    trigger.click()
    trash.click()
    expect(dialog.get_by_role("alert")).to_be_visible()
    reload = dialog.get_by_role("button", name="Обновить корзину")
    reload.click()
    expect(restore).to_be_enabled()
    stale = api.get(path).json()[0]
    command("restore_presentation", entry=stale["entry"])
    expect(rail.locator(".catalog-plan-items")).to_be_visible()
    dialog.locator("li").first.get_by_role("button").click()
    expect(dialog.get_by_role("alert")).to_be_visible()
    reload.click()
    expect(dialog.locator("li")).to_have_count(2)
    search.fill("двух языках")
    expect(dialog.locator("li")).to_have_count(1)
    before = state(api)
    restore.press("Enter")
    expect(dialog.get_by_role("status")).to_contain_text("снова в библиотеке")
    expect(search).to_be_focused()
    close()
    rail.get_by_role("button", name="Песни", exact=True).click()
    expect(song).to_have_count(1)
    end = state(api)
    assert end["library"]["items"] == before["library"]["items"]
    assert end["plan"] == before["plan"] and end["program"] == live["program"]
    assert end["outputs"] == live["outputs"] and end["stages"] == live["stages"]
    assert api.get(versions).json() == history
    assert next(p for p in end["library"]["presentations"] if p["id"] == pid)["folder_id"] == folder
    command("restore_presentation", entry=api.get(path).json()[0]["entry"])
    rail.get_by_role("button", name="Материалы", exact=True).click()
    trigger.click()
    trash.click()
    expect(dialog).to_contain_text("Корзина пуста")
    capture(page, shots, "empty")
    close()
    close_feeds(page)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--dist", type=Path, required=True)
    parser.add_argument("--shots", type=Path)
    args = parser.parse_args()
    if args.shots:
        args.shots.mkdir(exist_ok=True, parents=True)
    with preview(args.dist.resolve()) as url, sync_playwright() as pw:
        browser = pw.chromium.launch(channel="chrome")
        page = browser.new_page(base_url=url, viewport=dict(width=1920, height=1080), reduced_motion="reduce")
        page.set_default_timeout(5000)
        track_feeds(page)
        errors = []
        page.on("pageerror", lambda error: errors.append(str(error)))
        try:
            check(page, args.shots)
            assert not errors, errors
        except Exception:
            capture(page, args.shots, "failure")
            raise
        finally:
            page.context.close()
            browser.close()
    print("Корзина, поиск, конфликт, режим служения, версии и выходы проверены.")
