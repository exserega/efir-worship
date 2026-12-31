"""Браузерная проверка редактора на своём сервере с временной базой."""

import argparse
from pathlib import Path
import sys
from uuid import uuid4

from playwright.sync_api import expect, sync_playwright
from local_preview import preview

from editor_checks import check_effects, check_inline, check_lost_response, check_ordinary_slide
from editor_frames import check_frames
from editor_flow import check_flow
from editor_grid import check_grid
from editor_outputs import check_editor_outputs
from editor_adaptive import check_adaptive
from editor_similar import check_similar
from editor_lines import check_lines
from editor_format import check_format
from editor_finish import check_finish
from editor_song import check_song
from editor_workflow import check_workflow


def send(api, action, **params):
    state = api.get("/api/state").json()
    response = api.post("/api/commands", data={
        "id": str(uuid4()), "epoch": state["epoch"], "revision": state["revision"], "action": action, **params,
    })
    assert response.ok, response.text()
    return response.json()


def prepare(api):
    box = dict(x=48, y=40, width=1824, height=150, sizing="wrap", line_height=2.5, font="Arial", size=60, color="#ffffff")
    other = {**box, "y": 360, "font": "Montserrat-Regular", "text": "Вторая строка"}
    layout = dict(width=1920, height=720, primary=box, additional=[other])
    song = dict(title="Песня", kind="song", text="Первая строка", style=dict(composition=layout))
    send(api, "edit", slide_id="welcome", section="Куплет", material=song)
    send(api, "edit", slide_id="prayer", section="Припев", material={**song, "text": "Не заменять"})
    send(api, "arm", value=True)
    send(api, "screen", surface="audience", value=True)
    send(api, "publish", targets="program", slide_id="welcome")


def open_editor(page):
    page.locator("#deck-slide-welcome").click(button="right")
    page.get_by_role("menuitem", name="Редактировать слайд").click()
    page.locator(".studio-canvas").first.wait_for()
    if page.locator(".grid-track").count():
        page.get_by_role("button", name="Кадры", exact=True).click()


def drag(page, target, dx, dy):
    rect = target.bounding_box()
    x, y = rect["x"] + rect["width"] / 2, rect["y"] + rect["height"] / 2
    page.mouse.move(x, y)
    page.mouse.down()
    page.mouse.move(x + dx, y + dy, steps=4)
    page.mouse.up()


def geometry(block):
    return block.evaluate("""n => [n.style.left, n.style.top, n.style.width, n.style.height,
                                     n.style.fontSize, n.style.fontFamily]""")


def check_workspace(page, button, canvas):
    page.set_viewport_size({"width": 1366, "height": 768})
    button("Расположение").click()
    panel = page.locator(".studio-fields")
    expect(panel).to_be_visible()
    assert panel.evaluate("n => n.scrollHeight <= n.clientHeight && n.scrollWidth <= n.clientWidth")
    expect(page.locator(".ruler, .cursor-position, [aria-label='Ввод на холсте']")).to_have_count(0)
    first, second = button("Текст 1 на холсте"), button("Текст 2 на холсте")
    second.click(modifiers=["Shift"])
    expect(page.locator(".selection-inspector")).to_be_visible()
    initial = [item.bounding_box() for item in (first, second)]
    drag(page, first, 12, 20)
    for item, before in zip((first, second), initial):
        after = item.bounding_box()
        assert abs(after["x"] - before["x"] - 12) < 1 and abs(after["y"] - before["y"] - 20) < 1
    page.keyboard.press("Control+z")
    assert [item.bounding_box() for item in (first, second)] == initial
    button("Добавить текст").click()
    expect(canvas.locator(".canvas-entry")).to_be_focused()
    assert page.evaluate("getSelection().toString()") == "Новый текст"
    page.keyboard.press("Escape")
    area = canvas.bounding_box()
    page.mouse.move(area["x"] + 4, area["y"] + 4)
    page.mouse.down()
    page.mouse.move(area["x"] + area["width"] - 4, area["y"] + area["height"] - 4, steps=6)
    page.mouse.up()
    expect(page.locator('.canvas-object[aria-pressed="true"]')).to_have_count(3)
    button("По высоте").click()
    rows = [item.bounding_box() for item in page.locator(".canvas-object").all()]
    gaps = [b["y"] - a["y"] - a["height"] for a, b in zip(rows, rows[1:])]
    assert abs(gaps[0] - gaps[1]) < 1
    button("Отменить").click()
    assert second.bounding_box() == initial[1]
    button("Отменить").click()
    page.locator(".editor-rail").get_by_role("button", name="Слайд", exact=True).click()
    button("Выбрать текст 1").click()
    button("Расположение").click()
    page.set_viewport_size({"width": 1440, "height": 900})


def check_guides(page, button, canvas):
    first = button("Текст 1 на холсте")
    for zoom in (100, 150):
        if zoom == 150:
            for _ in range(2):
                button("Увеличить").click()
        area = canvas.bounding_box()
        initial = first.bounding_box()
        x = area["x"] + area["width"] / 2
        y = area["y"] + area["height"] / 2
        page.mouse.move(x, initial["y"] + initial["height"] / 2)
        page.mouse.down()
        page.mouse.move(x + 3, y + 3, steps=6)
        expect(canvas.locator(".snap-x")).to_be_visible()
        expect(canvas.locator(".snap-y")).to_be_visible()
        expect(canvas.locator(".drag-coordinates")).to_have_count(0)
        expect(page.get_by_label("Y", exact=True)).to_have_value("285")
        page.mouse.up()
        expect(canvas.locator(".snap-line")).to_have_count(0)
        expect(page.get_by_label("X", exact=True)).to_have_value("48")
        page.keyboard.press("Control+z")
        expect(page.get_by_label("Y", exact=True)).to_have_value("40")
    button("Вписать холст").click()
    page.keyboard.down("Alt")
    drag(page, first, 3, 13)
    page.keyboard.up("Alt")
    assert page.get_by_label("X", exact=True).input_value() != "48"
    button("Отменить").click()
    # Верх первого блока совмещаем с верхом второго.
    target = button("Текст 2 на холсте").bounding_box()
    start = first.bounding_box()
    drag(page, first, 0, target["y"] - start["y"] + 2)
    expect(page.get_by_label("Y", exact=True)).to_have_value("360")
    button("Отменить").click()
    # Высоту песни задают строки. Правый маркер притягивается к краю холста.
    edge = first.locator('[data-edge="e"]')
    drag(page, edge, canvas.bounding_box()["width"] * 48 / 1920 - 2, 0)
    expect(page.get_by_label("Ширина", exact=True)).to_have_value("1872")
    expect(page.get_by_label("Высота", exact=True)).to_have_value("150")
    expect(page.get_by_label("Y", exact=True)).to_have_value("40")
    button("Отменить").click()
    page.locator(".center-controls select").select_option("1")
    button("Центрировать по Y").click()
    expect(page.get_by_label("Y", exact=True)).to_have_value("360")
    button("Отменить").click()


def check_styles(page, button):
    api = page.request
    original = api.get("/api/state").json()["plan"][1]
    button("Расположение").click()
    button("Копировать стиль").click()
    button("Текст 2 на холсте").click()
    expect(button("Копировать стиль")).to_have_attribute("aria-pressed", "false")
    expect(page.locator(".studio-fields textarea")).to_have_value("Вторая строка")
    expect(page.get_by_label("Y", exact=True)).to_have_value("360")
    button("Отменить").click()
    page.locator(".editor-rail").get_by_role("button", name="Слайд", exact=True).click()
    button("Выбрать текст 1").click()
    button("Расположение").click()
    page.locator(".editor-rail").get_by_role("button", name="Слайд", exact=True).click()
    button("Перенести оформление…").click()
    page.get_by_label("По высоте текста").uncheck()
    page.locator(".style-dialog .primary").click()
    expect(page.locator(".studio-save-status")).to_contain_text("Изменено")
    assert api.get("/api/state").json()["plan"][1] == original
    page.keyboard.press("Control+z")
    expect(button("Сохранить")).to_be_disabled()
    page.keyboard.press("Control+y")
    button("Сохранить").click()
    expect(page.locator(".studio-save-status")).to_have_text("Слайды сохранены")
    updated = api.get("/api/state").json()["plan"][1]
    assert updated["text"] == original["text"]
    assert updated["style"]["composition"]["primary"]["font"] == "Montserrat"
    assert updated["style"]["composition"]["additional"] == original["style"]["composition"]["additional"]
    page.keyboard.press("Control+z")
    button("Сохранить").click()
    expect(page.locator(".studio-save-status")).to_have_text("Слайды сохранены")
    assert api.get("/api/state").json()["plan"][1] == original

    # Пока открыт предпросмотр, второй оператор изменяет целевой слайд.
    page.locator(".editor-rail").get_by_role("button", name="Слайд", exact=True).click()
    button("Перенести оформление…").click()
    send(api, "edit", slide_id=original["id"], section=original["section"],
         material={**original, "text": "Внешняя правка"})
    page.get_by_label("По высоте текста").uncheck()
    page.locator(".style-dialog .primary").click()
    expect(page.locator(".studio-notice").first).to_contain_text("изменился")
    button("Сохранить копию…").click()
    expect(page.locator(".draft-dialog")).to_contain_text("Внешняя правка")
    page.keyboard.press("Escape")
    button("К показу").click()
    button("Отбросить правки").click()
    assert api.get("/api/state").json()["plan"][1]["text"] == "Внешняя правка"


def check(page, shots=None):
    api = page.request
    fonts = api.get("/api/fonts").json()
    assert isinstance(fonts, list) and all(isinstance(name, str) for name in fonts)
    assert "Arial" in fonts if sys.platform == "win32" else not fonts
    prepare(api)
    before = api.get("/api/live/audience").json()["material"]
    page.goto("/")
    open_editor(page)

    def button(name):
        return page.get_by_role("button", name=name, exact=True)

    canvas = page.locator(".studio-canvas")
    if shots:
        page.screenshot(path=shots / "canvas.png")
    check_inline(page, button, shots, open_editor)
    # Отдельное оформление с ручным переносом и отменой переноса.
    button("Только этот").click()
    check_effects(page, button, shots)
    check_ordinary_slide(page, button)
    check_lost_response(page, button)
    open_editor(page)
    button("Текст 1 на холсте").click()
    check_workspace(page, button, canvas)
    check_guides(page, button, canvas)
    for zoom in (100, 150):
        if zoom == 150:
            for _ in range(2):
                button("Увеличить").click()
        outer = canvas.bounding_box()
        inner = canvas.locator(".song-canvas").bounding_box()
        assert all(abs(inner[key] - outer[key]) < 1 for key in outer)
    button("Вписать холст").click()
    page.locator(".editor-rail").get_by_role("button", name="Слайд", exact=True).click()
    button("Выбрать текст 2").click()
    expect(page.locator(".font-current")).to_have_text("Montserrat")
    first = button("Текст 1 на холсте")
    first.click()
    expect(button("Выбрать текст 1")).to_have_attribute("aria-pressed", "true")
    page.locator(".font-current").click()
    search = page.get_by_label("Поиск шрифта")
    search.fill("monts")
    button("Montserrat").click()
    button("Расположение").click()
    page.locator(".studio-fields textarea").fill("Мир вам")
    rect = first.bounding_box()
    drag(page, first, 10, 12)
    drag(page, first.locator('[data-edge="se"]'), -32, -4)
    moved = first.bounding_box()
    assert abs(moved["x"] - rect["x"] - 10) < 1 and abs(moved["y"] - rect["y"] - 12) < 1
    assert abs(moved["width"] - rect["width"] + 32) < 1
    assert abs(moved["height"] - rect["height"] * moved["width"] / rect["width"]) < 1
    button("К показу").click()
    expect(button("Продолжить правку")).to_be_visible()
    if shots:
        page.screenshot(path=shots / "leave.png")
    button("Продолжить правку").click()
    expect(page.locator(".studio-fields textarea")).to_have_value("Мир вам")
    assert api.get("/api/live/audience").json()["material"] == before
    page.keyboard.press("Control+s")
    expect(page.locator(".studio-save-status")).to_have_text("Слайд сохранён")
    assert api.get("/api/live/audience").json()["material"] == before
    button("К показу").click()
    styled = button("Оформление миниатюр")
    if styled.get_attribute("aria-pressed") != "true":
        styled.click()
    tile = page.locator("#deck-slide-welcome .song-box").first
    expect(tile).to_have_text("Мир вам")
    open_editor(page)
    button("Текст 1 на холсте").click()
    expect(page.locator(".studio-fields textarea")).to_have_value("Мир вам")
    send(api, "publish", targets="program", slide_id="welcome")
    saved = api.get("/api/live/audience").json()["material"]["style"]["composition"]
    assert saved["additional"] == before["style"]["composition"]["additional"]
    assert saved["primary"]["font"] == "Montserrat"
    audience = page.context.new_page()
    audience.goto("/display/audience")
    live = audience.locator(".song-box").first
    expect(live).to_have_text("Мир вам")
    assert geometry(live) == geometry(tile) == geometry(canvas.locator(".song-box").first)
    assert audience.evaluate("""async () => (await document.fonts.load('60px "Montserrat Variable"', 'Мир')).length > 0""")
    if shots:
        audience.screenshot(path=shots / "audience.png")
    audience.goto("about:blank")
    audience.close()
    page.locator(".similar-controls button").first.click()
    check_styles(page, button)
    if shots:
        page.screenshot(path=shots / "conflict.png")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--dist", type=Path, required=True)
    parser.add_argument("--shots", type=Path, help="Каталог снимков для визуальной проверки")
    args = parser.parse_args()
    with preview(args.dist.resolve()) as url, sync_playwright() as pw:
        browser = pw.chromium.launch(channel="chrome")
        context = browser.new_context(base_url=url, viewport={"width": 1440, "height": 900})
        page = context.new_page()
        page.set_default_timeout(8000)
        errors = []
        page.on("pageerror", lambda error: errors.append(str(error)))
        try:
            check_song(page, send, open_editor, args.shots)
            check_finish(page, send, open_editor, args.shots)
            check_format(page, send, open_editor, args.shots)
            check_frames(page, send, open_editor, drag, args.shots)
            check(page, args.shots)
            page.goto("about:blank")
            page.set_viewport_size({"width": 1920, "height": 1080})
            check_workflow(page, send, open_editor, args.shots)
            check_grid(page, send, open_editor, args.shots)
            page.goto("about:blank")
            check_adaptive(page, send, open_editor, drag, args.shots)
            page.goto("about:blank")
            check_similar(page, send, open_editor, args.shots)
            page.goto("about:blank")
            check_flow(page, send, drag, args.shots)
            page.get_by_role("button", name="К показу", exact=True).click()
            page.get_by_role("button", name="Отбросить правки", exact=True).click()
            page.goto("about:blank")
            check_editor_outputs(page, send, open_editor, args.shots)
            page.get_by_role("button", name="К показу", exact=True).click()
            if page.locator(".editor-leave").count():
                page.get_by_role("button", name="Отбросить правки", exact=True).click()
            page.goto("about:blank")
            check_lines(page, send, open_editor, drag, args.shots)
            assert not errors, errors
        finally:
            context.close()
            browser.close()
    print("OK")
