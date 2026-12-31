"""Синхронное оформление с исключением на временной презентации."""

from playwright.sync_api import expect


def check_similar(page, send, open_editor, shots):
    api = page.request
    state = api.get("/api/state").json()
    live = api.get("/api/live/audience").json()["material"]
    slides = []
    for i, (text, translation) in enumerate([
        ("Свет над землёй", "Жер үстінде жарық"),
        ("Мы поём", "Біз ән саламыз"),
        ("Новый день", "Жаңа күн"),
        ("Слышу голос\nСлышу песню", "Ән естимін"),
        ("Рассвет", "Таң атты"),
        ("Другие слова", "Басқа сөздер"),
    ]):
        box = dict(x=100, width=1720, y=100, height=90, size=60, font="Arial", bold=False,
                   color="#ffffff", align="center", vertical="center", sizing="wrap")
        if i == 3:
            box.update(height=150, y=65)
        other = dict(box, y=230, height=70, size=44, text=translation)
        layout = dict(width=1920, height=720, primary=box, additional=[other])
        slides.append(dict(id="welcome" if not i else f"sync-{i}", title=text.splitlines()[0], text=text,
                           kind="song", section="Куплет 1" if i < 3 else "Припев",
                           song_id="second" if i == 5 else "first", style=dict(composition=layout, theme="black")))
    send(api, "save_deck", presentation_id=state["library"]["presentation_id"], before=state["plan"], slides=slides)
    original = api.get("/api/state").json()["plan"]
    page.goto("/")
    page.set_viewport_size(dict(width=1920, height=1080))
    open_editor(page)
    editor = page.locator(".studio-editor")
    button = lambda name: editor.get_by_role("button", name=name, exact=True)
    nav = lambda n: editor.locator(f'.studio-navigator [data-slide="{n}"]')
    grid = lambda n: editor.locator(f'[data-card="{n}"]')
    changed = lambda n: expect(editor.locator(".studio-slide-number[data-changed=true]")).to_have_count(n)
    expect(button("Подобные · 4")).to_have_attribute("aria-pressed", "true")
    def check_fit(outline, words):
        rect = outline.bounding_box()
        text = words.evaluate("""element => {
            const range = document.createRange()
            range.selectNodeContents(element)
            return range.getBoundingClientRect().toJSON()
        }""")
        assert abs(rect["x"] - text["x"]) < 5 and abs(rect["x"] + rect["width"] - text["right"]) < 5, (rect, text)

    check_fit(button("Текст 1 на холсте"), editor.locator(".studio-canvas .canvas-copy").first)
    expect(button("Сохранить")).to_be_disabled()
    nav(1).click()
    button("Только этот").click()
    button("Текст 1 на холсте").click()
    button("Курсив").click()
    changed(1)
    button("Сохранить").click()
    expect(button("Сохранить")).to_be_disabled()
    button("К показу").click()
    page.reload()
    open_editor(page)
    expect(button("Подобные · 3")).to_have_attribute("aria-pressed", "true")
    expect(nav(1).locator(".solo")).to_be_visible()
    button("Текст 1 на холсте").click()
    button("Полужирный").click()
    changed(3)
    page.keyboard.press("Control+z")
    changed(0)
    page.keyboard.press("Control+y")
    changed(3)
    button("Разбивка").click()
    grid(0).locator(".grid-line").first.click()
    grid(3).locator(".grid-line").first.click(modifiers=["Control"])
    expect(editor.locator(".similar-controls")).to_be_hidden()
    button("Курсив").click()
    expect(grid(2).locator(".grid-caption b")).to_have_attribute("data-changed", "true")
    expect(grid(2).locator(".song-box").first).to_have_css("font-style", "normal")
    page.keyboard.press("Control+z")
    expect(button("Подобные · 3")).to_have_attribute("aria-pressed", "true")
    button("В центр").click()
    editor.get_by_label("Между блоками", exact=True).fill("48")
    check_fit(grid(0).locator(".canvas-copy").first, grid(0).locator(".grid-line").first)
    expect(grid(0).locator(".grid-move")).to_have_count(0)
    expect(grid(0).locator(".grid-width")).to_have_count(2)
    if shots:
        page.screenshot(path=shots / "similar-group.png")
        grid(0).locator(".studio-canvas").screenshot(path=shots / "similar-fit.png")
    button("Сохранить").click()
    expect(button("Сохранить")).to_be_disabled()
    saved = api.get("/api/state").json()["plan"]
    for i, slide in enumerate(saved):
        layout = slide["style"]["composition"]
        primary, other = layout["primary"], layout["additional"][0]
        assert (slide["text"], other["text"]) == (slides[i]["text"], slides[i]["style"]["composition"]["additional"][0]["text"])
        if i in (0, 2, 4):
            assert primary["bold"] and not other["bold"]
            assert abs(other["y"] - primary["y"] - primary["height"] - 48) < .01
        elif i == 1:
            assert primary["italic"] and not primary["bold"]
        else:
            assert slide == original[i]
    page.locator(".editor-rail").get_by_role("button", name="Слайд", exact=True).click()
    button("Перенести оформление…").click()
    expect(editor.locator(".style-previews input").first).not_to_be_checked()
    page.keyboard.press("Escape")
    grid(1).locator(".grid-line").first.click()
    expect(button("Только этот")).to_have_attribute("aria-pressed", "true")
    button("Подобные · 4").click()
    expect(button("Сохранить")).to_be_disabled()
    button("Увеличить шрифт").click()
    changed(4)
    page.keyboard.press("Control+z")
    changed(0)
    grid(1).locator(".grid-line").first.dblclick()
    editor.locator(".canvas-entry").fill("Только эти слова")
    page.keyboard.press("Escape")
    changed(1)
    expect(grid(0).locator(".grid-line").first).to_have_text("Свет над землёй")
    button("К показу").click()
    button("Сохранить и выйти").click()
    expect(editor).to_have_count(0)
    assert api.get("/api/live/audience").json()["material"] == live
