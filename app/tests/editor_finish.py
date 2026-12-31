"""Контекстный выбор, примерка валиком и настройки эффектов на двух слайдах."""

from playwright.sync_api import expect


def check_finish(page, send, open_editor, shots):
    api = page.request
    translation = "Үйіміз нұрға толды\nБірге ән айтамыз"
    primary = dict(x=310, y=70, width=1300, height=100, font="Montserrat", size=76,
                   bold=True, color="#ffeecc", sizing="auto")
    other = dict(primary, text=translation, y=380, font="Arial", size=42, bold=False, color="#ffffff")
    layout = dict(width=1920, height=720, primary=primary, additional=[other])
    for slide in ("welcome", "prayer"):
        send(api, "edit", slide_id=slide, section="Куплет", material=dict(
            title="Начало", text="Свет наполняет наш дом", kind="song", style=dict(composition=layout)))
    before = api.get("/api/live/audience").json()["material"]
    page.goto("/")
    open_editor(page)
    editor = page.locator(".studio-editor")
    canvas = editor.locator(".studio-canvas")
    toolbar = editor.locator(".canvas-toolbar")
    target = canvas.locator(".song-box").nth(1)

    def button(name):
        return editor.get_by_role("button", name=name, exact=True)

    button("Только этот").click()
    first, second = button("Текст 1 на холсте"), button("Текст 2 на холсте")
    roller = button("Копировать стиль")
    page.evaluate("document.fonts.ready")
    expect(toolbar).to_contain_text("Добавить текст")
    original = canvas.bounding_box()
    first.click()
    expect(toolbar).to_be_visible()
    assert canvas.bounding_box() == original
    canvas.click(position={"x": 10, "y": 10})
    expect(toolbar).to_contain_text("Добавить текст")
    assert canvas.bounding_box() == original
    first.click()
    roller.click()
    second.hover()
    expect(roller).to_have_attribute("aria-pressed", "true")
    assert "url(" in second.evaluate("n => getComputedStyle(n).cursor")
    expect(target).to_have_css("color", "rgb(255, 238, 204)")
    page.evaluate("document.fonts.ready")
    expect(target).to_have_text(translation)
    expect(button("Сохранить")).to_be_disabled()
    page.wait_for_function("""() => {
      const b = document.querySelectorAll('.studio-canvas .song-box')[1]
      const copy = b.querySelector('.canvas-copy')
      return copy.offsetHeight <= 2 * parseFloat(getComputedStyle(b).lineHeight) + 1
    }""")
    page.keyboard.press("Escape")
    expect(target).to_have_css("color", "rgb(255, 255, 255)")
    expect(editor).to_be_visible()
    roller.click()
    second.click()
    expect(roller).to_have_attribute("aria-pressed", "false")
    expect(target).to_have_css("color", "rgb(255, 238, 204)")
    page.keyboard.press("Control+z")
    expect(target).to_have_css("color", "rgb(255, 255, 255)")
    expect(button("Сохранить")).to_be_disabled()

    first.click()
    page.evaluate("() => { window.EyeDropper = class { async open() { return {sRGBHex: '#44bb33'} } } }")
    button("Эффекты").click()
    expect(editor.locator(".studio-navigator")).to_be_hidden()
    button("Тень").click()
    editor.get_by_label("Направление, ° · Тень", exact=True).fill("-47")
    editor.get_by_label("Размытие · Тень", exact=True).fill("26")
    button("Эхо").click()
    button("Пипетка · Эхо").click()
    expect(editor.get_by_label("Цвет · Эхо", exact=True)).to_have_value("#44bb33")
    button("Изогнуть").click()
    bend = editor.get_by_label("Изгиб · Текст", exact=True)
    bend.fill("0")
    bend.fill("-45")
    letters = canvas.locator(".curve-label text")
    expect(letters).to_be_visible()
    button("Контур").click()
    expect(letters).to_have_css("fill", "rgba(0, 0, 0, 0)")
    expect(letters).to_have_css("stroke", "rgb(166, 208, 255)")
    page.keyboard.press("Control+z")
    expect(letters).to_have_css("fill", "rgb(255, 238, 204)")
    if shots:
        shots.mkdir(parents=True, exist_ok=True)
        page.screenshot(path=shots / "curve.png")
    button("Анимация").click()
    button("Печать").click()
    button("Закрыть панель").click()
    page.keyboard.press("Control+s")
    expect(editor.locator(".studio-save-status")).to_have_text("Слайд сохранён")
    roller.click()
    editor.locator(".studio-slide-entry button").nth(1).click()
    second.hover()
    expect(target).to_have_attribute("data-entrance", "type")
    expect(button("Сохранить")).to_be_disabled()
    second.click()
    button("Сохранить").click()
    expect(editor.locator(".studio-save-status")).to_have_text("Слайд сохранён")
    slides = api.get("/api/state").json()["plan"]
    source = slides[0]["style"]["composition"]["primary"]
    copied = slides[1]["style"]["composition"]["additional"][0]
    assert copied["text"] == translation and copied["y"] == other["y"]
    assert copied["effects"] == source["effects"]
    assert copied["effects"]["accent"]["color"] == "#44bb33"
    assert copied["effects"]["shadow"]["angle"] == -47 and copied["effects"]["shadow"]["blur"] == 26
    assert copied["effects"]["curve"] == -45 and copied["entrance"] == "type"
    assert api.get("/api/live/audience").json()["material"] == before
    editor.locator(".studio-slide-entry button").first.click()
    editor.locator(".similar-controls button").first.click()
    button("К показу").click()
    send(api, "arm", value=True)
    send(api, "screen", surface="audience", value=True)
    send(api, "publish", targets="program", slide_id="welcome")
    page.goto("/display/audience")
    shown = page.locator(".song-box").first
    expect(shown).to_have_css("animation-name", "song-type")
    expect(shown.locator(".curve-label textPath")).to_have_text("Свет наполняет наш дом")
    expect(shown.locator(".curve-label text")).to_have_css("fill", "rgb(255, 238, 204)")
    page.goto("about:blank")
    send(api, "arm", value=False)
