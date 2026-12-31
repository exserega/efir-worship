"""Проверка геометрии текстовых блоков на отдельной презентации."""

from playwright.sync_api import expect


def check_frames(page, send, open_editor, drag, shots):
    api = page.request
    before = api.get("/api/live/audience").json()["material"]

    def button(name):
        return page.locator(".studio-editor").get_by_role("button", name=name, exact=True)

    def metric(name):
        return float(page.get_by_label(name, exact=True).input_value())

    def shot(name):
        if shots:
            page.screenshot(path=shots / (name + ".png"))

    def arrange(horizontal=False):
        base = dict(x=720, y=100, width=480, height=100, size=58, font="Arial", sizing="wrap", line_height=100 / 58,
                    color="#ffffff", vertical="center")
        if horizontal:
            base.update(x=290, y=275, width=420)
        axis = "x" if horizontal else "y"
        step = 461 if horizontal else 141
        middle = {**base, axis: base[axis] + step + 28, "text": "Вместе"}
        bottom = {**base, axis: base[axis] + step * 2, "text": "Перевод"}
        layout = dict(width=1920, height=720, primary=base, additional=[middle, bottom])
        send(api, "edit", slide_id="welcome", section="Куплет 1",
             material=dict(title="Свет наполняет наш дом", kind="song", text="Первая строка",
                           style=dict(composition=layout)))
        page.goto("/")
        open_editor(page)
        button("Текст 1 на холсте").click()
        button("Расположение").click()

    page.emulate_media(reduced_motion="reduce")
    canvas = page.locator(".studio-canvas")
    for horizontal in (False, True):
        arrange(horizontal)
        second = button("Текст 2 на холсте")
        for zoom in (100, 150):
            if zoom == 150:
                button("Увеличить").click()
                button("Увеличить").click()
                page.locator(".canvas-scroll").evaluate("n => n.scrollLeft = (n.scrollWidth - n.clientWidth)/2")
            r = second.bounding_box()
            x, y = r["x"] + r["width"] / 2, r["y"] + r["height"] / 2
            delta = canvas.bounding_box()["width"] * 26 / 1920
            page.mouse.move(x, y)
            page.mouse.down()
            page.mouse.move(x - delta if horizontal else x, y if horizontal else y - delta, steps=5)
            gaps = canvas.locator(".gap-guide b")
            expect(gaps).to_have_text(["41", "41"])
            expect(canvas.locator(".drag-coordinates")).to_have_count(0)
            if zoom == 100:
                shot("gaps-x" if horizontal else "gaps-y")
            page.mouse.up()
            expect(gaps).to_have_count(0)
            assert metric("X" if horizontal else "Y") == (751 if horizontal else 241)
            button("Отменить").click()
            page.keyboard.down("Alt")
            drag(page, second, -delta if horizontal else 0, 0 if horizontal else -delta)
            page.keyboard.up("Alt")
            assert metric("X" if horizontal else "Y") != (751 if horizontal else 241)
            button("Отменить").click()
        button("К показу").click()
        expect(canvas).to_have_count(0)

    arrange()
    button("Только этот").click()
    first = button("Текст 1 на холсте")
    button("Рамка по тексту").click()
    assert metric("Ширина") < 480 and metric("Высота") == 100
    assert abs(metric("X") + metric("Ширина") / 2 - 960) < .1
    button("Отменить").click()
    assert metric("Ширина") == 480
    button("Повторить").click()
    first.dblclick()
    entry = canvas.locator(".canvas-entry")
    expect(entry).to_be_focused()
    page.keyboard.press("Control+a")
    page.keyboard.insert_text("Свет наполняет наш дом")
    wide = metric("Ширина")
    assert wide > 480
    page.keyboard.press("Enter")
    page.keyboard.insert_text("Мы поём вместе")
    expect(page.locator(".studio-fields textarea")).to_have_value("Свет наполняет наш дом\nМы поём вместе")
    assert abs(metric("Ширина") - wide) < 1 and metric("Высота") > 120
    shot("inline")
    x = metric("X")
    drag(page, first.locator('[data-edge="e"]'), -90, 0)
    expect(entry).to_have_count(0)
    assert metric("Ширина") < wide - 100 and metric("Высота") > 190 and metric("X") == x
    assert metric("Размер, px") == 58
    button("Отменить").click()
    shot("fitted")
    drag(page, first.locator('[data-edge="nw"]'), -25, -8)
    assert metric("Размер, px") > 58 and metric("Ширина") > wide
    button("Отменить").click()
    button("Сохранить").click()
    expect(page.locator(".studio-save-status")).to_have_text("Слайд сохранён")
    material = api.get("/api/state").json()["plan"][0]
    saved = material["style"]["composition"]["primary"]
    page.locator(".similar-controls button").first.click()
    assert saved["sizing"] == "auto" and abs(saved["width"] - wide) < 1
    assert api.get("/api/live/audience").json()["material"] == before
    button("К показу").click()
    expect(canvas).to_have_count(0)
    open_editor(page)
    expect(button("Кадры")).to_have_attribute("aria-pressed", "true")
    expect(page.locator(".studio-inspector")).to_be_hidden()
    assert abs(metric("Ширина") - wide) < 1
    button("Текст 1 на холсте").click()
    button("Эффекты").click()
    expect(page.locator(".studio-navigator")).to_be_hidden()
    expect(button("Тень")).to_be_visible()
    button("Расположение").click()
    expect(page.get_by_label("X", exact=True)).to_be_focused()
    button("Слайды").click()
    assert page.locator(".studio-slide-preview").first.bounding_box()["width"] > 230
    button("Кадры").click()
    expect(page.locator(".studio-slide-preview").first).to_be_visible()
    button("Разбивка").click()
    expect(page.locator(".grid-track")).to_be_visible()
    button("Кадры").click()
    for w in (1920, 1366, 390):
        page.set_viewport_size({"width": w, "height": 820})
        assert w / 2 < canvas.bounding_box()["width"] <= w
        if w >= 1366:
            assert page.locator(".canvas-toolbar").bounding_box()["height"] < 50
        shot(f"fit-{w}")
    page.set_viewport_size({"width": 1440, "height": 900})
    button("К показу").click()
    expect(canvas).to_have_count(0)
