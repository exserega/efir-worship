"""Сверяем «Подобные» с реальными переносами в двух рамках, а не с данными модели."""

from playwright.sync_api import expect


def check_lines(page, send, open_editor, drag, shots):
    api = page.request
    state = lambda: api.get("/api/state").json()
    original = state()
    two = ("Над рекой\nНовый день", "Жаңа күн\nЖарық таң")
    three = ("Бір\nЕкі\nҮш", "Раз\nДва\nТри")
    # При 1920×1080 на Windows последнее слово каждой первой строки
    # помещается в исходном кадре, но переносится в уменьшенной карточке.
    edge = ("ЖОҒАЛ, ШАЙТАН, БИЛІГІҢ ЖОҚ ЕНДІ,\nМЕН ТІРІМІН – ПЕРДЕ ДЕ ТҮРІЛДІ.",
            "ПРОЧЬ, САТАНА, ТВОЕЙ ВЛАСТИ НЕТ!\nЯ БУДУ ЖИТЬ, ВЕДЬ ЗАВЕСЫ НЕТ")
    slides = []
    for i, (text, translation) in enumerate([
        edge, two, three, (two[0], three[1]), (three[0], two[1]),
        (two[0], "Раз\nДва\nТри\nЧетыре"), two, three,
    ]):
        box = dict(x=120, y=80, width=1181.47, height=136, size=69.7, font="Times New Roman",
                   color="#ffffff", caps=True, align="center", vertical="center",
                   line_height=.975, tracking=-3, sizing="wrap")
        lower = dict(box, y=340, width=646.08, height=80, size=40.6, text=translation)
        layout = dict(width=1920, height=720, primary=box, additional=[lower])
        slides.append(dict(id="welcome" if not i else f"rows-{i}", kind="song", section="Куплет",
                           title="Два языка", song_id="song",
                           text=text, style=dict(composition=layout, theme="black")))
    slides[-1]["song_id"] = "other"
    send(api, "save_deck", presentation_id=original["library"]["presentation_id"],
         before=original["plan"], slides=slides)
    before = state()
    page.set_viewport_size(dict(width=1920, height=1080))
    page.goto("/")
    open_editor(page)
    editor = page.locator(".studio-editor")
    button = lambda name: editor.get_by_role("button", name=name, exact=True)
    pattern = editor.locator(".similar-pattern")
    card = lambda i: editor.locator(f'.grid-card[data-card="{i}"]')
    line = lambda i, block: card(i).locator(".grid-line").nth(block)

    def capture(name):
        if shots:
            page.screenshot(path=shots / ("lines-" + name + ".png"))

    def visible():
        return editor.locator(".grid-card").evaluate_all("""cards => cards.map(card =>
            [...card.querySelectorAll('.grid-line, .canvas-entry')].map(line => {
                const range = document.createRange()
                range.selectNodeContents(line)
                return new Set([...range.getClientRects()].filter(r => r.width > 0).map(r => r.top)).size
            }).join(' + ')
        )""")

    def verify(index=0):
        patterns = visible()
        expect(pattern).to_have_text("Строки " + patterns[index])
        matching = [i for i in range(len(slides) - 1) if i != index and patterns[i] == patterns[index]]
        expect(button("Подобные · " + str(len(matching) + 1))).to_be_visible()
        for i in range(len(slides)):
            expect(card(i).locator(".similar-mark:not(.solo)")).to_have_count(int(i in matching))
        return matching

    button("Разбивка").click()
    line(0, 0).click()
    page.evaluate("document.fonts.ready")
    # В предыдущем сценарии оператор мог сохранить «Только этот» для welcome.
    editor.get_by_role("button", name="Подобные ·").click()
    capture("initial")
    matches = verify()
    # Результат перетаскивания должен совпадать с видимой схемой уже при первом жесте.
    pos = lambda i: card(i).locator(".song-box").last.evaluate("e => e.style.top")
    initial = [pos(i) for i in range(len(slides))]
    drag(page, line(0, 1), 0, 18)
    assert [i for i, y in enumerate(initial) if pos(i) != y] == [0, *matches]
    page.keyboard.press("Control+z")
    assert [pos(i) for i in range(len(slides))] == initial
    line(1, 1).click()
    matches = verify(1)
    assert 6 in matches and 2 not in matches
    drag(page, line(1, 1), 0, 18)
    assert [i for i, y in enumerate(initial) if pos(i) != y] == sorted([1, *matches])
    capture("reverse")
    page.keyboard.press("Control+z")
    assert [pos(i) for i in range(len(slides))] == initial
    line(0, 0).click()
    page.locator(".editor-rail").get_by_role("button", name="Слайд", exact=True).click()
    matches = verify()
    expected = visible()[0]
    button("Перенести оформление…").click()
    expect(editor.locator(".style-scope b")).to_have_text(expected)
    expect(button(f"К подобным · {len(matches)}")).to_be_visible()
    page.keyboard.press("Escape")
    if not button("Кадры").is_visible():
        button("Слайды").click()
    for width in (1366, 2560, 3440, 1920):
        page.set_viewport_size(dict(width=width, height=1080 if width == 1920 else 900))
        verify()
    for action in ("Увеличить слайды", "Уменьшить слайды"):
        button(action).click()
        verify()
    line(0, 0).click()
    page.locator(".grid-width[data-edge=e]").press("ArrowLeft")
    verify()
    page.keyboard.press("Control+z")
    verify()
    button("Увеличить шрифт").click()
    verify()
    page.keyboard.press("Control+z")
    verify()

    # Меняем каждый язык отдельно и сразу после ввода двигаем нижний блок.
    for block in (0, 1):
        line(0, block).dblclick()
        entry = card(0).locator(".canvas-entry")
        for words in (three[block], two[block], three[block]):
            entry.fill(words)
            verify()
        page.keyboard.press("Escape")
    assert verify() == [2]
    capture("edited")
    initial = [pos(i) for i in range(len(slides))]
    drag(page, line(0, 1), 0, 20)
    assert [i for i, y in enumerate(initial) if pos(i) != y] == [0, 2]
    page.keyboard.press("Control+z")
    assert [pos(i) for i in range(len(slides))] == initial
    page.keyboard.press("Control+y")
    assert verify() == [2]
    button("Кадры").click()
    expect(pattern).to_have_text("Строки 3 + 3")
    expect(button("Подобные · 2")).to_be_visible()
    button("Текст 2 на холсте").click()
    button("Текст 2 на холсте").press("ArrowDown")
    button("Сохранить").click()
    expect(button("Сохранить")).to_be_disabled()
    saved = state()
    assert saved["outputs"] == before["outputs"] and saved["program"] == before["program"]
    assert [i for i, s in enumerate(saved["plan"]) if s != before["plan"][i]] == [0, 2]
    for i in (0, 2):
        lower = saved["plan"][i]["style"]["composition"]["additional"][0]
        assert lower["y"] > 340 and lower["text"] == three[1]
    button("К показу").click()
