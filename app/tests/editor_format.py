"""Проверка шрифтов, оформления и переноса макета между разными слайдами."""
from copy import deepcopy
from pathlib import Path

from playwright.sync_api import expect


def check_format(page, send, open_editor, shots):
    api = page.request
    base = dict(x=460, y=45, width=1000, height=110, size=54, font="Arial", color="#ffffff")
    source = dict(width=1920, height=720, primary=base, additional=[{**base, "y": 450, "text": "Вторая"}])
    target = dict(width=1920, height=720, primary={**base, "y": 70},
                  additional=[{**base, "y": 385, "text": "Другая"}, {**base, "y": 480, "text": "Перевод"}])
    for key, layout, title in (("welcome", source, "Начало"), ("prayer", target, "Песня")):
        send(api, "edit", slide_id=key, section="Куплет", material=dict(
            title=title, text="Свет наполняет наш дом", kind="song", style=dict(composition=layout)))
    check_quick_format(page, send, shots)
    before = api.get("/api/live/audience").json()["material"]
    page.goto("/")
    open_editor(page)
    editor = page.locator(".studio-editor")
    box = editor.locator(".studio-canvas .song-box").first

    def button(name):
        return editor.get_by_role("button", name=name, exact=True)

    def close_menu():
        page.keyboard.press("Escape")
        expect(editor).to_be_visible()

    expect(button("Кадры")).to_have_attribute("aria-pressed", "true")
    expect(editor.locator(".canvas-toolbar")).to_contain_text("Добавить текст")
    button("Текст 1 на холсте").click()
    button("Увеличить шрифт").click()
    expect(editor.get_by_label("Размер, px")).to_have_value("55")
    button("Уменьшить шрифт").click()
    button("Курсив").click()
    button("Подчёркнутый").click()
    button("Зачёркнутый").click()
    expect(box).to_have_css("font-style", "italic")
    expect(box).to_have_css("text-decoration-line", "underline line-through")
    button("Выравнивание текста").click()
    button("Слева").click()
    close_menu()
    expect(box).to_have_css("text-align", "left")
    button("Список").click()
    button("Нумерованный").click()
    expect(box).to_have_text("1. Свет наполняет наш дом")
    button("Без списка").click()
    close_menu()
    expect(box).to_have_text("Свет наполняет наш дом")
    button("Интервалы").click()
    editor.get_by_label("Между строками", exact=True).fill("1.3")
    close_menu()
    button("Прозрачность").click()
    editor.get_by_label("Непрозрачность текста").fill("67")
    close_menu()
    expect(box).to_have_css("opacity", "0.67")
    button("Анимация").click()
    button("Снизу вверх").click()
    close_menu()
    expect(box).to_have_attribute("data-entrance", "rise")

    assert api.post("/api/fonts/local", data=b"broken").status == 400
    font = Path(__file__).resolve().parents[1] / "frontend/node_modules/@fontsource/pacifico/files/pacifico-cyrillic-400-normal.woff2"
    editor.locator(".font-current").click()
    button("Рукописные").click()
    expect(button("Pacifico")).to_be_visible()
    if shots:
        page.screenshot(path=shots / "font-options.png")
    menu = editor.locator(".font-menu:visible")
    expect(menu.locator(".font-list h4").filter(has_text="Добавленные")).to_have_count(0)
    with page.expect_file_chooser() as chosen:
        button("Загрузить шрифты").click()
    assert chosen.value.is_multiple()
    other = font.parents[2] / "russo-one/files/russo-one-cyrillic-400-normal.woff2"
    chosen.value.set_files([
        dict(name=font.name, mimeType="font/woff2", buffer=font.read_bytes()),
        dict(name="Повреждён.ttf", mimeType="font/ttf", buffer=b"broken"),
        dict(name=other.name, mimeType="font/woff2", buffer=other.read_bytes()),
        dict(name="Копия.woff2", mimeType="font/woff2", buffer=font.read_bytes()),
    ])
    expect(menu.locator(".font-import [role=status]")).to_contain_text("Добавлено 2 · Уже есть 1")
    expect(menu.locator(".font-import details")).to_contain_text("Повреждён.ttf")
    local = api.get("/api/fonts/local").json()
    assert len(local) == 2 and api.post("/api/fonts/local", data=font.read_bytes()).json() == local[0]
    assert api.get("/api/fonts/local").json() == local
    expect(menu.locator(".font-list h4")).to_have_text("Добавленные")
    expect(menu.locator(".font-list button")).to_have_count(2)
    button("Новая группа").click()
    menu.get_by_label("Название группы").fill("Для песен")
    menu.locator(".font-members input").first.check()
    button("Создать").click()
    expect(menu.locator(".font-list button")).to_have_count(1)
    extra = font.parents[2] / "lobster/files/lobster-cyrillic-400-normal.woff"
    menu.locator(".font-import input").set_input_files([other, extra])
    expect(menu.locator(".font-list button")).to_have_count(3)
    expect(menu.locator(".font-import [role=status]")).to_contain_text("В группу «Для песен» добавлено 2 · Новых файлов 1")
    button("Изменить группу").click()
    menu.get_by_label("Название группы").fill("Хор")
    menu.get_by_label("Поиск шрифта для группы").fill("Lobster")
    menu.locator(".font-members input:checked").uncheck()
    menu.get_by_role("button", name="Сохранить", exact=True).click()
    expect(menu.locator(".font-list h4")).to_have_text("Хор")
    expect(menu.locator(".font-list button")).to_have_count(2)
    if shots:
        page.screenshot(path=shots / "font-group.png")
    menu.locator(".font-list button").filter(has_text="Pacifico").click()
    expect(box).to_have_css("font-family", "Efir-" + local[0].split(" · ")[1] + ", Arial, sans-serif")
    page.locator(".editor-rail").get_by_role("button", name="Слайд", exact=True).click()
    button("Перенести оформление…").click()
    popup = editor.locator(".style-dialog")
    popup.get_by_label("По высоте текста").uncheck()
    expect(popup.locator(".overlap-warning")).to_be_visible()
    expect(popup.locator(".primary")).to_be_disabled()
    popup.get_by_label("Какие блоки оформить").select_option("all")
    expect(popup.locator(".style-previews input").first).to_be_disabled()
    popup.get_by_label("Какие блоки оформить").select_option("matching")
    popup.get_by_label("Оформление текста").uncheck()
    popup.locator(".style-previews input").first.check()
    popup.locator(".primary").click()
    button("Отменить").click()
    expect(editor.locator(".studio-save-status")).to_have_text("Есть правки")
    button("Повторить").click()
    button("Сохранить").click()
    expect(editor.locator(".studio-save-status")).to_have_text("Слайды сохранены")
    first, second = [item["style"]["composition"] for item in api.get("/api/state").json()["plan"][:2]]
    assert first["primary"]["font"] == local[0] and first["primary"]["opacity"] == 67
    assert first["primary"]["entrance"] == "rise" and first["primary"]["line_height"] == 1.3
    assert second["primary"]["font"] == "Arial" and second["primary"]["y"] == 45
    assert [row["y"] for row in second["additional"]] == [450, 480]
    assert [row["text"] for row in second["additional"]] == ["Другая", "Перевод"]
    assert api.get("/api/live/audience").json()["material"] == before
    button("К показу").click()
    send(api, "arm", value=True)
    send(api, "screen", surface="audience", value=True)
    send(api, "publish", targets="program", slide_id="welcome")
    screen = page.context.new_page()
    screen.goto("/display/audience")
    shown = screen.locator(".song-box").first
    expect(shown).to_have_css("animation-name", "song-rise")
    expect(shown).to_have_css("opacity", "0.67")
    assert shown.evaluate("""async node => {
        await document.fonts.ready
        return [...document.fonts].some(f => f.family.startsWith('Efir-') && f.status === 'loaded')
    }""")
    screen.emulate_media(reduced_motion="reduce")
    expect(shown).to_have_css("animation-name", "none")
    screen.goto("about:blank")
    screen.close()
    page.reload()
    open_editor(page)
    button("Вставка").click()
    button("Песня").click()
    song = editor.locator(".song-dialog")
    song.locator(".font-current").click()
    added = song.locator(".font-list section").filter(has_text="Добавленные")
    expect(added.locator("button")).to_have_count(3)
    expect(added).to_contain_text("Pacifico")
    song.get_by_label("Группа шрифтов").select_option(label="Хор · 2")
    expect(song.locator(".font-list button")).to_have_count(2)
    song.get_by_role("button", name="Изменить группу").click()
    song.get_by_role("button", name="Удалить группу").click()
    song.get_by_role("button", name="Удалить", exact=True).click()
    expect(added.locator("button")).to_have_count(3)
    assert len(api.get("/api/fonts/local").json()) == 3
    check_families(song, api, send, font.parents[2], shots)
    send(api, "arm", value=False)
    page.goto("about:blank")


def check_quick_format(page, send, shots):
    api = page.request
    original = api.get("/api/state").json()
    presentation = original["library"]["presentation_id"]
    slides = deepcopy(original["plan"][:2])

    def primary(slide):
        return slide["style"]["composition"]["primary"]

    for slide, size, color in zip(slides, (62, 70), ("#ffaa44", "#99ddff")):
        primary(slide)["runs"] = [dict(start=0, end=4, size=size, color=color)]
    before = send(api, "save_deck", presentation_id=presentation, before=original["plan"], slides=slides)
    page.goto("/")
    panel = page.locator(".quick-format")
    trigger = page.locator(".text-quick")
    scopes = panel.locator(".format-scope button")
    tags = panel.get_by_role("group", name="Отличия этого слайда")
    italic = panel.locator(".text-tools").get_by_role("button", name="Курсив", exact=True)

    def button(name):
        return panel.get_by_role("button", name=name, exact=True)

    trigger.click()
    count = len({item["presentation_id"] for item in before["library"]["items"] if item.get("presentation_id")})
    expect(scopes).to_have_text(["Песня · 2", f"Плейлист · {count}", "Слайд"])
    expect(scopes.first).to_have_attribute("aria-pressed", "true")
    expect(button("К песне")).to_be_disabled()
    button("Слайд").click()
    italic.click()
    button("К слайду").click()
    expect(panel).to_have_count(0)
    saved = api.get("/api/state").json()
    assert primary(saved["plan"][0])["italic"] and not primary(saved["plan"][1]).get("italic")

    trigger.press("Enter")
    tag = tags.get_by_role("button", name="Курсив", exact=True)
    expect(tag).to_have_attribute("aria-pressed", "true")
    expect(button("К песне")).to_be_enabled()
    expect(button("Сбросить")).to_be_disabled()
    if shots:
        panel.screenshot(path=shots / "format-song.png")
    tag.press("Space")
    expect(tag).to_have_attribute("aria-pressed", "false")
    expect(button("К песне")).to_be_disabled()
    assert api.get("/api/state").json()["plan"] == saved["plan"]
    button("Сбросить").click()
    expect(tag).to_have_attribute("aria-pressed", "true")
    italic.click()
    expect(tags).to_have_count(0)
    button("Сбросить").click()
    tag.click()
    button("Полужирный").click()
    button("К песне").click()
    expect(panel).to_have_count(0)
    for slide in slides:
        primary(slide)["bold"] = True
    primary(slides[0])["italic"] = True
    assert api.get("/api/state").json()["plan"] == slides

    trigger.click()
    expect(tag).to_have_attribute("aria-pressed", "true")
    scopes.nth(1).click()
    whole = panel.get_by_role("checkbox", name="Перенести весь вид этого слайда", exact=True)
    expect(whole).not_to_be_checked()
    expect(button("К плейлисту")).to_be_disabled()
    whole.check()
    expect(button("К плейлисту")).to_be_enabled()
    button("Сбросить").click()
    expect(whole).not_to_be_checked()
    scopes.first.click()
    viewport = page.viewport_size
    page.set_viewport_size({"width": 390, "height": 768})
    panel.locator("summary").filter(has_text="Эффекты").click()
    button("К песне").scroll_into_view_if_needed()
    assert panel.evaluate("el => el.scrollWidth <= el.clientWidth && el.getBoundingClientRect().bottom <= innerHeight")
    if shots:
        panel.screenshot(path=shots / "format-song-narrow.png")
    page.route("**/api/commands", lambda route: route.fulfill(
        status=503, json={"detail": "Ошибка сохранения"}), times=1)
    button("К песне").click()
    expect(panel.get_by_role("alert")).to_be_visible()
    expect(tag).to_have_attribute("aria-pressed", "true")
    assert api.get("/api/state").json()["plan"] == slides
    button("К песне").click()
    expect(panel).to_have_count(0)
    after = api.get("/api/state").json()
    for slide in slides:
        primary(slide)["italic"] = True
    assert after["plan"] == slides
    assert after["program"] == before["program"] and after["outputs"] == before["outputs"]
    page.goto("about:blank")
    page.set_viewport_size(viewport)
    send(api, "save_deck", presentation_id=presentation, before=after["plan"], slides=original["plan"])


def check_families(song, api, send, source, shots):
    # У PT Sans нет Medium. Проверяем выбор Regular и конкретного файла Italic.
    menu = song.locator(".font-menu")
    files = sorted((source / "pt-sans/files").glob("pt-sans-cyrillic-[47]00-*.woff2"))
    assert len(files) == 4
    menu.locator(".font-import input").set_input_files(files)
    expect(menu.locator(".font-import [role=status]")).to_contain_text("Добавлено 4")
    faces = api.get("/api/fonts/faces").json()
    assert sorted(f["name"] for f in faces) == sorted(api.get("/api/fonts/local").json())
    variants = [f for f in faces if f["family"] == "PT Sans"]
    assert sorted((f["weight"], f["italic"]) for f in variants) == [(400, False), (400, True), (700, False), (700, True)]
    row = menu.locator(".font-family-head")
    expect(row).to_have_count(1)
    expect(row).to_contain_text("Regular")
    toggle = row.get_by_role("button", name="Начертания PT Sans")
    toggle.press("Enter")
    expect(menu.locator(".font-variants button")).to_have_count(4)
    if shots:
        song.page.screenshot(path=shots / "font-family.png")
    toggle.click()
    expect(menu.locator(".font-variants button")).to_have_count(0)
    row.get_by_role("button", name="PT Sans", exact=True).click()
    regular = next(f for f in variants if not f["italic"] and f["weight"] == 400)
    expect(song.locator(".font-current")).to_have_text(regular["name"].split(" · ")[0])
    song.locator(".font-current").click()
    search = menu.get_by_label("Поиск шрифта", exact=True)
    search.fill("PT Sans Bold Italic")
    expect(menu.locator(".font-variants button")).to_have_count(1)
    search.press("Enter")
    italic = next(f for f in variants if f["italic"] and f["weight"] == 700)
    expect(song.locator(".font-current")).to_have_text(italic["name"].split(" · ")[0])
    song.locator(".font-current").click()
    expect(row.get_by_role("button", name="PT Sans", exact=True)).to_have_attribute("aria-pressed", "true")
    menu.get_by_role("button", name="Новая группа").click()
    menu.get_by_label("Название группы").fill("Начертания")
    members = menu.locator(".font-members section").filter(has_text="Добавленные")
    members.get_by_role("checkbox", name="PT Sans", exact=True).check()
    members.get_by_role("button", name="Начертания PT Sans").click()
    choices = members.locator(".font-variants input")
    expect(choices).to_have_count(4)
    expect(members.locator(".font-variants input:checked")).to_have_count(4)
    choices.first.uncheck()
    menu.get_by_role("button", name="Создать").click()
    expect(menu.locator(".font-list h4")).to_have_text("Начертания")
    menu.get_by_role("button", name="Начертания PT Sans").click()
    expect(menu.locator(".font-variants button")).to_have_count(3)
    song.page.keyboard.press("Escape")
    song.get_by_label("Текст песни", exact=True).fill("Испытание гарнитуры")
    before = api.get("/api/state").json()
    song.get_by_role("button", name="Добавить слайды").click()
    editor = song.page.locator(".studio-editor")
    editor.get_by_role("button", name="Сохранить", exact=True).click()
    expect(editor.locator(".studio-save-status")).to_have_text("Слайд сохранён")
    after = api.get("/api/state").json()
    inserted = next(s for s in after["plan"] if s["text"] == "Испытание гарнитуры")
    assert inserted["style"]["composition"]["primary"]["font"] == italic["name"]
    assert before["program"] == after["program"] and before["outputs"] == after["outputs"]
    song.page.goto("about:blank")
    send(api, "save_deck", presentation_id=after["library"]["presentation_id"],
         before=after["plan"], slides=before["plan"])
