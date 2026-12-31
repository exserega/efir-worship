"""Подгонка импортированных рамок, центр и интервалы на песнях с разной длиной текста."""

from playwright.sync_api import expect


def check_adaptive(page, send, open_editor, drag, shots):
    api = page.request
    state = api.get("/api/state").json()
    live = api.get("/api/live/audience").json()["material"]
    texts = [
        ("Біз ән саламыз", "Мы поём"),
        ("Күн көкжиектен шығады\nЖарық жерге төгіледі", "Солнце встаёт\nСвет льётся на землю"),
        ("Жаңа күн", "Новый день", "A new day"),
        ("Жүрегім әнге толы\nЖарыққа қараймын", "Моё сердце поёт\nЯ смотрю на свет", "My heart sings\nI look to the light"),
        ("Біз бірге\nӘн саламыз", "Мы вместе"),
        ("Бірге ән салайық", "Давайте петь\nвместе"),
        ("Сенің нұрың\nЖол көрсетеді", "Твой свет"),
        ("Біз ән саламыз", "Мы поём"),
        ("Жаңа күн", "Новый день"),
        ("Жерге нұр төгілді", "Земля озарилась светом"),
        ("Таң атты", "Наступил рассвет"),
        ("\n".join(["Таң атты"] * 13), "Наступил рассвет"),
    ]
    slides = []
    for i, lines in enumerate(texts):
        primary = dict(x=47.32, y=29.83, width=1825.36, height=149.65, font="Arial", size=60,
                       color="#ffffff", align="center", vertical="bottom", caps=True)
        other = dict(x=94.64, y=197.51, width=1730.73, height=99.74, font="Arial", size=40,
                     color="#ffffff", align="center", vertical="top", text=lines[1])
        if i == 4:
            primary.update(x=104, width=640, align="left", bold=True, sizing="auto")
        if i == 7:
            primary.update(x=60, width=430, sizing="wrap")
        if i == 4:
            other.update(x=104, width=380, align="left", sizing="auto")
        extra = [other]
        if len(lines) > 2:
            extra.append(dict(other, y=340, size=34, text=lines[2]))
        layout = dict(width=1920, height=720, primary=primary, additional=extra)
        slides.append(dict(id="welcome" if i == 0 else f"a-{i}", section="Куплет 1" if i < 3 else
                           "Припев" if i < 6 else "Куплет 2", title=lines[0].splitlines()[0],
                           kind="song", song_id="adaptive", text=lines[0], style=dict(composition=layout)))
    send(api, "save_deck", presentation_id=state["library"]["presentation_id"], before=state["plan"], slides=slides)
    original = api.get("/api/state").json()["plan"]
    page.goto("/")
    page.set_viewport_size(dict(width=1920, height=1080))
    open_editor(page)
    editor = page.locator(".studio-editor")
    button = lambda label: editor.get_by_role("button", name=label, exact=True)
    card = lambda i: editor.locator(f'[data-card="{i}"]')
    line = lambda i: card(i).locator(".grid-line").first

    def shot(name):
        if shots:
            shots.mkdir(exist_ok=True, parents=True)
            page.evaluate("document.fonts.ready")
            page.screenshot(path=shots / (name + ".png"))

    assert button("Текст 1 на холсте").bounding_box()["width"] < 700
    expect(button("Сохранить")).to_be_disabled()
    button("Разбивка").click()
    expect(editor.locator(".grid-reset")).to_have_text("2 в ряд")
    assert card(2).bounding_box()["y"] == card(3).bounding_box()["y"]
    expect(card(3)).to_have_attribute("data-start", "true")
    line(0).click()
    expect(button("Подобные · 4")).to_have_attribute("aria-pressed", "true")
    shot("adaptive")
    page.keyboard.down("Alt")
    drag(page, line(0), 20, 7)
    page.keyboard.up("Alt")
    expect(editor.locator(".similar-controls [role=status]")).to_contain_text("Пропущено · 3")
    expect(editor.locator(".grid-caption b[data-changed=true]")).to_have_count(1)
    button("Отменить").click()
    drag(page, line(0), 20, -7)
    expect(button("Сохранить")).to_be_enabled()
    expect(editor.locator(".grid-caption b[data-changed=true]")).to_have_count(4)
    button("Отменить").click()
    expect(button("Сохранить")).to_be_disabled()
    button("Уменьшить слайды").click()
    expect(editor.locator(".grid-reset")).to_have_text("3 в ряд")
    assert card(2).bounding_box()["y"] == card(0).bounding_box()["y"]
    line(1).drag_to(line(0))
    expect(card(0).locator('.song-box')).to_have_count(3)
    button("Отменить").click()
    expect(editor.locator(".canvas-status")).not_to_contain_text("Строка перенесена")
    expect(card(1)).to_have_attribute("data-current", "true")
    line(0).click()
    button("Только этот").click()
    button("В центр").click()
    editor.get_by_label("Между блоками", exact=True).fill("36")
    button("Подобные · 4").click()
    for i in (1, 3):
        line(i).click(modifiers=["Control"])
    expect(card(0)).to_have_attribute("data-current", "true")
    shot("adaptive-selection")
    button("К выбранным · 2").click()
    dialog = page.locator(".style-dialog")
    expect(dialog.locator(".style-previews label")).to_have_count(2)
    expect(dialog.get_by_label("По высоте текста")).to_be_checked()
    shot("adaptive-preview")
    dialog.locator(".primary").click()
    page.keyboard.press("Control+z")
    expect(card(1).locator("b")).to_have_attribute("data-changed", "false")
    page.keyboard.press("Control+y")
    editor.locator(".grid-reset").click()
    shot("adaptive-result")
    button("Сохранить").click()
    expect(button("Сохранить")).to_be_disabled()
    saved = api.get("/api/state").json()["plan"]
    for i in (0, 1, 3):
        frame = saved[i]["style"]["composition"]
        blocks = [frame["primary"], *frame["additional"]]
        assert abs(blocks[0]["y"] + blocks[-1]["y"] + blocks[-1]["height"] - 720) < .1, (i, [(b["x"], b["y"], b["height"]) for b in blocks])
        for a, b in zip(blocks, blocks[1:]):
            assert abs(b["y"] - a["y"] - a["height"] - 36) < .1
        assert [saved[i]["text"], *[b["text"] for b in blocks[1:]]] == list(texts[i])
    assert saved[2] == original[2] and saved[4:] == original[4:]
    page.locator(".editor-rail").get_by_role("button", name="Слайд", exact=True).click()
    button("Перенести оформление…").click()
    expect(dialog.locator(".style-previews input").last).to_be_disabled()
    expect(dialog.locator(".style-previews label").last).to_contain_text("За краем")
    page.keyboard.press("Escape")
    line(4).click()
    page.locator(".editor-rail").get_by_role("button", name="Слайд", exact=True).click()
    button("Перенести оформление…").click()
    expect(dialog.locator(".style-scope b")).to_have_text("2 + 1")
    dialog.get_by_role("button", name="К подобным · 2").click()
    expect(dialog.locator(".style-previews label")).to_have_count(2)
    expect(dialog.locator(".style-previews label").first).to_contain_text("7.")
    expect(dialog.locator(".style-previews label").last).to_contain_text("8.")
    expect(dialog.locator(".style-previews label").last).not_to_contain_text("→")
    shot("adaptive-similar")
    dialog.locator(".primary").click()
    button("Сохранить").click()
    expect(button("Сохранить")).to_be_disabled()
    updated = api.get("/api/state").json()["plan"]
    for i, slide in enumerate(updated):
        if i not in (6, 7):
            assert slide == saved[i], i
        else:
            box = slide["style"]["composition"]["primary"]
            assert box["x"] == 104 and box["bold"] and box["align"] == "left"
            if i == 7:
                assert box["width"] == 430 and box["sizing"] == "wrap"
    editor.locator(".grid-reset").click()
    button("Увеличить слайды").click()
    expect(editor.locator(".grid-reset")).to_have_text("1 в ряд")
    editor.locator(".grid-reset").click()
    for w, h in [(1366, 768), (390, 844), (2560, 1440)]:
        page.set_viewport_size(dict(width=w, height=h))
        shot(f"adaptive-{w}")
        expect(editor.locator(".grid-move")).to_have_count(0)
        expect(card(4).locator(".grid-width")).to_have_count(2)
        assert editor.evaluate("e=>e.scrollWidth<=e.clientWidth")
    button("К показу").click()
    expect(editor).to_have_count(0)
    assert api.get("/api/live/audience").json()["material"] == live
