"""Два вида общего черновика. Ввод прямо на кадре и перенос всей рамки вместе с оформлением."""

from playwright.sync_api import expect


def check_grid(page, send, open_editor, shots):
    api = page.request
    state = api.get("/api/state").json()
    texts = [
        ("Таңғы нұр өзенге түсті\nАспан жайлап оянды", "Утренний свет лёг на реку"),
        ("Жағада біз ән бастаймыз", "На берегу мы начнём песню"),
        ("Жүректер үмітке толсын", "Пусть сердца наполнятся надеждой"),
        ("Әніміз алысқа жетсін", "Пусть её услышат вдали"),
        ("Жарығыңды бізге төк", "Озари нас Своим светом"),
        ("Әр қадамда бірге бол", "Будь рядом на каждом шагу"),
    ]
    deck = []
    for i, (text, other) in enumerate(texts):
        box = dict(x=120, y=140, width=1680, height=184, size=74, font="Arial", bold=True,
                   color="#ffffff", align="center", vertical="center", caps=True)
        if not i:
            box["runs"] = [dict(start=text.index("Аспан"), end=len(text), italic=True)]
        lower = dict(x=120, y=380, width=1680, height=130, font="Arial", size=53, align="center",
                     text=other, color="#ffffff", vertical="center")
        layout = dict(width=1920, height=720, primary=box, additional=[lower])
        deck.append(dict(id="welcome" if i == 0 else "song-" + str(i), section="Куплет 1" if i < 2 else "Припев",
                         title=text.splitlines()[0], kind="song", song_id="demo" if i < 5 else "next", text=text, style=dict(composition=layout)))
    send(api, "save_deck", presentation_id=state["library"]["presentation_id"], before=state["plan"], slides=deck)
    before = api.get("/api/live/audience").json()["material"]
    page.goto("/")
    page.set_viewport_size({"width": 1920, "height": 1080})
    page.emulate_media(reduced_motion="reduce")
    open_editor(page)
    editor = page.locator(".studio-editor")
    grid = editor.locator(".grid-track")
    button = lambda text: editor.get_by_role("button", name=text, exact=True)
    line = lambda i, block=0: grid.locator(f'[data-card="{i}"] .grid-line[data-block="{block}"]')

    def shot(name):
        if shots:
            shots.mkdir(exist_ok=True, parents=True)
            page.evaluate("document.fonts.ready")
            page.screenshot(path=shots / (name + ".png"))

    shot("single")
    button("Разбивка").click()
    expect(editor.locator(".editor-rail")).not_to_contain_text("Разбивка")
    expect(grid.locator(".grid-card")).to_have_count(len(deck))
    first_row = grid.locator(".grid-card").first.bounding_box()["y"]
    line(0).click()
    expect(button("Эффекты")).to_be_visible()
    assert grid.locator(".grid-card").first.bounding_box()["y"] == first_row
    for w, h in [(1920, 1080), (1366, 768), (390, 844), (2560, 1440), (3440, 1440)]:
        page.set_viewport_size(dict(width=w, height=h))
        shot("grid-" + str(w))
        assert editor.evaluate("n=>n.scrollWidth<=n.clientWidth")
        if w >= 1366:
            bounds = grid.locator(".grid-card").nth(3).bounding_box()
            assert bounds["y"] + bounds["height"] < h
    page.set_viewport_size(dict(width=1920, height=1080))
    zoom = editor.get_by_role("slider", name="Размер слайдов")
    zoom.press("ArrowRight")
    expect(editor.locator(".grid-reset")).to_have_text("1 в ряд")
    zoom.press("ArrowLeft")
    expect(editor.locator(".grid-reset")).to_have_text("2 в ряд")
    check_split_tools(page, grid, button, line, shot)
    check_direct_drag(page, grid, button, line, shot)
    line(0).click()
    button("Разделить рамку").click()
    expect(line(0)).to_have_text(texts[0][0].splitlines()[0])
    expect(line(0, 1)).to_have_text("Аспан жайлап оянды")
    expect(line(0, 2)).to_have_text(texts[0][1])
    button("Отменить").click()
    line(0).dblclick()
    page.keyboard.press("Control+Home")
    page.keyboard.press("Control+ArrowRight")
    page.keyboard.press("Control+Enter")
    expect(line(0)).to_have_text("Таңғы")
    button("Отменить").click()
    for mode in ["Кадры", "Разбивка"]:
        button(mode).click()
        canvas = editor.locator(".studio-canvas").first
        canvas.click(position={"x": 250, "y": canvas.bounding_box()["height"] - 60})
        expect(editor.locator(".grid-corner")).to_have_count(0)
        button("Добавить текст").click()
        expect(canvas.locator(".canvas-entry")).to_be_focused()
        rect = canvas.locator(".song-box").last.bounding_box()
        assert abs(rect["x"] + rect["width"] / 2 - canvas.bounding_box()["x"] - 250) < 5, rect
        button("Отменить").click()
    line(0, 1).press("Alt+ArrowDown")
    expect(line(1, 2)).to_have_text(texts[0][1])
    button("Отменить").click()
    line(1, block=1).dblclick()
    entry = grid.locator(".canvas-entry")
    expect(entry).to_be_focused()
    page.keyboard.press("Home")
    page.keyboard.press("Control+Shift+ArrowRight")
    page.keyboard.press("Control+x")
    line(0, block=1).dblclick()
    expect(entry).to_be_focused()
    page.keyboard.press("Home")
    page.keyboard.press("Control+v")
    expect(entry).to_contain_text("На Утренний")
    page.keyboard.press("Escape")
    button("В центр").click()
    editor.get_by_label("Между блоками", exact=True).fill("88")
    button("Кадры").click()
    expect(editor.locator(".studio-canvas .song-box").nth(1)).to_contain_text("На Утренний")
    button("Разбивка").click()
    expect(button("Применить к песне…")).to_have_count(0)
    page.keyboard.press("Control+s")
    expect(button("Сохранить")).to_be_disabled()
    result = api.get("/api/state").json()["plan"]
    assert result[0]["text"] == texts[0][0]
    assert result[1]["text"] == texts[1][0]
    frame = result[0]["style"]["composition"]
    a, b = frame["primary"], frame["additional"][0]
    assert b["y"] - a["y"] - a["height"] == 88
    assert b["text"].startswith("На Утренний")
    assert api.get("/api/live/audience").json()["material"] == before
    button("К показу").click()
    expect(editor).to_have_count(0)

    # Кадры 16:9 с одним блоком. Пустой исходный блок остаётся доступным для правки.
    page.goto("about:blank")
    state = api.get("/api/state").json()
    songs = state["plan"]
    for item in songs:
        layout = item["style"]["composition"]
        layout.update(height=1080, additional=[])
        layout["primary"].update(y=410, height=260)
    send(api, "save_deck", presentation_id=state["library"]["presentation_id"],
         before=api.get("/api/state").json()["plan"], slides=songs)
    page.goto("/")
    open_editor(page)
    button("Разбивка").click()
    line(1).click()
    shot("grid-16-9")
    fourth = grid.locator(".grid-card").nth(3).bounding_box()
    assert fourth["y"] + fourth["height"] <= editor.locator(".canvas-status").bounding_box()["y"]
    line(0).drag_to(line(2))
    expect(line(0).locator(".empty-line")).to_have_count(1)
    line(0).dblclick()
    expect(entry).to_be_focused()
    entry.fill("Изменения до сохранения")
    button("К показу").click()
    page.route("**/api/commands", lambda route: route.fulfill(status=503, json={"detail": "Нет связи с сервером"}))
    button("Сохранить и выйти").click()
    expect(page.locator(".editor-leave")).to_contain_text("Нет связи")
    expect(line(0)).to_have_text("Изменения до сохранения")
    page.unroute("**/api/commands")
    button("Сохранить и выйти").click()
    expect(editor).to_have_count(0)
    assert api.get("/api/state").json()["plan"][0]["text"] == "Изменения до сохранения"
    assert api.get("/api/live/audience").json()["material"] == before


def check_direct_drag(page, grid, button, line, shot):
    card = lambda n: grid.locator(f'[data-card="{n}"]')
    box = lambda n: card(n).locator(".song-box").first
    first = line(0)
    original = first.inner_text()

    def start(locator):
        r = locator.bounding_box()
        x, y = r["x"] + r["width"] / 2, r["y"] + r["height"] / 2
        page.mouse.move(x, y)
        page.mouse.down()
        return x, y

    def undo():
        page.keyboard.press("Control+z")
        expect(button("Сохранить")).to_be_disabled()

    expect(grid.locator(".grid-move")).to_have_count(0)
    first.hover()
    r = box(0).bounding_box()
    x, y = start(first)
    page.mouse.move(x + 21, y + 12, steps=4)
    assert abs(box(0).bounding_box()["x"] - r["x"] - 21) < 2, (r, box(0).bounding_box())
    expect(grid.locator(".drag-coordinates")).to_have_count(0)
    expect(grid.locator("[data-destination=true]")).to_have_count(0)
    page.mouse.up()
    assert abs(box(0).bounding_box()["x"] - r["x"] - 21) < 2, (r, box(0).bounding_box())
    undo()

    # Буквы уже вышли за край, указатель пока на исходной карточке.
    x, y = start(first)
    area = card(0).locator(".studio-canvas").bounding_box()
    page.mouse.move(area["x"] + area["width"] - 32, y, steps=4)
    expect(grid.locator('[data-destination=true] [data-card="1"]')).to_have_count(1)
    expect(card(1).locator("[data-preview=true]")).to_have_count(1)
    floating = page.locator(".grid-float .grid-line")
    offset = floating.bounding_box()
    assert abs(offset["x"] + offset["width"] / 2 - area["x"] - area["width"] + 32) < 2
    shot("drag-across")
    for delta in (12, 36, 92, 30):
        page.mouse.move(area["x"] + area["width"] - 32 + delta, y + 7)
        ghost = floating.bounding_box()
        assert abs(ghost["x"] - offset["x"] - delta) < 1 and abs(ghost["y"] - offset["y"] - 7) < 1
    page.keyboard.press("Escape")
    page.mouse.up()
    expect(grid.locator("[data-destination=true]")).to_have_count(0)
    expect(button("Сохранить")).to_be_disabled()

    x, y = start(first)
    page.mouse.move(area["x"] + 12, y)
    page.mouse.up()
    expect(button("Сохранить")).to_be_disabled()
    assert first.inner_text() == original

    # Вставка поверх текста раздвигает соседей. Проверяем реальную геометрию.
    start(first)
    dest = line(1).bounding_box()
    page.mouse.move(dest["x"] + dest["width"] / 2, dest["y"] + dest["height"] / 2, steps=5)
    preview = card(1).locator("[data-preview=true]")
    expect(preview).to_have_css("opacity", "0")
    expect(page.locator(".grid-float .canvas-copy")).to_have_text(first.text_content())
    expect(preview).to_have_text(first.text_content())
    position = preview.bounding_box()
    shot("preview")
    page.mouse.up()
    expect(card(1).locator(".song-box")).to_have_count(3)
    assert line(1, 2).inner_text() == original
    assert line(1, 2).bounding_box() == position
    assert line(1, 2).locator("span").last.evaluate("n=>getComputedStyle(n).fontStyle") == "italic"
    expect(line(0).locator(".empty-line")).to_have_count(1)
    expect(grid.locator(".grid-caption b[data-changed=true]")).to_have_count(2)
    undo()
    # Берём справа от центра и возвращаемся через зазор справа налево.
    source = line(1).bounding_box()
    grip = source["width"] * .75
    page.mouse.move(source["x"] + grip, source["y"] + 8)
    page.mouse.down()
    for delta in (45, 0, -50):
        x = area["x"] + area["width"] + delta
        page.mouse.move(x, y, steps=3)
        rect = floating.bounding_box()
        assert abs(rect["x"] + grip - x) < 2 and abs(rect["y"] + 8 - y) < 2
    page.mouse.up()
    expect(line(1).locator(".empty-line")).to_have_count(1)
    undo()
    line(1).drag_to(first)
    expect(line(1).locator(".empty-line")).to_have_count(1)
    undo()
    first.click()
    corner = card(0).locator('.grid-corner[data-edge="se"]')
    sizes = []
    for steps in (1, 18):
        first.click()
        x, y = start(corner)
        page.mouse.move(x + 28, y + 27, steps=steps)
        width = box(0).bounding_box()["width"]
        page.mouse.move(x + 28, y + 29)
        page.mouse.up()
        sizes.append(box(0).bounding_box()["width"])
        assert sizes[-1] > r["width"] + 15 and abs(width - sizes[-1]) < 3, (width, sizes)
        undo()
    assert abs(sizes[0] - sizes[1]) < 1, sizes
    first.click()
    border = card(0).locator('.grid-border[data-side="top"]')
    border.drag_to(line(1))
    assert line(1, 2).inner_text() == original
    undo()


def check_split_tools(page, grid, button, line, shot):
    editor = page.locator(".studio-editor")
    canvas = grid.locator('[data-card="1"] .studio-canvas')
    canvas.click(button="right", position={"x": 160, "y": 211})
    item = page.get_by_role("menuitem", name="Текст", exact=True)
    expect(item).to_be_focused()
    shot("split-menu")
    item.click()
    entry = canvas.locator(".canvas-entry")
    expect(entry).to_be_focused()
    assert abs(entry.bounding_box()["x"] + entry.bounding_box()["width"] / 2 - canvas.bounding_box()["x"] - 160) < 5
    page.keyboard.press("Escape")
    button("Отменить").click()
    expect(canvas.locator(".song-box")).to_have_count(2)
    line(0).click()
    roller = button("Копировать стиль")
    roller.click()
    expect(grid).to_have_attribute("data-brush", "true")
    target = line(1, 1)
    target.hover()
    sample = canvas.locator(".grid-brush-preview .song-box").last
    expect(sample).to_have_css("font-size", line(0).evaluate("n=>getComputedStyle(n).fontSize"))
    expect(button("Сохранить")).to_be_disabled()
    assert "copy" in target.evaluate("n=>getComputedStyle(n).cursor")
    page.keyboard.press("Escape")
    expect(grid).to_have_attribute("data-brush", "false")
    expect(sample).to_have_count(0)
    original = target.text_content()
    size = lambda loc: loc.evaluate("n=>getComputedStyle(n).fontSize")
    old = size(target)
    roller.click()
    target.click()
    expect(grid).to_have_attribute("data-brush", "false")
    assert size(target) == size(line(0)) != old
    assert target.text_content() == original
    button("Отменить").click()
    assert size(target) == old
    line(0).click()
    editor.locator(".canvas-toolbar .font-current").click()
    search = editor.locator(".font-menu:visible").get_by_label("Поиск шрифта", exact=True)
    search.fill("Lora")
    search.press("Enter")
    button("Шрифт на все слайды песни").click()
    family = lambda loc: loc.evaluate("n=>getComputedStyle(n).fontFamily")
    assert "Lora" not in family(line(5))
    for i in range(5):
        for j in range(2):
            assert "Lora" in family(line(i, j)), family(line(i, j))
    assert target.text_content() == original and size(target) == old
    shot("split-font")
    button("Отменить").click()
    assert "Lora" not in family(target)
    button("Отменить").click()
    expect(button("Сохранить")).to_be_disabled()
