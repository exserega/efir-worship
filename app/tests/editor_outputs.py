"""Показ с двух кнопок редактора на изолированных выходах."""
from playwright.sync_api import expect


def check_editor_outputs(page, send, open_editor, shots):
    api = page.request
    send(api, "arm", value=False)
    source = api.get("/api/state").json()
    current = source["plan"][0]
    assert current["id"] == "welcome"
    page.set_viewport_size(dict(width=1920, height=1080))
    page.goto("/")
    open_editor(page)
    editor = page.locator(".studio-editor")
    controls = editor.locator(".editor-outputs")
    audience = controls.locator('[data-surface="audience"] button').first
    stage = controls.locator('[data-surface="stage"] button').first
    update = lambda label: controls.get_by_role("button", name="Обновить слайд " + label)
    live = lambda surface: api.get("/api/live/" + surface).json()
    audience.click()
    expect(audience).to_have_attribute("aria-pressed", "true")
    expect(controls.locator(".refresh-slide")).to_have_count(0)
    assert live("stage")["mode"] == live("obs")["mode"] == "offline"
    original = live("audience")["material"]
    editor.get_by_role("button", name="Разбивка", exact=True).click()
    editor.locator(".grid-line").first.dblclick()
    editor.locator(".canvas-entry").fill("Новый кадр")
    page.keyboard.press("Escape")
    expect(update("в зале")).to_be_visible()
    assert live("audience")["material"] == original
    page.keyboard.press("Control+z")
    expect(controls.locator(".refresh-slide")).to_have_count(0)
    page.keyboard.press("Control+y")
    stage.click()
    expect(stage).to_have_attribute("aria-pressed", "true")
    expect(update("на сцене")).to_have_count(0)
    assert live("stage")["material"]["text"] == "Новый кадр"
    assert api.get("/api/state").json()["plan"][0]["text"] == current["text"]
    editor.locator(".grid-line").first.dblclick()
    editor.locator(".canvas-entry").fill("После правки")
    page.keyboard.press("Escape")
    expect(controls.locator(".refresh-slide")).to_have_count(2)
    if shots:
        page.screenshot(path=shots / "outputs.png")
    page.keyboard.press("Control+s")
    expect(editor.get_by_role("button", name="Сохранить", exact=True)).to_be_disabled()
    assert live("audience")["material"] == original
    update("в зале").click()
    expect(update("в зале")).to_have_count(0)
    assert live("audience")["material"]["text"] == "После правки"
    assert live("stage")["material"]["text"] == "Новый кадр"
    update("на сцене").click()
    expect(controls.locator(".refresh-slide")).to_have_count(0)
    assert live("stage")["material"]["text"] == "После правки"
    editor.locator(".grid-line").first.click()
    italic = editor.get_by_role("button", name="Курсив", exact=True)
    italic.click()
    expect(controls.locator(".refresh-slide")).to_have_count(2)
    italic.click()
    expect(controls.locator(".refresh-slide")).to_have_count(0)
    audience.click()
    expect(audience).to_have_attribute("aria-pressed", "false")
    assert live("audience")["material"] is None
    assert live("stage")["material"]["text"] == "После правки"
    assert live("obs")["mode"] == "offline"
    audience.click()
    expect(audience).to_have_attribute("aria-pressed", "true")
    assert live("audience")["material"]["text"] == "После правки"
    assert api.get("/api/state").json()["program"] == source["program"]
