"""Контекстное меню слева на временной базе. Firestore заменён файлом."""
import argparse
import os
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

from run_catalog_browser import populate, state, capture
from run_editor_browser import prepare, preview, send


def check(page, shots, width):
    rail = page.locator(".catalog-rail")
    menu = rail.locator("dialog.rail-popup[open]")
    rows = rail.locator(".catalog-plan-items .catalog-row")

    def btn(name):
        return rail.get_by_role("button", name=name, exact=True)

    def choose(name):
        menu.get_by_role("menuitem", name=name, exact=True).click()

    def right(target):
        target.click(button="right")
        expect(menu).to_be_visible()
        rect = menu.bounding_box()
        assert rect["x"] >= 0 and rect["x"]+rect["width"] <= width
        assert rect["y"] >= 0 and rect["y"]+rect["height"] <= page.viewport_size["height"]

    def done(label):
        menu.get_by_role("button", name=label, exact=True).click()
        expect(menu).to_have_count(0)

    def shot(name):
        capture(page, shots, f"{width}-{name}")

    page.add_init_script("localStorage.setItem('efir-show-library','true')")
    page.goto("/")
    rail.get_by_role("navigation", name="Источники").get_by_role("button", name="Песни", exact=True).click()
    page.locator(".catalog-track").first.wait_for()
    start = state(page.request)
    refresh = btn("Обновить Agape")
    expect(refresh).to_be_enabled()
    with page.expect_response("**/api/catalog/refresh") as response:
        refresh.click()
    assert response.value.ok
    expect(refresh).to_be_enabled()
    right(rail.locator(".song-plan-select"))
    expect(menu.get_by_role("menuitem",name="Удалить план…")).to_be_visible()
    page.keyboard.press("Escape")
    rail.get_by_label("Источник песен").select_option("agape")
    right(rail.locator(".song-result").first)
    choose("Создать местную копию…")
    menu.get_by_label("Название").fill("Моя песня")
    done("Создать")
    rail.get_by_label("Источник песен").select_option("local")
    saved = rail.locator(".song-result").filter(has_text="Моя песня")
    expect(saved).to_have_count(1)
    saved.press("Delete")
    done("В корзину")
    expect(saved).to_have_count(0)
    right(rows.nth(1))
    shot("position")
    choose("Убрать из плана")
    expect(rows).to_have_count(10)
    after = state(page.request)
    assert after["plan"] == start["plan"] and after["library"]["item_id"] == start["library"]["item_id"]
    assert after["library"]["items"] == start["library"]["items"][:1]+start["library"]["items"][2:]
    assert len(after["library"]["presentations"]) == len(start["library"]["presentations"])
    right(rows.first)
    shot("song")
    choose("Добавить в другой план…")
    done("Добавить")
    expect(rows).to_have_count(10)
    rows.first.press("Shift+F10")
    expect(menu).to_be_visible()
    page.keyboard.press("Escape")
    expect(rows.first).to_be_focused()
    rows.first.press("Control+d")
    menu.get_by_label("Название").fill("Копия для проверки")
    done("Создать")
    expect(rows.nth(1)).to_contain_text("Копия для проверки")
    rows.nth(1).press("F2")
    menu.get_by_label("Название").fill("Вечер")
    done("Сохранить")
    right(rows.nth(1))
    choose("Изменить размер…")
    menu.locator("select").select_option("custom")
    menu.get_by_label("Ширина, px").fill("1600")
    menu.get_by_label("Высота, px").fill("900")
    shot("resize")
    done("Сохранить")
    right(rows.nth(1))
    choose("Редактировать песню")
    expect(page.locator(".studio-editor .grid-card .studio-canvas")).to_have_count(2)
    page.get_by_role("button", name="Кадры", exact=True).click()
    expect(page.locator(".studio-editor .studio-canvas")).to_be_visible()
    assert state(page.request)["plan"][0]["style"]["composition"]["width"] == 1600
    page.get_by_role("button", name="К показу", exact=True).click()
    right(rows.nth(1))
    choose("Переместить в другой план…")
    done("Переместить")
    expect(rows).to_have_count(10)
    assert state(page.request)["library"]["plans"][1]["count"] == 2
    btn("Сет-листы").click()
    right(rail.locator(".song-result").first)
    shot("set")
    choose("Создать план для правки…")
    menu.get_by_label("Название").fill("Локальный план")
    done("Создать план")
    expect(rows).to_have_count(2)
    expect(rows.first).to_contain_text("Morning")
    expect(rows.last).to_contain_text("Свет дня")
    btn("Песни").click()
    rail.get_by_label("Источник песен").select_option("agape")
    right(rail.locator(".song-result").first)
    choose("Посмотреть текст")
    expect(rail.locator(".song-reader")).to_be_visible()
    btn("Закрыть").click()
    btn("Действия с плейлистом").click()
    btn("Удалить план…").click()
    done("Удалить")
    expect(rows).to_have_count(10)
    btn("Материалы").click()
    folders = rail.get_by_label("Папки презентаций").locator(".catalog-row")
    right(folders.first)
    choose("Переименовать папку…")
    menu.get_by_label("Название").fill("Проверка")
    done("Сохранить")
    folders.filter(has_text="Проверка").click()
    files = rail.locator(".catalog-file .catalog-row")
    right(files.first)
    choose("Переместить в корзину…")
    done("В корзину")
    right(folders.filter(has_text="Проверка"))
    choose("Удалить папку…")
    done("Удалить")
    expect(folders.filter(has_text="Проверка")).to_have_count(0)
    plans = rail.get_by_label("Планы служб").locator(".catalog-row")
    right(plans.nth(1))
    choose("Дублировать план…")
    done("Создать")
    expect(plans).to_have_count(8)
    plans.first.click()
    btn("Действия с плейлистом").click()
    btn("Классическая панель").click()
    right(rows.first)
    shot("classic")
    page.keyboard.press("Escape")
    end = state(page.request)
    assert end["outputs"] == start["outputs"] and end["program"] == start["program"]


if __name__ == "__main__":
    args = argparse.ArgumentParser()
    args.add_argument("--dist", type=Path, required=True)
    args.add_argument("--shots", type=Path)
    opts = args.parse_args()
    if opts.shots:
        opts.shots.mkdir(parents=True, exist_ok=True)
    os.environ.update(EFIR_AGAPE_FILE=str(Path(__file__).parent / "fixtures" / "agape.json"),
                      EFIR_AGAPE_PROJECT="example", EFIR_AGAPE_BRANCH="test")
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel="chrome")
        for w, h in [(1366,768),(1920,1080),(1536,864),(2560,1440),(3440,1440)]:
            with preview(opts.dist.resolve()) as address:
                page = browser.new_page(base_url=address, viewport=dict(width=w,height=h), reduced_motion="reduce")
                page.set_default_timeout(3500)
                errors = []
                page.on("pageerror", lambda e: errors.append(str(e)))
                prepare(page.request)
                original = state(page.request)
                send(page.request,"save_deck",presentation_id=original["library"]["presentation_id"],
                     before=original["plan"],slides=original["plan"][:2])
                populate(page.request)
                try:
                    check(page, opts.shots, w)
                    assert not errors, errors
                except Exception:
                    capture(page, opts.shots, f"{w}-failure")
                    raise
                finally:
                    page.context.close()
                print(w,"OK")
        browser.close()
