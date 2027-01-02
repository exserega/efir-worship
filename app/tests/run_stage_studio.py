"""Репетиция с независимыми окнами сцены без доступа к рабочему серверу."""
import argparse
from pathlib import Path
from uuid import uuid4

from playwright.sync_api import expect, sync_playwright
from run_editor_browser import preview, send


def check(page, shots):
    api = page.request
    send(api, "publish", targets="program", slide_id="verse-1")
    send(api, "screen", surface="audience", value=True)
    send(api, "screen", surface="stage", value=True)
    timer = str(uuid4())
    send(api, "save_timer", timer_id=timer, seconds=180, name="Песня",
         style={"offset": {"x": 100, "y": 90}, "size": 10, "background": True})
    original = api.get("/api/live/audience").json()
    page.goto("/")
    page.get_by_role("button", name="Ещё инструменты").click()
    page.locator(".dock-tabs").get_by_title("Сцена", exact=True).click()
    page.get_by_title("Добавить экран сцены", exact=True).click()
    page.get_by_label("Название экрана").fill("Вокал")
    page.get_by_text("Создать экран", exact=True).click()
    panel = page.locator(".stage-panel")
    panel.get_by_text("Включить экран", exact=True).click()
    panel.get_by_label("Таймер сцены").select_option(timer)
    expect(panel.get_by_label("Таймер сцены")).to_have_value(timer)
    screen = api.get("/api/state").json()["stages"][0]["id"]
    output = page.context.new_page()
    output.goto("/display/stage?screen=" + screen)
    main = page.context.new_page()
    main.goto("/display/stage")
    expect(output.locator(".output-countdown")).to_be_visible()
    expect(main.locator(".output-countdown")).to_have_count(0)
    page.bring_to_front()
    panel.get_by_title("Редактор макетов", exact=True).click()
    dialog = page.get_by_role("dialog", name="Редактор сценических макетов")
    expect(dialog).to_be_visible()
    expect(dialog.locator('footer [role="status"]')).to_have_text("Черновик")
    handle = dialog.locator(".stage-handle").nth(2)
    handle.click()
    box = handle.bounding_box()
    page.mouse.move(box["x"] + 20, box["y"] + 20)
    page.mouse.down()
    page.mouse.move(box["x"] + 20, box["y"] + 35, steps=4)
    page.mouse.up()
    assert handle.bounding_box()["y"] > box["y"] + 5
    corner = handle.locator('[data-edge="se"]').bounding_box()
    page.mouse.move(corner["x"] + 4, corner["y"] + 4)
    page.mouse.down()
    page.mouse.move(corner["x"] - 24, corner["y"] - 18, steps=4)
    page.mouse.up()
    assert handle.bounding_box()["width"] < box["width"] - 10
    page.keyboard.press("Control+z")
    assert abs(handle.bounding_box()["width"] - box["width"]) < 2
    page.keyboard.press("Control+z")
    dialog.get_by_label("Название макета").fill("Песня и время")
    for width, height in [(1440,900), (390,844)]:
        page.set_viewport_size({"width":width, "height":height})
        assert dialog.locator(".stage-artboard").bounding_box()["width"] > 240
        if shots:
            page.screenshot(path=shots / f"studio-{width}.png")
    page.set_viewport_size({"width":1440,"height":900})
    dialog.get_by_role("button", name="Сохранить", exact=True).click()
    expect(dialog.get_by_text("Сохранено · экраны без изменений")).to_be_visible()
    expect(output.locator(".stage-artboard")).to_have_count(0)
    dialog.get_by_text("Применить · Вокал", exact=True).click()
    expect(dialog).to_have_count(0)
    expect(output.locator("[data-source=timer]")).to_have_text("3:00")
    expect(output.locator(".output-countdown")).to_have_count(0)
    expect(output.locator("[data-source=current]")).to_contain_text("Ты ведёшь")
    expect(main.locator(".stage-artboard")).to_have_count(0)
    panel.get_by_role("button", name="Вокал", exact=True).click()
    expect(panel.get_by_label("Таймер сцены")).to_have_count(0)
    expect(panel.locator(".stage-mini")).to_have_count(2)
    if shots:
        panel.screenshot(path=shots / "screens.png")
    panel.get_by_role("button", name="Основная сцена", exact=True).click()
    panel.get_by_title("Редактор макетов", exact=True).click()
    dialog.get_by_title("Копировать макет").click()
    dialog.get_by_role("button",name="Надпись",exact=True).click()
    dialog.locator("textarea").fill("Только для ведущего")
    dialog.get_by_text("Сохранить и применить · Основная сцена", exact=True).click()
    expect(main.locator("[data-source=text]")).to_have_text("Только для ведущего")
    expect(output.locator("[data-source=text]")).to_have_count(0)
    send(api, "publish", targets="program", slide_id="verse-1")
    actual = api.get("/api/live/audience").json()
    assert actual == {**original, "revision":actual["revision"]}
    assert len(api.get("/api/state").json()["stage_templates"]) == 2
    for tab in (main, output, page):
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
