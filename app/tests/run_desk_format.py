"""Быстрая правка презентации и холст Писания на временной базе."""
import argparse
from pathlib import Path

from playwright.sync_api import expect, sync_playwright
from run_editor_browser import prepare, preview, send


def run(page, shots):
    api = page.request

    def state():
        return api.get("/api/state").json()

    def shot(name, node=page):
        node.screenshot(path=shots / (name + ".png"))

    def reject_once():
        page.route("**/api/commands", lambda route: route.fulfill(
            status=503, json={"detail": "Ошибка сохранения"}), times=1)

    verses = [dict(reference=f"Иоанна 1:{i}", text=f"Строка {i}. " + "Проверяем переносы текста. " * 3)
              for i in range(1, 8)]
    assert api.post("/api/bible/import", data={"translation": "Первый", "verses": verses}).ok
    prepare(api)
    page.goto("/")
    before = state()
    trigger = page.locator(".text-quick")
    panel = page.locator(".quick-format")
    trigger.click()
    bold = panel.get_by_role("button", name="Полужирный")
    bold.click()
    panel.locator("summary").filter(has_text="Эффекты").click()
    panel.get_by_role("button", name="Контур").click()
    shot("quick")
    shot("format", panel)
    assert state()["revision"] == before["revision"]
    page.keyboard.press("Escape")
    expect(panel).to_have_count(0)
    expect(trigger).to_be_focused()
    trigger.press("Enter")
    panel.get_by_label("Размер, px").fill("66")
    panel.locator(".format-scope button").first.click()
    apply = panel.locator("footer .primary")
    reject_once()
    apply.click()
    expect(panel.get_by_role("alert")).to_be_visible()
    expect(panel.get_by_label("Размер, px")).to_have_value("66")
    apply.click()
    expect(panel).to_have_count(0)
    after = state()
    for old, new in zip(before["plan"], after["plan"]):
        assert new["text"] == old["text"]
        if old["kind"] == "scripture":
            assert new == old
        elif old.get("style", {}).get("composition"):
            assert new["style"]["composition"]["primary"]["size"] == 66
        else:
            assert "composition" not in new["style"]
            assert new["style"]["body_format"] == {"size": 66}
    assert after["plan"][1]["style"]["composition"]["additional"] == before["plan"][1]["style"]["composition"]["additional"]
    assert after["program"] == before["program"] and after["outputs"] == before["outputs"]
    trigger.click()
    panel.locator(".format-preview [data-copy='1']").click()
    expect(panel.get_by_label("Текстовый блок", exact=True)).to_have_value("1")
    bold.click()
    panel.get_by_role("button", name="Слайд", exact=True).click()
    panel.get_by_role("button", name="К слайду", exact=True).click()
    expect(panel).to_have_count(0)
    latest = state()
    assert latest["plan"][0]["style"]["composition"]["additional"][0]["bold"]
    assert latest["plan"][1:] == after["plan"][1:]
    page.locator("button[aria-controls=output-voice]").click()
    open_editor = page.get_by_role("button", name="Оформление Писания")
    open_editor.click()
    editor = page.locator(".verse-designer")

    def button(name):
        return editor.get_by_role("button", name=name, exact=True)

    def drag(node, dx, dy, snap=False):
        r = node.bounding_box()
        x, y = r["x"] + r["width"]/2, r["y"] + r["height"]/2
        page.mouse.move(x, y)
        page.mouse.down()
        page.mouse.move(x + dx, y + dy, steps=8)
        if snap:
            expect(editor.locator(".snap-x")).to_be_visible()
            shot("snap", editor)
        page.mouse.up()

    main = editor.locator(".canvas-object").first
    expect(main).to_be_visible()
    main.hover()
    expect(main).to_have_css("background-color", "rgba(0, 0, 0, 0)")
    expect(main.locator("span[data-edge]")).to_have_count(8)
    expect(editor.locator("textarea")).to_have_attribute("readonly", "")
    assert not editor.get_by_label("Добавить поле").locator("option").filter(has_text="Надпись").count()
    shot("verse")
    drag(main, 2, -35, True)
    width = main.bounding_box()["width"]
    drag(main.locator('[data-edge=e]'), -45, 0)
    assert main.bounding_box()["width"] < width - 30
    button("Отменить правку").click()
    assert abs(main.bounding_box()["width"] - width) < 2
    button("Повторить правку").click()
    assert main.bounding_box()["width"] < width - 30
    button("Отменить правку").click()
    button("Иоанна 1:1–7").click()
    expect(editor.locator(".song-box").first).to_contain_text("Строка 7")
    assert main.evaluate("""frame => {
        const r = frame.getBoundingClientRect()
        const range = document.createRange()
        const box = frame.closest('.vs-canvas').querySelector('.song-box')
        for (const line of box.querySelectorAll('.canvas-copy > span')) {
            range.selectNodeContents(line)
            const text = range.getBoundingClientRect()
            if (text.left < r.left-2 || text.right > r.right+2) return false
        }
        return true
    }""")
    shot("range", editor)
    button("Первый стих").click()
    expect(editor.locator(".song-box").first).not_to_contain_text("Строка 2")
    button("Текущий").click()
    editor.get_by_label("Выбранное поле").select_option("1")
    expect(editor.locator("textarea")).to_have_attribute("readonly", "")
    editor.get_by_label("Размер, px").fill("51")
    editor.get_by_placeholder("Название шаблона").fill("Светлый адрес")
    button("Сохранить на ПК").click()
    button("Без фона").click()
    button("Нижняя треть").click()
    button("Мои · 1").click()
    editor.locator(".vs-saved button").first.click()
    editor.get_by_label("Выбранное поле").select_option("1")
    expect(editor.get_by_label("Размер, px")).to_have_value("51")
    for w, h in [(2560, 1440), (3440, 1440), (1536, 864), (1366, 768), (390, 844)]:
        page.set_viewport_size(dict(width=w, height=h))
        assert editor.evaluate("e => e.scrollWidth <= e.clientWidth + 1")
        shot(f"verse-{w}")
    page.set_viewport_size(dict(width=1366, height=768))
    editor.get_by_label("Масштаб холста").select_option("1.5")
    shot("zoom", editor)
    button("Сцена").click()
    button("Крупно").click()
    button("OBS").click()
    button("Нижняя треть").click()
    button("Зал").click()
    button("Мои · 1").click()
    expect(editor.locator(".vs-saved button")).to_have_count(1)
    button("Сохранить").click()
    expect(editor).to_have_count(0)
    saved = state()
    assert saved["program"] == before["program"] and saved["outputs"] == before["outputs"]
    assert saved["verse_templates"]["audience"]["composition"]["additional"][0]["size"] == 51
    send(api, "overlay", targets="program", material=dict(title="Писание", kind="scripture",
         translation="Первый", **verses[0]))
    output = page.context.new_page()
    output.goto("/display/audience")
    expect(output.locator(".song-box").first).to_have_text(verses[0]["text"].strip())
    expect(output.locator(".song-box").nth(1)).to_contain_text("Иоанна 1:1")
    shot("audience", output)
    output.close()
    for name in ("stage", "obs", "scripture"):
        if name == "scripture":
            send(api, "scripture", verse={"translation": "Первый", **verses[0]})
        output = page.context.new_page()
        output.goto("/display/" + name)
        expect(output.locator(".song-box").first).to_have_text(verses[0]["text"].strip())
        expect(output.locator(".song-box").nth(1)).to_contain_text("Иоанна 1:1")
        shot(name, output)
        output.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--dist", required=True, type=Path)
    parser.add_argument("--shots", required=True, type=Path)
    args = parser.parse_args()
    args.shots.mkdir(parents=True, exist_ok=True)
    with preview(args.dist.resolve()) as url, sync_playwright() as pw:
        browser = pw.chromium.launch(channel="chrome")
        page = browser.new_context(base_url=url, viewport={"width": 1920, "height": 1080}, reduced_motion="reduce").new_page()
        page.set_default_timeout(5500)
        errors = []
        page.on("pageerror", lambda error: errors.append(str(error)))
        try:
            run(page, args.shots)
            assert not errors, errors
            print("Проверены форматирование, холст и показ Писания.")
        except Exception:
            page.screenshot(path=args.shots / "failure.png")
            print(errors)
            raise
        finally:
            browser.close()
