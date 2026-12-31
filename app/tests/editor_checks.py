"""Прямой ввод, подтверждение выхода и эффекты на временной презентации."""

from playwright.sync_api import expect


def check_inline(page, button, shots, open_editor):
    api = page.request
    before = api.get("/api/live/audience").json()["material"]
    box = button("Текст 2 на холсте")
    bounds = box.bounding_box()
    box.dblclick(position={"x": bounds["width"] / 2, "y": bounds["height"] / 4})
    inline = page.locator(".canvas-entry")
    expect(inline).to_be_focused()
    assert inline.evaluate("e => 0 < getSelection().anchorOffset && getSelection().anchorOffset < e.textContent.length")
    page.keyboard.press("Home")
    page.keyboard.insert_text("Қала ")
    expect(page.locator(".studio-fields textarea")).to_have_value("Қала Вторая строка")
    page.keyboard.press("Control+z")
    expect(inline).to_have_text("Вторая строка")
    page.keyboard.press("Control+y")
    page.keyboard.press("Escape")
    expect(box).to_be_focused()
    page.keyboard.press("Enter")
    expect(inline).to_be_focused()
    page.keyboard.press("Home")
    page.keyboard.press("ArrowRight")
    page.wait_for_function("getSelection().anchorOffset === 1")
    button("К показу").click()
    save = button("Сохранить и выйти")
    expect(save).to_be_enabled()
    for _ in range(4):
        page.keyboard.press("Tab")
        assert page.evaluate("document.activeElement.closest('dialog').classList.contains('editor-leave')")
    page.keyboard.press("Escape")
    expect(inline).to_be_focused()
    assert inline.evaluate("getSelection().anchorOffset") == 1
    page.keyboard.press("Escape")
    button("К показу").click()
    page.route("**/api/commands", lambda route: route.fulfill(status=503, json={"detail": "Нет связи с сервером"}))
    save.click()
    expect(page.locator(".editor-leave")).to_contain_text("Нет связи")
    expect(page.locator(".studio-fields textarea")).to_have_value("Қала Вторая строка")
    if shots:
        page.screenshot(path=shots / "failed.png")
    page.unroute("**/api/commands")
    save.click()
    expect(page.locator(".studio-editor")).to_have_count(0)
    open_editor(page)
    page.locator(".editor-rail").get_by_role("button", name="Слайд", exact=True).click()
    button("Выбрать текст 2").click()
    button("Расположение").click()
    field = page.locator(".studio-fields textarea")
    expect(field).to_have_value("Қала Вторая строка")
    field.fill("Вторая строка")
    page.locator(".studio-slide-entry button").nth(1).click()
    expect(page.locator(".editor-leave")).to_have_count(0)
    button("Сохранить").click()
    expect(page.locator(".studio-save-status")).to_have_text("Слайды сохранены")
    expect(field).to_have_value("Не заменять")
    page.locator(".studio-slide-entry button").first.click()
    assert api.get("/api/live/audience").json()["material"] == before


def check_effects(page, button, shots):
    api = page.request
    before = api.get("/api/live/audience").json()["material"]
    canvas = page.locator(".studio-canvas .song-box").first
    sample = page.locator(".font-current")
    original_font = canvas.evaluate("e => getComputedStyle(e).fontFamily")
    sample.click()
    font = button("Golos Text")
    expect(font).to_contain_text("Первая строка")
    font.hover()
    expect(canvas).to_have_css("font-family", '"Golos Text Variable", Arial, sans-serif')
    page.keyboard.press("Escape")
    expect(canvas).to_have_css("font-family", original_font)
    expect(button("Сохранить")).to_be_disabled()
    button("Эффекты").click()
    expect(page.locator(".studio-navigator")).to_be_hidden()
    button("Фон").click()
    slider = page.get_by_label("Непрозрачность · Фон", exact=True)
    slider.fill("48")
    button("Фон").click()
    button("Фон").click()
    expect(slider).to_have_value("48")
    button("Обводка").click()
    button("Тень").click()
    if shots:
        page.screenshot(path=shots / "effects.png")
    button("Закрыть панель").click()
    page.locator(".editor-rail").get_by_role("button", name="Слайд", exact=True).click()
    button("Перенести оформление…").click()
    page.locator(".style-dialog .primary").click()
    button("Сохранить").click()
    status = page.locator(".studio-save-status")
    expect(status).to_have_text("Слайды сохранены")
    plan = api.get("/api/state").json()["plan"]
    for item in plan[:2]:
        primary = item["style"]["composition"]["primary"]
        assert primary["effects"]["background"]["amount"] == 48
        assert primary["effects"]["outline"]["enabled"]
    assert api.get("/api/live/audience").json()["material"] == before
    tile = page.locator(".studio-slide-preview .song-box").first
    for prop in ("text-shadow", "-webkit-text-stroke-width"):
        expected = canvas.evaluate("(e, prop) => getComputedStyle(e)[prop]", prop)
        assert expected not in ("none", "0px", "rgba(0, 0, 0, 0)")
    fill = canvas.locator(".song-backdrop").evaluate("e => getComputedStyle(e).backgroundColor")
    assert fill != "rgba(0, 0, 0, 0)"
    expect(tile.locator(".song-backdrop")).to_have_css("background-color", fill)
    page.keyboard.press("Control+z")
    button("Сохранить").click()
    expect(status).to_have_text("Слайды сохранены")
    plan = api.get("/api/state").json()["plan"]
    assert "effects" not in plan[1]["style"]["composition"]["primary"]
    # Возвращаем исходный блок для остальных проверок геометрии.
    for _ in range(6):
        page.keyboard.press("Control+z")
    button("Сохранить").click()
    expect(status).to_have_text("Слайд сохранён")
    expect(canvas).to_have_css("text-shadow", "none")


def check_ordinary_slide(page, button):
    page.locator(".studio-slide-entry button").last.click()
    canvas = page.locator(".studio-canvas")
    canvas.locator(".slide-name").dblclick()
    page.keyboard.press("End")
    page.keyboard.insert_text(" Ё")
    expect(page.locator(".slide-metadata input").first).to_have_value("Благословение Ё")
    page.keyboard.press("Escape")
    canvas.locator("p").dblclick()
    page.keyboard.press("End")
    page.keyboard.press("Enter")
    page.keyboard.insert_text("Қала")
    expect(page.locator(".studio-fields textarea")).to_have_value("Мир вам и до скорой встречи!\nҚала")
    page.keyboard.press("Escape")
    page.locator(".studio-slide-entry button").first.click()
    expect(page.locator(".editor-leave")).to_have_count(0)
    page.keyboard.press("Control+z")
    page.keyboard.press("Control+z")
    page.locator(".studio-slide-entry button").first.click()
    expect(button("Текст 1 на холсте")).to_be_visible()


def check_lost_response(page, button):
    before = page.request.get("/api/state").json()
    sent = []

    def lose_once(route):
        sent.append(route.request.post_data_json)
        if len(sent) == 1:
            response = route.fetch(headers={**route.request.headers, "connection": "close"})
            assert response.ok
            response.dispose()
            route.abort()
        else:
            route.continue_()

    page.route("**/api/commands", lose_once)
    button("Вставка").click()
    button("Пустой слайд").click()
    page.locator(".slide-metadata input").first.fill("Тест потери ответа")
    page.locator(".studio-fields textarea").fill("Проверка повтора")
    button("К показу").click()
    save = button("Сохранить и выйти")
    save.click()
    expect(page.locator(".editor-leave")).to_contain_text("Ответ не получен")
    save.click()
    expect(page.locator(".studio-editor")).to_have_count(0)
    page.unroute("**/api/commands")
    assert len(sent) == 2 and sent[0] == sent[1]
    after = page.request.get("/api/state").json()
    assert len(after["plan"]) == len(before["plan"]) + 1
    assert after["revision"] == before["revision"] + 1
    assert after["program"] == before["program"]
