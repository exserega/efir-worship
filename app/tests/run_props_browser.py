"""Вкладка и редактор оверлеев с временной библиотекой и отдельными выходами."""

import argparse
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

from run_editor_browser import preview, send



def check(page, shots):
    api = page.request
    send(api, "publish", targets="program", slide_id="verse-1")
    for target in ("obs", "audience", "stage"):
        send(api, "screen", surface=target, value=True)
    outputs = {}
    for target in ("obs", "audience", "stage"):
        tab = page.context.new_page()
        tab.goto("/display/" + target)
        outputs[target] = tab
    page.add_init_script("""{
        const Socket = window.WebSocket
        window.WebSocket = class extends Socket {
            constructor(...args) {
                super(...args)
                if (new URL(args[0]).pathname === '/ws') window.feed = this
            }
        }
    }""")
    page.goto("/")
    page.bring_to_front()
    page.get_by_role("button", name="Ещё инструменты").click()
    page.locator(".dock-tabs").get_by_title("Оверлеи").click()
    panel = page.locator(".prop-panel")
    studio = panel.locator(".prop-studio")
    menu = panel.locator(".prop-menu")

    def btn(name):
        return panel.get_by_role("button", name=name, exact=True)

    def shot(name, target=panel):
        if shots:
            target.screenshot(path=shots / (name + ".png"))

    for width in (390, 1850):
        page.set_viewport_size({"width": width, "height": 970})
        expect(btn("Добавить оверлей")).to_be_visible()
        shot("blank-" + str(width))
        page.evaluate("window.feed.close()")
        expect(btn("Добавить оверлей")).to_be_disabled()
        expect(btn("Добавить оверлей")).to_be_enabled()
    png = page.locator(".prop-empty svg").screenshot(omit_background=True)
    btn("Добавить оверлей").click()
    studio.get_by_label("Название оверлея").fill("Логотип")
    btn("Изображение и видео").click()
    studio.locator("input[type=file]").set_input_files({"name":"logo.png","mimeType":"image/png","buffer":png})
    expect(studio.locator(".prop-object img")).to_have_count(1)
    btn("Текст").click()
    studio.locator("textarea").fill("Добро пожаловать")
    studio.get_by_label("Переход").select_option("fade")
    box = studio.locator(".stage-handle").last.bounding_box()
    page.mouse.move(box["x"]+12,box["y"]+12)
    page.mouse.down()
    page.mouse.move(box["x"]+50,box["y"]+85,steps=3)
    page.mouse.up()
    assert studio.locator(".stage-handle").last.bounding_box()["y"] > box["y"] + 15
    shot("studio", studio)
    page.set_viewport_size({"width":390,"height":844})
    assert studio.locator(".stage-artboard").bounding_box()["width"] > 240
    shot("studio-small", studio)
    page.set_viewport_size({"width":1850,"height":970})
    btn("Сохранить").click()
    tile = btn("Показать · Логотип")
    expect(tile).to_be_visible()
    expect(outputs["obs"].locator(".prop-show")).to_have_count(0)
    tile.click(button="right")
    shot("menu", menu)
    menu.get_by_role("button", name="Дублировать").click()
    expect(panel.locator(".prop-tile")).to_have_count(2)
    duplicate = panel.locator(".prop-tile").nth(1)
    duplicate.click(button="right")
    btn("Правка…").click()
    studio.get_by_label("Название оверлея").fill("Ведущий")
    btn("Зал").click()
    studio.locator(".stage-row").last.click()
    studio.locator("textarea").fill("Только в OBS")
    btn("Сохранить").click()
    tile.click()
    expect(btn("Снять · Логотип")).to_be_visible()
    btn("Показать · Ведущий").click()
    expect(outputs["obs"].locator(".prop-show")).to_have_count(2)
    expect(outputs["audience"].locator(".prop-show")).to_have_count(1)
    expect(outputs["stage"].locator(".prop-show")).to_have_count(0)
    send(api, "publish", targets="program", slide_id="chorus")
    expect(outputs["audience"].locator(".prop-object img")).to_have_count(1)
    shot("active")
    btn("Снять · Ведущий").click()
    expect(outputs["obs"].locator(".prop-show")).to_have_count(1)
    page.locator(".layer-clears").get_by_title("Снять все оверлеи").click()
    expect(outputs["audience"].locator(".prop-show")).to_have_count(0)
    assert api.get("/api/state").json()["program"]["base_id"] == "chorus"
    panel.get_by_title("Коллекции оверлеев").click()
    btn("Новая коллекция…").click()
    menu.locator("input").fill("Воскресенье")
    btn("Сохранить").click()
    expect(panel.locator(".prop-tile")).to_have_count(0)
    panel.get_by_title("Коллекции оверлеев").click()
    btn("Коллекция по умолчанию").click()
    tile.click(button="right")
    btn("Добавить в").click()
    btn("Воскресенье").click()
    expect(menu).to_have_count(0)
    panel.get_by_title("Коллекции оверлеев").click()
    btn("Воскресенье").click()
    expect(panel.locator(".prop-tile")).to_have_count(1)
    tile.click(button="right")
    btn("Автоочистка").click()
    menu.locator("input").fill("2")
    btn("Применить").click()
    expect(menu).to_have_count(0)
    tile.click()
    expect(outputs["obs"].locator(".prop-object img")).to_have_count(1)
    page.get_by_role("button", name="Ещё инструменты").click()
    page.locator(".dock-tabs").get_by_title("Сцена", exact=True).click()
    expect(outputs["obs"].locator(".prop-show")).to_have_count(0)
    assert not api.get("/api/state").json()["program"]["layers"]["props"]
    for tab in [page,*outputs.values()]:
        tab.goto("about:blank")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--dist", type=Path, required=True)
    parser.add_argument("--shots", type=Path)
    args = parser.parse_args()
    with preview(args.dist.resolve()) as url, sync_playwright() as pw:
        browser = pw.chromium.launch(channel="chrome")
        ctx = browser.new_context(base_url=url, viewport={"width":1440, "height":900})
        ctx.set_default_timeout(5000)
        errors = []
        ctx.on("weberror", lambda event: errors.append(str(event.error)))
        try:
            check(ctx.new_page(), args.shots)
            assert not errors, errors
        finally:
            ctx.close()
            browser.close()
    print("OK")
