"""Версии песни на временной базе. Экраны сравниваем по снимкам сервера."""
import argparse
from copy import deepcopy
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

from run_catalog_browser import capture, state
from run_editor_browser import preview, send
from run_media_menu import track_feeds
from browser_helpers import close_feeds


def fixture(api):
    def library(kind, **params):
        send(api, "library", operation=dict(kind=kind, **params))

    library("create_presentation", title="Жаңа күн", add_to_plan=True)
    pid = state(api)["library"]["presentation_id"]
    box = dict(x=30, y=75, width=1860, height=195, font="Arial", size=82, color="#ffffff")
    pair = dict(box, y=350, size=63, text="Утро приходит в наш дом")
    layout = dict(width=1920, height=720, primary=box, additional=[pair])
    first = dict(id="verse", kind="song", title="Начало", text="Үйімізге таң келеді", section="Куплет 1",
                 style=dict(theme="black", composition=layout))
    second = dict(first, id="chorus", title="Припев", text="Біз бірге ән айтамыз", section="Припев")
    send(api, "save_deck", presentation_id=pid, before=[], slides=[first, second])
    library("insert_presentation", plan_id=state(api)["library"]["plan_id"], presentation_id=pid)
    send(api, "arm", value=True)
    send(api, "screen", surface="audience", value=True)
    send(api, "screen", surface="stage", value=True)
    send(api, "publish", targets="program", slide_id="verse")
    return pid


def check(page, shots):
    api = page.request
    pid = fixture(api)
    fetch = lambda: api.get("/api/presentations/" + pid + "/versions").json()
    page.goto("/")
    page.locator(".catalog-source").get_by_role("button", name="Песни", exact=True).click()
    target = page.locator(".song-result").filter(has_text="Жаңа күн").first
    dialog = page.locator(".version-dialog")
    button = lambda name: dialog.get_by_role("button", name=name, exact=True)

    def open_menu(row):
        row.press("Shift+F10")
        page.get_by_role("menuitem", name="История изменений", exact=True).click()
        expect(dialog.locator("nav")).to_be_visible()

    def close():
        page.keyboard.press("Escape")
        expect(dialog).to_have_count(0)

    open_menu(target)
    expect(dialog).to_contain_text("Предыдущих версий пока нет")
    expect(button("Восстановить…")).to_be_disabled()
    capture(page, shots, "initial")
    close()
    expect(target).to_be_focused()
    page.route("**/api/presentations/*/versions*", lambda route: route.abort(), times=1)
    target.press("Shift+F10")
    page.get_by_role("menuitem", name="История изменений", exact=True).click()
    expect(dialog.get_by_role("alert")).to_be_visible()
    button("Обновить историю").click()
    expect(dialog.locator("nav button")).to_have_count(1)
    close()
    before = state(api)
    # Обычное сохранение через быстрый редактор, никаких дополнительных запросов на описание.
    page.locator("#deck-slide-verse").click(button="right")
    page.get_by_role("menuitem", name="Быстрое редактирование").click()
    quick = page.locator(".quick-slide")
    quick.locator(".canvas-entry").fill("Жаңа таң келеді")
    quick.get_by_role("button", name="Сохранить", exact=True).click()
    expect(quick).to_have_count(0)
    assert "Текст" in fetch()["versions"][0]["summary"]
    send(api, "library", operation=dict(kind="rename_presentation", id=pid, title="Жаңа күн · Новый день"))
    old = state(api)["plan"]
    updated = deepcopy(old)
    updated[0]["style"]["composition"]["additional"][0]["text"] = "Новый день приходит в наш дом"
    updated[0]["style"]["composition"]["primary"]["size"] = 94
    send(api, "save_deck", presentation_id=pid, before=old, slides=updated)
    current = state(api)
    assert current["program"] == before["program"] and current["outputs"] == before["outputs"]
    open_menu(target)
    expect(dialog.locator("nav button")).to_have_count(4)
    for label in ("Название", "Перевод / текст 2", "Шрифт"):
        expect(dialog.locator("nav")).to_contain_text(label)
    expect(dialog.locator(".version-pages")).to_contain_text("Новый день приходит")
    for width, height in [(1920, 1080), (1366, 768), (390, 844)]:
        page.set_viewport_size(dict(width=width, height=height))
        assert dialog.evaluate("e => e.scrollWidth <= e.clientWidth+1 && e.scrollHeight <= e.clientHeight+1")
        expect(button("Восстановить…")).to_be_in_viewport()
        capture(page, shots, f"versions-{width}")
    page.set_viewport_size(dict(width=1920, height=1080))
    dialog.locator("nav button").first.press("ArrowDown")
    expect(dialog.locator("nav button").nth(1)).to_be_focused()
    button("Что изменилось").click()
    expect(dialog).to_contain_text("Изменилось только название")
    dialog.locator("nav button").last.click()
    expect(dialog.locator(".version-pages")).to_contain_text("Үйімізге таң келеді")
    assert state(api)["revision"] == current["revision"]
    button("Сохранить копию…").click()
    dialog.get_by_label("Название копии").fill("Для репетиции")
    button("Создать копию").click()
    expect(dialog).to_contain_text("В библиотеке создана копия")
    copied = state(api)
    assert copied["plan"] == current["plan"] and copied["library"]["items"] == current["library"]["items"]
    assert copied["library"]["presentations"][-1]["title"] == "Для репетиции"
    button("Восстановить…").click()
    expect(button("Отмена")).to_be_focused()
    page.keyboard.press("Escape")
    expect(button("Восстановить…")).to_be_visible()
    send(api, "library", operation=dict(kind="rename_presentation", id=pid, title="Версия второго оператора"))
    expect(page.locator(".catalog-plan-items")).to_contain_text("Версия второго оператора")
    button("Восстановить…").click()
    button("Да, восстановить").click()
    expect(dialog.get_by_role("alert")).to_contain_text("История изменилась")
    assert state(api)["title"] == "Версия второго оператора"
    button("Обновить историю").click()
    expect(dialog.locator("nav button")).to_have_count(5)
    dialog.locator("nav button").last.click()
    expect(dialog.locator(".version-pages")).to_contain_text("Үйімізге таң келеді")
    button("Восстановить…").click()
    button("Да, восстановить").click()
    expect(dialog.locator("nav")).to_contain_text("Возврат к № 1")
    result = state(api)
    assert result["title"] == before["title"] and result["plan"] == before["plan"]
    assert result["library"]["items"] == before["library"]["items"]
    assert result["program"] == before["program"] and result["outputs"] == before["outputs"]
    capture(page, shots, "restored")
    close()
    page.locator(".desk-menu-button").click()
    page.get_by_role("checkbox", name="Режим служения").check()
    page.keyboard.press("Escape")
    open_menu(page.locator(".catalog-plan-items .catalog-row").last)
    dialog.locator("nav button").nth(1).click()
    expect(dialog.locator(".version-columns")).to_contain_text("Выбранная")
    expect(button("Сохранить копию…")).to_be_enabled()
    expect(button("Восстановить…")).to_be_disabled()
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
    print("История, подписи, копия, конфликт, восстановление и программа проверены.")
