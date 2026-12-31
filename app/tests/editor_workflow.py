"""Редактор над сеткой, фрагменты, разбивка диапазона и объявления."""

from playwright.sync_api import expect


def check_workflow(page, send, open_editor, shots):
    api = page.request
    state = lambda: api.get("/api/state").json()
    saved = state()
    plan = saved["plan"]
    box = dict(x=60, y=140, width=1800, height=200, font="Arial", size=78, color="#ffffff")
    pair = dict(box, y=530, text="Бірінші жол\nЕкінші жол", size=64)
    layout = dict(width=1920, height=1080, primary=box, additional=[pair])
    slide = dict(id="welcome", kind="song", section="Куплет 1", title="Начало", text="Свет наполняет наш дом\nМы поём вместе",
                 style=dict(composition=layout), song_id="example")
    second = dict(slide, id="prayer", text="Новая строка\nИ продолжение")
    plain = dict(id="notice", kind="text", title="Объявление", text="Встреча в воскресенье", reference="Начало в 10:00", section="Слово")
    deck = [slide, second, plain, *plan[3:]]
    send(api, "save_deck", presentation_id=saved["library"]["presentation_id"], before=plan, slides=deck)
    before = state()
    page.goto("/")
    tiles = page.locator(".slide-tile")
    quick = page.locator(".quick-slide")
    editor = page.locator(".studio-editor")

    def shot(name):
        if shots:
            page.evaluate("document.fonts.ready")
            page.screenshot(path=shots / (name + ".png"))

    def choose(i, name):
        tiles.nth(i).click(button="right")
        page.get_by_role("menuitem", name=name).click()

    def button(name):
        return editor.get_by_role("button", name=name, exact=True)

    tiles.first.click(button="right")
    shot("menu")
    page.keyboard.press("Enter")
    entry = quick.locator(".canvas-entry")
    expect(entry).to_be_visible()
    shot("quick")
    entry.fill("Свет наполняет наш дом\nМы поём дружно")
    page.keyboard.press("Control+z")
    expect(entry).to_have_text(slide["text"])
    entry.fill("Свет наполняет наш дом\nМы поём дружно")
    page.route("**/api/commands", lambda route: route.fulfill(status=503, json={"detail": "Повторите запись"}), times=1)
    page.keyboard.press("Control+s")
    expect(quick.get_by_role("alert")).to_be_visible()
    expect(entry).to_contain_text("дружно")
    quick.get_by_role("button", name="Сохранить").click()
    expect(quick).to_have_count(0)
    assert state()["plan"][0]["style"] == before["plan"][0]["style"]
    assert "дружно" in state()["plan"][0]["text"]
    open_editor(page)
    button("Текст 1 на холсте").dblclick()
    field = editor.locator(".canvas-entry")
    field.press("Control+Home")
    field.press("Control+Shift+ArrowRight")
    expect(editor.locator(".range-note")).to_contain_text("Свет")
    bar = editor.locator(".canvas-toolbar")
    field.press("Control+i")
    expect(bar.get_by_role("button", name="Курсив", exact=True)).to_have_attribute("aria-pressed", "true")
    bar.get_by_role("button", name="Увеличить шрифт").click()
    bar.locator(".font-current").click()
    search = bar.get_by_label("Поиск шрифта", exact=True)
    search.fill("Lora")
    search.press("Enter")
    bar.get_by_role("button", name="Подчёркнутый", exact=True).click()
    bar.get_by_role("button", name="Цвет текста", exact=True).click()
    bar.locator('input[aria-label="Цвет"]').fill("#88ccff")
    page.keyboard.press("Escape")
    shot("fragment")
    button("Сохранить").click()
    expect(editor.locator(".studio-save-status")).to_have_text("Слайд сохранён")
    first = state()["plan"][0]
    run, = first["style"]["composition"]["primary"]["runs"]
    assert run["size"] == 79 and run["font"] == "Lora", run
    assert run["italic"] and run["underline"] and run["color"] == "#88ccff" and run["start"] == 0
    button("К показу").click()
    choose(0, "Быстрое редактирование")
    expect(entry.locator("span").first).to_have_css("font-style", "italic")
    entry.press("Control+End")
    page.keyboard.insert_text("!")
    page.keyboard.press("Control+s")
    expect(quick).to_have_count(0)
    assert state()["plan"][0]["style"] == first["style"]
    choose(0, "Переразбить песню")
    flow = page.locator(".reflow-dialog")
    expect(flow.get_by_role("button", name="2", exact=True)).to_have_attribute("aria-pressed", "true")
    flow.get_by_role("button", name="4", exact=True).click()
    expect(flow.locator(".song-card")).to_have_count(1)
    shot("reflow")
    flow.get_by_role("button", name="В черновик").click()
    button("Отменить").click()
    expect(button("Сохранить")).to_be_disabled()
    button("Повторить").click()
    button("Сохранить").click()
    expect(editor.locator(".studio-save-status")).to_contain_text("сохранены")
    merged = state()["plan"][0]
    assert merged["text"].endswith("дружно!\n" + second["text"])
    assert merged["style"]["composition"]["primary"]["runs"] == [run]
    assert merged["style"]["composition"]["additional"][0]["text"] == pair["text"] + "\n" + pair["text"]
    button("К показу").click()
    choose(1, "Редактировать слайд")
    button("Свободная компоновка…").click()
    shot("free")
    button("Создать объекты").click()
    expect(editor.locator(".canvas-object")).to_have_count(2)
    button("Добавить текст").click()
    field.fill("Вход свободный")
    button("К показу").click()
    editor.get_by_role("button", name="Сохранить и выйти").click()
    expect(editor).to_have_count(0)
    after = state()
    notice = after["plan"][1]
    assert notice["kind"] == "text" and notice["reference"] == plain["reference"]
    assert notice["style"]["composition"]["additional"][1]["text"] == "Вход свободный"
    choose(0, "Копировать стиль текста")
    choose(1, "Вставить стиль текста")
    quick.get_by_role("button", name="Применить").click()
    expect(quick).to_have_count(0)
    pasted = state()["plan"][1]
    assert pasted["style"]["composition"]["primary"]["font"] == "Arial"
    assert pasted["text"] == notice["text"] and pasted["style"]["composition"]["additional"] == notice["style"]["composition"]["additional"]
    assert "runs" not in pasted["style"]["composition"]["primary"]
    choose(1, "Удалить слайд")
    quick.get_by_role("button", name="Отмена").click()
    assert state()["plan"][1] == pasted
    choose(1, "Быстрое редактирование")
    quick.locator("select").select_option("1")
    entry.fill("Начало в 11:30")
    quick.get_by_role("button", name="Сохранить").click()
    expect(quick).to_have_count(0)
    after = state()
    assert after["plan"][1]["reference"] == "Начало в 11:30"
    assert after["program"] == before["program"] and after["outputs"] == before["outputs"]
    choose(1, "Удалить слайд")
    quick.get_by_role("button", name="Удалить", exact=True).click()
    expect(quick).to_have_count(0)
    assert all(s["id"] != "notice" for s in state()["plan"])
    assert state()["program"] == before["program"]
    send(api, "arm", value=True)
    send(api, "screen", surface="audience", value=True)
    send(api, "publish", targets="program", slide_id="welcome")
    page.goto("/display/audience")
    live = page.locator(".song-box").first
    expect(live).to_have_text(merged["text"])
    expect(live.locator(".canvas-copy > span").first).to_have_css("color", "rgb(136, 204, 255)")
    expect(live.locator(".canvas-copy > span").last).to_have_css("color", "rgb(255, 255, 255)")
    send(api, "screen", surface="obs", value=True)
    page.goto("/display/obs")
    expect(page.locator(".lower-third p")).to_have_text(merged["text"])
    expect(page.locator(".lower-third p span")).to_have_count(0)
    page.goto("about:blank")
