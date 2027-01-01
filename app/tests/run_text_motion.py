"""Два холста, переносы, поворот и движение на временном выходе."""
import argparse
from pathlib import Path

from playwright.sync_api import sync_playwright, expect

from run_editor_browser import preview, send, open_editor
from run_media_menu import track_feeds
from browser_helpers import close_feeds


def inspect_frame(page, root, editor, shots, surface):
    def button(name):
        return editor.get_by_role("button", name=name, exact=True).first

    node = root.locator('[data-copy="0"]')
    handle = root.locator('[data-frame="0"]')
    handle.click()
    page.evaluate("document.fonts.ready")
    for width, height in [(1536, 864), (1080, 720)]:
        page.set_viewport_size(dict(width=width, height=height))
        expect(handle).to_be_visible()
        page.wait_for_timeout(150)
        rect = handle.bounding_box()
        copy = node.locator(".canvas-copy").bounding_box()
        assert rect["y"] <= copy["y"]+1
        assert rect["y"]+rect["height"] >= copy["y"]+copy["height"]-1
        if shots:
            page.screenshot(path=shots/f"{surface}-{width}.png")
    page.set_viewport_size(dict(width=1536, height=864))
    grip = handle.locator(".frame-rotation")
    grip.hover()
    r = grip.bounding_box()
    page.mouse.down()
    page.keyboard.down("Shift")
    page.mouse.move(r["x"]-17, r["y"]+13, steps=5)
    page.keyboard.up("Shift")
    expect(grip.locator("output")).to_have_text("15°")
    page.mouse.up()
    expect(node).to_have_css("rotate", "15deg")
    page.keyboard.press("Control+z")
    expect(node).to_have_css("rotate", "none")
    button("Расположение").click()
    editor.get_by_label("Угол, °", exact=True).fill("5")
    expect(node).to_have_css("rotate", "5deg")
    expect(handle).to_have_css("rotate", "5deg")
    if shots:
        page.screenshot(path=shots/f"angle-{surface}.png")
    button("Анимация").click()
    for name, mode in (("По строкам", "messages"), ("По словам", "words"), ("Титры вверх", "credits"),
                       ("В перспективу", "crawl"), ("Слева направо", "ticker_right"), ("Справа налево", "ticker_left")):
        button(name).click()
        expect(node).to_have_attribute("data-play", mode)
        assert node.evaluate("n=>n.getAnimations({subtree:true}).length") > 0, mode
        if mode == "crawl":
            editor.get_by_label("Наклон", exact=True).fill("45")
        if shots:
            node.evaluate("""n=>n.getAnimations({subtree:true}).forEach(a=>{
                a.pause(); a.currentTime=a.effect.getTiming().duration*.47
            })""")
            page.screenshot(path=shots/f"{surface}-{mode}.png")
        button("Стоп").click()
    editor.get_by_label("Длительность, с").fill("8")
    expect(node).to_have_attribute("data-entrance", "ticker_left")


def check(page, shots):
    api = page.request
    words = "Проверка длинной строки с переносом и акцентом на холсте\nВторая строка другого размера"
    box = dict(x=96, y=400, width=1728, height=170, font="Golos Text", size=82, color="#ffffff",
               bold=True, vertical="center", align="left", line_height=1.15,
               line_accent=dict(target="even", font="Golos Text", color="#aaddff", scale=90, italic=False, bold=False))
    material = dict(title="Образец", kind="song", text=words,
                    style=dict(composition=dict(width=1920, height=1080, primary=box, additional=[])))
    send(api, "edit", slide_id="welcome", section="Куплет", material=material)
    send(api, "arm", value=True)
    send(api, "screen", surface="audience", value=True)
    send(api, "publish", targets="program", slide_id="welcome")
    state = lambda: api.get("/api/state").json()
    before = state()
    track_feeds(page)
    page.goto("/?capture=manual")
    page.locator(".operator-bar").get_by_role("button", name="Темы", exact=True).click()
    page.get_by_role("button", name="Создать тему", exact=True).click()
    editor = page.locator(".theme-studio")
    inspect_frame(page, editor.locator(".studio-canvas").first, editor, shots, "theme")
    editor.get_by_label("Название", exact=True).fill("Образец")
    editor.get_by_role("button", name="Сохранить", exact=True).click()
    saved = page.evaluate("JSON.parse(localStorage.getItem('efir-slide-presets-v1')).theme[0]")
    assert saved["style"]["composition"]["primary"]["rotation"] == 5
    assert saved["style"]["composition"]["primary"]["motion_seconds"] == 8
    assert state()["revision"] == before["revision"]
    editor.get_by_role("button", name="Темы", exact=True).click()
    expect(editor).to_have_count(0)
    page.keyboard.press("Escape")
    open_editor(page)
    editor = page.locator(".studio-editor")
    inspect_frame(page, editor.locator(".studio-canvas").first, editor, shots, "slide")
    page.keyboard.press("Control+s")
    expect(editor.locator(".studio-save-status")).to_have_text("Слайд сохранён")
    active = state()
    assert active["program"] == before["program"]
    assert active["plan"][0]["text"] == words
    saved = active["plan"][0]["style"]["composition"]["primary"]
    assert saved["rotation"] == 5 and saved["motion_seconds"] == 8 and saved["motion_loop"]
    send(api, "publish", targets="program", slide_id="welcome")
    output = page.context.new_page()
    track_feeds(output)
    output.goto("/display/audience")
    track = output.locator(".motion-track").first
    expect(track).to_have_css("animation-name", "text-ticker")
    expect(track).to_have_css("animation-duration", "8s")
    expect(track).to_have_css("animation-iteration-count", "infinite")
    send(api, "freeze", targets=["audience"], value=True)
    expect(track).to_have_css("animation-play-state", "paused")
    output.emulate_media(reduced_motion="reduce")
    expect(track).to_have_css("animation-name", "none")
    expect(track).to_have_text(words)
    close_feeds(output)
    close_feeds(page)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--dist", type=Path, required=True)
    parser.add_argument("--shots", type=Path)
    args = parser.parse_args()
    with preview(args.dist.resolve()) as address, sync_playwright() as pw:
        browser = pw.chromium.launch(channel="chrome")
        page = browser.new_context(base_url=address, viewport=dict(width=1536, height=864), reduced_motion="no-preference").new_page()
        page.set_default_timeout(5000)
        issues = []
        page.on("pageerror", lambda error: issues.append(str(error)))
        check(page, args.shots)
        browser.close()
        assert not issues, issues
    print("Оба редактора, переносы, поворот, движения, удержание и статичный режим проверены.")
