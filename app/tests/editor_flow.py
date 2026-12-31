"""Общая ширина рамки, визуальные строки и направляющие в двух видах редактора."""

from playwright.sync_api import expect


def check_flow(page, send, drag, shots):
    api = page.request
    state = api.get("/api/state").json()
    live = api.get("/api/live/audience").json()["material"]
    slides = []
    for i, text in enumerate(["Свет над землёй\nНовый день", "Рассвет", "Небо\nСолнце", "Первая", "День", "Утро"]):
        box = dict(x=60, width=1800, y=100, height=55, size=60, font="Arial", bold=False,
                   color="#ffffff", align="center", vertical="center", sizing="auto", line_height=1)
        other = []
        if i == 3:
            box.update(size=50, height=60, line_height=1.2)
            other = [dict(box, text="Вторая", y=260), dict(box, text="Третья", y=420)]
        layout = dict(width=1920, height=720, primary=box, additional=other)
        slides.append(dict(id="welcome" if not i else f"flow-{i}", title=text.splitlines()[0], text=text,
                           kind="song", section="Куплет", song_id="flow", style=dict(composition=layout, theme="black")))
    # Старый каталог получает широкую рамку по умолчанию от сервера.
    del slides[4]["style"]
    send(api, "save_deck", presentation_id=state["library"]["presentation_id"], before=state["plan"], slides=slides)
    page.set_viewport_size(dict(width=1920, height=1080))
    editor = page.locator(".studio-editor")
    button = lambda name: editor.get_by_role("button", name=name, exact=True)
    first = editor.locator('[data-card="0"]')
    pattern = editor.locator(".similar-pattern")

    def enter():
        page.goto("/")
        page.locator("#deck-slide-welcome").click(button="right")
        page.get_by_role("menuitem", name="Редактировать слайд").click()
        expect(button("Разбивка")).to_have_attribute("aria-pressed", "true")
        first.locator(".grid-line").first.click()
        expect(button("Сохранить")).to_be_disabled()

    def measure(canvas):
        scale = canvas.locator(".song-canvas").bounding_box()["width"] / 1920
        rect = canvas.locator(".song-box").first.bounding_box()
        return rect["width"] / scale, rect["height"] / scale, scale

    enter()
    expect(pattern).to_have_text("Строки 2")
    expect(button("Подобные · 2")).to_be_visible()
    assert measure(editor.locator('[data-card="4"]'))[0] < 400
    width, height, scale = measure(first)
    assert width < 600 and abs(height - 120) < 2, (width, height)
    button("Только этот").click()
    right = button("Правый край рамки")
    page.keyboard.down("Shift")
    drag(page, right, 240, 0)
    page.keyboard.up("Shift")
    expect(pattern).to_have_text("Строки 2")
    page.keyboard.press("Control+z")
    expect(button("Сохранить")).to_be_disabled()
    drag(page, right, (1080 - width) * scale, 0)
    expect(pattern).to_have_text("Строки 1")
    # Тот же текстовый рисунок при другой высоте холста (слайд 5) в группу не входит.
    expect(button("Подобные · 3")).to_be_visible()
    assert measure(first)[1] < 65
    page.keyboard.press("Control+z")
    expect(pattern).to_have_text("Строки 2")
    page.keyboard.press("Control+y")
    expect(pattern).to_have_text("Строки 1")
    drag(page, right, -770 * scale, 0)
    narrow, height, _ = measure(first)
    assert 295 < narrow < 325 and height >= 179, (narrow, height)
    expect(pattern).to_have_text("Строки " + str(round(height / 60)))
    if shots:
        page.screenshot(path=shots / "flow-grid.png")
    button("Сохранить").click()
    expect(button("Сохранить")).to_be_disabled()
    saved = api.get("/api/state").json()["plan"][0]
    assert saved["text"] == slides[0]["text"].replace("\n", " ")
    assert saved["style"]["composition"]["primary"]["sizing"] == "wrap"
    button("К показу").click()
    enter()
    assert abs(measure(first)[0] - narrow) < 2
    button("Кадры").click()
    block = button("Текст 1 на холсте")
    block.press("Space")
    canvas = editor.locator(".studio-canvas")
    width, height, scale = measure(canvas)
    assert abs(block.bounding_box()["height"] / scale - height) < 2
    drag(page, block.locator('[data-edge="e"]'), (1050 - width) * scale, 0)
    expect(pattern).to_have_text("Строки 1")
    assert measure(canvas)[1] < 65
    page.keyboard.press("Control+z")
    assert abs(measure(canvas)[0] - narrow) < 2
    if shots:
        page.screenshot(path=shots / "flow-frame.png")
    button("Разбивка").click()
    first.locator(".grid-line").first.click()
    button("Рамка по тексту").click()
    expect(pattern).to_have_text("Строки 1")
    page.keyboard.press("Control+z")
    editor.locator('[data-card="3"] .grid-line[data-block="1"]').click()
    expect(editor.locator(".grid-move")).to_have_count(0)
    handle = editor.locator('[data-card="3"] .grid-line[data-block="1"]').bounding_box()
    x, y = handle["x"] + handle["width"] / 2, handle["y"] + handle["height"] / 2
    page.mouse.move(x, y)
    page.mouse.down()
    page.mouse.move(x + 2, y + 3)
    expect(editor.locator(".grid-guides .snap-x")).to_be_visible()
    expect(editor.locator(".grid-guides .gap-guide b")).to_have_text(["100", "100"])
    if shots:
        page.screenshot(path=shots / "flow-guides.png")
    page.keyboard.down("Alt")
    page.mouse.move(x + 3, y + 4)
    expect(editor.locator(".grid-guides .snap-x")).to_have_count(0)
    page.mouse.up()
    page.keyboard.up("Alt")
    expect(editor.locator(".grid-guides")).to_have_count(0)
    if shots:
        page.set_viewport_size(dict(width=1100, height=760))
        page.screenshot(path=shots / "flow-narrow.png")
    assert api.get("/api/live/audience").json()["material"] == live
