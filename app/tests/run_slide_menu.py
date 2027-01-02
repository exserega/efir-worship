"""Контекстное меню сетки, показ и автопереход на отдельной базе."""

import argparse
from base64 import b64decode
import io
import wave
from pathlib import Path
from uuid import uuid4

from playwright.sync_api import expect, sync_playwright

from run_catalog_browser import populate
from run_editor_browser import preview, send


def check(page, shots):
    api = page.request
    state = lambda: api.get("/api/state").json()
    tile = page.locator("#deck-slide-prayer")
    item = lambda name: page.get_by_role("menuitem", name=name, exact=True)
    dialog = page.locator(".slide-settings")
    button = lambda name: dialog.get_by_role("button", name=name, exact=True)

    def shot(name, target=page):
        if shots:
            target.screenshot(path=shots / (name + ".png"))

    def choose(name, sub=None):
        tile.click(button="right")
        item(name).click()
        if sub:
            item(sub).click()

    def save():
        button("Сохранить").click()
        expect(dialog).to_have_count(0)
        expect(tile).to_be_enabled()

    populate(api)
    for slide in reversed(state()["plan"]):
        send(api, "duplicate", slide_id=slide["id"])
    audio = io.BytesIO()
    with wave.open(audio, "wb") as stream:
        stream.setparams((1, 2, 8000, 0, "NONE", ""))
        stream.writeframes(bytes(32000))
    assert api.post("/api/media?scope=audio&filename=music.wav", data=audio.getvalue()).ok
    png = b64decode("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=")
    image = api.post("/api/media?filename=blue.png", data=png)
    assert image.ok
    timer = str(uuid4())
    send(api, "save_timer", timer_id=timer, name="Молитва", seconds=180)
    send(api, "arm", value=True)
    before = send(api, "publish", targets="program", slide_id="welcome")
    page.goto("/")
    expect(tile).to_be_enabled()
    tile.focus()
    page.keyboard.press("Shift+F10")
    expect(item("Быстрое редактирование")).to_be_focused()
    main = page.locator(".slide-options:not(.slide-submenu)")
    expect(main.locator("button > svg:first-child")).to_have_count(0)
    assert main.evaluate("""menu => {
        const x = menu.getBoundingClientRect().left
        const start = el => el.getBoundingClientRect().left - x
        return [...menu.querySelectorAll(".menu-caption")].every(el =>
          start(el) === 38 && el.scrollWidth <= el.clientWidth + 1) &&
          [...menu.querySelectorAll("hr")].every(el => start(el) === 32)
    }""")
    shot("commands", main)
    for _ in range(3):
        page.keyboard.press("ArrowDown")
    expect(item("Темы")).to_be_focused()
    page.keyboard.press("ArrowRight")
    expect(item("Без фона")).to_be_focused()
    shot("themes", page.locator(".slide-submenu"))
    page.keyboard.press("Escape")
    expect(item("Темы")).to_be_focused()
    page.keyboard.press("Escape")
    expect(tile).to_be_focused()
    choose("Группа", "Припев 2")
    expect(tile).to_contain_text("Припев 2")
    choose("Ярлык", "Настройки…")
    button("Добавить").click()
    dialog.get_by_label("Название 5").fill("Инструментальное вступление перед последним куплетом")
    save()
    choose("Ярлык", "Инструментальное вступление перед последним куплетом")
    expect(tile).to_contain_text("Инструментальное")
    assert tile.locator(".tile-label").evaluate("e => e.scrollWidth <= e.clientWidth")
    choose("Ярлык", "Повтор")
    expect(tile).to_contain_text("Повтор")
    choose("Темы", "Уголь")
    expect(tile.locator('[data-theme=charcoal]')).to_have_count(1)
    choose("Темы", "Создать тему из выбранного…")
    dialog.get_by_label("Название").fill("Моя тема")
    button("Создать").click()
    choose("Темы", "Чёрный")
    expect(tile.locator('[data-theme=black]')).to_have_count(1)
    choose("Темы", "Моя тема")
    expect(tile.locator('[data-theme=charcoal]')).to_have_count(1)
    choose("Горячая клавиша…")
    page.keyboard.press("KeyD")
    save()
    choose("Автопереход…")
    dialog.get_by_role("spinbutton").fill("15")
    save()
    choose("Переходы…")
    button("Шторка").click()
    shot("transition", dialog)
    expect(button("Шторка")).to_have_attribute("aria-pressed", "true")
    save()
    assert next(s for s in state()["plan"] if s["id"] == "prayer")["view"]["transition"] == "wipe"
    choose("Добавить действие", "Таймер…")
    dialog.get_by_role("combobox", name="Таймер", exact=True).select_option(timer)
    button("Сообщение").click()
    dialog.get_by_label("Сообщение в зале и OBS").fill("Начинаем")
    button("Мультимедиа").click()
    button("blue.png").click()
    button("Аудио").click()
    button("music.wav").click()
    button("Сцена").click()
    dialog.get_by_label("Макет основной сцены").select_option("lyrics")
    shot("panel", dialog)
    save()
    choose("Отключить")
    expect(tile).to_have_attribute("data-disabled", "true")
    tile.click()
    page.keyboard.press("KeyD")
    assert state()["program"] == before["program"]
    choose("Включить")
    expect(tile).not_to_have_attribute("data-disabled", "true")
    page.locator("#find-slide").press("KeyD")
    page.locator("#find-slide").fill("")
    assert state()["program"] == before["program"]
    tile.focus()
    page.keyboard.press("Alt+a")
    button("Сообщение").click()
    dialog.get_by_label("Сообщение в зале и OBS").fill("Отмена")
    button("Отмена").click()
    assert state()["program"] == before["program"]
    monitor = page.context.new_page()
    monitor.goto("/")
    expect(monitor.locator("#deck-slide-prayer")).to_be_visible()
    tile.focus()
    page.keyboard.press("KeyD")
    expect(page.locator(".stop-advance")).to_be_visible()
    result = state()
    assert result["program"]["base_id"] == "prayer"
    assert result["program"]["layers"]["message"] == "Начинаем"
    assert result["program"]["media"]["asset"]["id"] == image.json()["id"]
    assert result["timers"][0]["ends_at_ms"]
    assert result["outputs"]["stage"]["layers"]["stage_mode"] == "lyrics"
    expect(page.locator("audio[src*='scope=audio']")).to_have_count(1)
    expect(monitor.locator("audio[src*='scope=audio']")).to_have_count(0)
    monitor.goto("about:blank")
    monitor.close()
    page.wait_for_timeout(650)
    shot("running")
    audience = page.context.new_page()
    audience.goto("/display/audience")
    expect(audience.locator(".slide-entrance[data-transition=wipe]")).to_be_visible()
    expect(audience.locator(".surface-content")).to_contain_text("Начнём")
    audience.wait_for_timeout(600)
    shot("audience", audience)
    audience.goto("about:blank")
    audience.close()
    page.locator(".stop-advance").click()
    expect(page.locator(".stop-advance")).to_have_count(0)
    choose("Автопереход…")
    dialog.get_by_role("spinbutton").fill("1")
    save()
    tile.focus()
    page.keyboard.press("KeyD")
    expect(page.locator(".stop-advance")).to_be_visible()
    expect(page.locator(".stop-advance")).to_have_count(0)
    next_id = result["program"]["base_next"]["id"]
    assert state()["program"]["base_id"] == next_id
    expect(page.locator("#deck-slide-" + next_id)).to_have_attribute("aria-pressed", "true")
    tile.focus()
    page.keyboard.press("Control+c")
    page.keyboard.press("Control+v")
    expect(page.locator(".slide-tile")).to_have_count(13)
    assert not state()["plan"][3].get("hotkey")
    page.locator(".slide-tile").nth(3).press("Control+x")
    expect(page.locator(".slide-tile")).to_have_count(12)
    choose("Добавить действие", "Панель действий")
    button("Сообщение").click()
    field = dialog.get_by_label("Сообщение в зале и OBS")
    field.fill("После повтора")
    page.route("**/api/commands", lambda route: route.abort(), times=1)
    button("Сохранить").click()
    expect(dialog.get_by_role("alert")).to_be_visible()
    expect(field).to_have_value("После повтора")
    save()
    page.reload()
    expect(tile).to_contain_text("Повтор")
    page.goto("about:blank")
    home = page.context
    for width, height in [(1920,1080), (2560,1440), (3440,1440), (1366,768), (760,800), (390,844)]:
        page = home.new_page()
        page.set_viewport_size({"width":width, "height":height})
        page.goto("/")
        tile = page.locator("#deck-slide-prayer")
        dialog = page.locator(".slide-settings")
        tile.click(button="right")
        item("Добавить действие").click()
        expect(item("Панель действий")).to_be_visible()
        for menu in page.locator(".slide-options:visible").all():
            box = menu.bounding_box()
            assert box["x"] >= 0 and box["x"] + box["width"] <= width
            assert box["y"] >= 0 and box["y"] + box["height"] <= height
        shot("actions-" + str(width), page)
        item("Панель действий").click()
        expect(dialog).to_be_visible()
        assert dialog.evaluate("e => e.scrollWidth <= e.clientWidth")
        page.keyboard.press("Escape")
        page.goto("about:blank")
        page.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--dist", type=Path, required=True)
    parser.add_argument("--shots", type=Path)
    args = parser.parse_args()
    with preview(args.dist.resolve()) as address, sync_playwright() as pw:
        browser = pw.chromium.launch(channel="chrome", args=["--mute-audio"])
        page = browser.new_context(base_url=address, viewport={"width":1920, "height":1080}).new_page()
        page.set_default_timeout(5000)
        errors = []
        page.on("pageerror", lambda exc: errors.append(str(exc)))
        try:
            check(page, args.shots)
            assert not errors, errors
        finally:
            page.context.close()
            browser.close()
    print("Меню слайдов и действия показа проверены.")
