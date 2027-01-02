"""Шаблоны Писания. Только изолированные выходы, без микрофона и внешних сервисов."""

import argparse
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

from run_editor_browser import preview, send


def verify(ctx, shots):
    api = ctx.request
    send(api, "save_preferences", preferences={"audience_shape": "8:3"})
    verses = [{"reference": f"Иоанна 1:{n}", "text": f"Строка {n}. " + "Пример текста для проверки. " * 2}
              for n in range(1, 9)]
    assert api.post("/api/bible/import", data={"translation": "Первый", "verses": verses}).ok
    page = ctx.new_page()
    ctx.add_init_script("""{
      window.feeds = new Set()
      const Socket = WebSocket
      window.WebSocket = class extends Socket {
        constructor(...args) {
          super(...args)
          window.feeds.add(this)
          this.addEventListener('close', () => window.feeds.delete(this))
          if (new URL(args[0]).pathname === '/ws') window.feed = this
        }
      }
    }""")
    page.goto("/")
    page.locator("button[aria-controls='output-voice']").click()
    open_editor = page.get_by_role("button", name="Оформление Писания")
    editor = page.get_by_role("dialog", name="Оформление Писания")

    def button(name):
        return editor.get_by_role("button", name=name, exact=True)

    def state():
        return api.get("/api/state").json()

    def shot(name):
        if shots:
            editor.screenshot(path=shots / (name + ".png"))

    open_editor.click()
    button("Простой макет").click()
    expect(editor.locator(".verse-copy p")).not_to_be_empty()
    editor.get_by_label("Другие макеты").select_option("obs")
    button("Скрыть адрес").click()
    button("Показать адрес").click()
    button("Адрес").click()
    editor.get_by_label("Размер адреса").fill("39")
    expect(editor.get_by_label("Положение адреса")).to_have_value("below")
    button("Стих").click()
    bounds = editor.locator(".vt-bounds")
    bounds.drag_to(bounds, source_position={"x": 20, "y": 40}, target_position={"x": 20, "y": 5})
    assert int(editor.get_by_label("Y", exact=True).input_value()) < 58
    editor.get_by_label("Высота", exact=True).fill("95")
    expect(editor.get_by_label("Y", exact=True)).to_have_value("5")
    button("Отмена").click()
    assert not state()["verse_templates"]
    send(api, "arm", value=True)
    verse = dict(reference="Бытие 1:1", translation="Синодальный перевод", text="В начале сотворил Бог небо и землю.")
    material = dict(**verse, title=verse["reference"], kind="scripture")
    send(api, "overlay", targets="program", material=material)
    send(api, "scripture", verse=verse)
    outputs = {}
    for name in ("audience", "stage", "obs", "scripture"):
        p = ctx.new_page()
        p.set_viewport_size({"width": 1920, "height": 1080})
        p.goto("/display/" + name)
        expect(p.get_by_text(verse["text"], exact=True)).to_be_visible()
        outputs[name] = p
    before = state()
    open_editor.click()
    button("Простой макет").click()
    button("Адрес сверху").click()
    editor.get_by_label("Размер", exact=True).fill("84")
    button("Жирный").click()
    button("Шрифт · Montserrat").click()
    button("Manrope").click()
    button("Фон блока").click()
    expect(editor.get_by_label("Непрозрачность фона")).to_be_disabled()
    button("Фон блока").click()
    expect(editor.get_by_label("Непрозрачность фона")).to_have_value("90")
    button("Фон блока").click()
    button("Адрес").click()
    editor.get_by_label("Размер", exact=True).fill("48")
    caption = editor.locator(".vt-bounds[data-block=reference]")
    caption.drag_to(caption, source_position={"x": 40, "y": 25}, target_position={"x": 40, "y": 10})
    assert int(editor.get_by_label("Y", exact=True).input_value()) < 6
    button("Стих").click()
    expect(editor.get_by_label("Y", exact=True)).to_have_value("24")
    button("Иоанна 1:1–7").click()
    expect(editor.locator(".verse-copy p")).to_contain_text("Строка 7")
    button("Рамки блоков").click()
    expect(editor.locator(".vt-bounds")).to_have_count(0)
    shot("passage")
    button("Первый стих").click()
    expect(editor.locator(".verse-copy p")).not_to_contain_text("Строка 2")
    button("Рамки блоков").click()
    button("Текущий").click()
    shot("audience")
    button("Сцена").click()
    button("Простой макет").click()
    editor.get_by_label("Другие макеты").select_option("stage")
    button("Скрыть адрес").click()
    button("OBS").click()
    button("Простой макет").click()
    editor.get_by_label("Другие макеты").select_option("obs")
    button("1920 × 720").click()
    shot("obs")
    page.set_viewport_size({"width": 390, "height": 780})
    assert editor.evaluate("e => e.scrollWidth <= e.clientWidth + 1")
    shot("narrow")
    button("Сохранить").click()
    expect(editor).to_have_count(0)
    after = state()
    assert after["program"] == before["program"] and after["outputs"] == before["outputs"]
    assert after["scripture"] == before["scripture"]
    assert after["verse_templates"]["audience"]["font"] == "Manrope"
    for name in ("audience", "stage"):
        expect(outputs[name].locator(".kind-scripture .verse-copy span")).to_have_text(verse["reference"])
    for name in ("obs", "scripture"):
        expect(outputs[name].locator(".verse-viewport")).to_have_count(0)
    send(api, "overlay", targets="program", material=material)
    expect(outputs["audience"].locator(".kind-scripture")).to_have_count(0)
    for name in ("audience", "stage", "obs"):
        expect(outputs[name].locator(".verse-copy p")).to_have_text(verse["text"])
    expect(outputs["scripture"].locator(".verse-copy")).to_have_count(0)
    body = outputs["audience"].locator(".verse-region[data-block=text]")
    address = outputs["audience"].locator(".verse-region[data-block=reference]")
    expect(body.locator(".verse-copy")).to_have_css("font-size", "84px")
    expect(body).to_have_css("background-color", "rgba(0, 0, 0, 0)")
    expect(address.locator(".verse-copy")).to_have_css("font-size", "48px")
    assert address.bounding_box()["y"] < body.bounding_box()["y"]
    expect(outputs["stage"].locator(".verse-copy span")).to_have_count(0)
    expect(outputs["obs"].locator(".verse-copy")).to_have_css("text-align", "left")
    send(api, "scripture", verse=verse)
    expect(outputs["scripture"].locator(".verse-copy span")).to_contain_text("Синодальный перевод")
    long_text = ("Длинный текст для проверки автоматического уменьшения размера шрифта. " * 24)[:1600]
    send(api, "overlay", targets="program", material={**material, "text": long_text})
    send(api, "scripture", verse={**verse, "text": long_text})
    for height in (720, 1080):
        for p in outputs.values():
            p.set_viewport_size({"width": 1920, "height": height})
            expect(p.locator(".verse-copy p").last).to_have_text(long_text.strip())
            p.evaluate("document.fonts.ready")
            p.wait_for_function("""() => {
                return [...document.querySelectorAll('.verse-region')].every(box =>
                    box.scrollHeight <= box.clientHeight+1 && box.scrollWidth <= box.clientWidth+1)
            }""")
    page.set_viewport_size({"width": 1440, "height": 900})
    open_editor.click()
    button("Простой макет").click()
    button("1920 × 720").click()
    shot("long")
    editor.get_by_label("Другие макеты").select_option("obs")
    page.keyboard.press("Escape")
    expect(editor).to_have_count(0)
    assert state()["verse_templates"] == after["verse_templates"]
    open_editor.click()
    button("Простой макет").click()
    editor.get_by_label("Свой шаблон · Зал").uncheck()
    button("Сохранить").click()
    expect(editor).to_have_count(0)
    assert set(state()["verse_templates"]) == {"obs", "stage"}
    expect(outputs["audience"].locator(".verse-copy p")).to_be_visible()
    open_editor.click()
    button("Простой макет").click()
    button("Адрес сверху").click()
    page.evaluate("window.feed.close()")
    expect(button("Сохранить")).to_be_disabled()
    expect(button("Сохранить")).to_be_enabled(timeout=12000)
    button("Отмена").click()
    page.goto("/scripture")
    page.get_by_label("Ссылка или фраза").fill("Иоана 1:1-7")
    page.get_by_label("Найти стих").click()
    page.locator(".verse-result").click()
    expect(page.get_by_label("Текст стиха")).to_have_value("\n".join(v["text"].strip() for v in verses[:7]))
    page.get_by_text("Показать стих", exact=True).click()
    link = page.locator(".verse-nav .verse-location strong")
    expect(link).to_have_text("Иоанна 1:1–7")
    page.get_by_label("Следующий стих").click()
    expect(link).to_have_text("Иоанна 1:8")
    page.locator(".passage-start").click()
    expect(page.get_by_label("Текст стиха")).to_have_value(verses[0]["text"].strip())
    expect(link).to_have_text("Иоанна 1:8")
    page.get_by_text("Показать стих", exact=True).click()
    expect(link).to_have_text("Иоанна 1:1")
    page.get_by_label("Следующий стих").click()
    expect(link).to_have_text("Иоанна 1:2")
    for tab in [page, *outputs.values()]:
        tab.evaluate("() => window.feeds.forEach(socket => socket.close(1000))")
        tab.wait_for_function("window.feeds.size === 0", polling=25)
        tab.goto("about:blank")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--dist", type=Path, required=True)
    parser.add_argument("--shots", type=Path)
    args = parser.parse_args()
    with preview(args.dist.resolve()) as url, sync_playwright() as pw:
        browser = pw.chromium.launch(channel="chrome")
        ctx = browser.new_context(base_url=url, viewport={"width": 1440, "height": 900})
        ctx.set_default_timeout(7000)
        errors = []
        ctx.on("weberror", lambda event: errors.append(str(event.error)))
        try:
            verify(ctx, args.shots)
            assert not errors, errors
            print("OK: templates, separate outputs, snapshots, long verse, cancel, reset, offline")
        finally:
            ctx.close()
            browser.close()
