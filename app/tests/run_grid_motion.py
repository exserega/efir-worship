"""Анимация выбранной рамки в «Разбивке» и её показ на локальном выходе."""

import argparse
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

from run_editor_browser import prepare, preview, send


def check(page, shots):
    api = page.request
    prepare(api)
    state = lambda: api.get("/api/state").json()
    before = state()
    page.goto("/?capture=manual")
    page.locator("#deck-slide-welcome").click(button="right")
    page.get_by_role("menuitem", name="Редактировать слайд").click()
    editor = page.locator(".studio-editor")
    button = lambda label: editor.get_by_role("button", name=label, exact=True)
    chosen = editor.locator('[data-slide-id=prayer] [data-copy="1"]')
    chosen.locator(".grid-line").click()
    expect(button("Анимация")).to_contain_text("Анимация")
    button("Анимация").click()
    for title, effect in (("По словам","words"), ("По строкам","messages"), ("В перспективу","crawl"),
                          ("Титры вверх","credits"), ("Слева направо","ticker_right"), ("Справа налево","ticker_left")):
        button(title).click()
        expect(chosen).to_have_attribute("data-play",effect)
        expect(editor.locator(".grid-card [data-play]")).to_have_count(1)
        assert chosen.evaluate("n => n.getAnimations({subtree:true}).length > 0")
        button("Стоп").click()
        expect(chosen.locator(".grid-line")).to_be_visible()
    button("Без анимации").click()
    expect(chosen).not_to_have_attribute("data-entrance","ticker_left")
    page.keyboard.press("Control+z")
    expect(chosen).to_have_attribute("data-entrance","ticker_left")
    if not editor.locator(".motion-panel").count():
        chosen.locator(".grid-line").click()
        button("Анимация").click()
    editor.get_by_label("Продолжать при смене слайдов").check()
    editor.get_by_label("Внизу на всю ширину").check()
    for width,height in [(1920,1080),(2560,1440),(3440,1440),(1366,768),(870,740),(1536,864)]:
        page.set_viewport_size(dict(width=width,height=height))
        expect(button("Анимация")).to_be_visible()
        if shots:
            page.screenshot(path=shots / f"grid-{width}.png")
    other = editor.locator('[data-slide-id=welcome] [data-copy="1"]')
    apply = button("Применить ко всей песне · 4")
    apply.press("Enter")
    expect(other).to_have_attribute("data-entrance", "ticker_left")
    expect(button("Применено ко всей песне · 4")).to_be_disabled()
    expect(editor.locator(".grid-card [data-entrance=ticker_left]")).to_have_count(4)
    page.keyboard.press("Control+z")
    expect(other).not_to_have_attribute("data-entrance", "ticker_left")
    expect(chosen).to_have_attribute("data-entrance", "ticker_left")
    page.keyboard.press("Control+y")
    expect(other).to_have_attribute("data-entrance", "ticker_left")
    page.keyboard.press("Control+z")
    page.keyboard.press("Control+s")
    expect(editor.locator(".studio-save-status")).to_have_text("Слайд сохранён")
    saved = state()
    assert saved["program"] == before["program"]
    assert saved["plan"][0] == before["plan"][0]
    slide = next(s for s in saved["plan"] if s["id"] == "prayer")
    layout = slide["style"]["composition"]
    assert not layout["primary"].get("entrance")
    box = layout["additional"][0]
    assert box["entrance"] == "ticker_left" and box["motion_bottom"] and box["motion_keep"]
    send(api,"publish",targets="program",slide_id="prayer")
    output = page.context.new_page()
    output.goto("/display/audience")
    track = output.locator(".block-ticker .motion-track")
    expect(track).to_have_text(box["text"])
    expect(output.locator(".surface-content .song-box").first).to_contain_text(slide["text"])
    expect(output.locator(".surface-content .song-box").last).to_be_hidden()
    expect(track).to_have_css("animation-name","text-ticker")
    track.evaluate("el => window.running = el.getAnimations()[0]")
    output.wait_for_timeout(300)
    send(api,"publish",targets="program",slide_id="welcome")
    expect(output.locator(".surface-content .song-box").first).to_contain_text("Первая строка")
    assert track.evaluate("el => el.getAnimations()[0]===running")
    if shots:
        output.screenshot(path=shots / "continued.png")
    send(api,"stop_slide_ticker",targets="program")
    expect(track).to_have_count(0)

    # Другая длительность, применение ко всей песне и снятие в один шаг.
    program = state()["program"]
    page.bring_to_front()
    if not editor.locator(".motion-panel").count():
        chosen.locator(".grid-line").click()
        button("Анимация").click()
    button("По словам").click()
    editor.get_by_label("Длительность, с", exact=True).fill("4.5")
    apply.click()
    expect(other).to_have_attribute("data-entrance", "words")
    if shots:
        page.screenshot(path=shots / "applied.png")
    button("Без анимации").click()
    button("Убрать анимацию во всей песне · 4").click()
    expect(editor.locator(".grid-card [data-entrance=words]")).to_have_count(0)
    page.keyboard.press("Control+z")
    expect(other).to_have_attribute("data-entrance", "words")
    page.keyboard.press("Control+z")
    expect(chosen).to_have_attribute("data-entrance", "words")
    page.keyboard.press("Control+s")
    expect(editor.locator(".studio-save-status")).to_have_text("Слайды сохранены")
    result = state()
    assert result["program"] == program
    assert result["plan"][4:] == before["plan"][4:]
    for old, new in zip(before["plan"][2:4], result["plan"][2:4]):
        assert old["text"] == new["text"]
        assert new["style"]["composition"]["primary"]["entrance"] == "words"
    for old, new in zip(before["plan"][:2], result["plan"][:2]):
        layout = new["style"]["composition"]
        assert old["text"] == new["text"]
        assert layout["primary"] == old["style"]["composition"]["primary"]
        assert layout["additional"][0] == {
            **old["style"]["composition"]["additional"][0], "entrance": "words", "motion_seconds": 4.5,
        }
    send(api, "publish", targets="program", slide_id="prayer")
    expect(output.locator('.surface-content [data-entrance=words] .motion-part').first).to_be_visible()


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--dist",type=Path,required=True)
    parser.add_argument("--shots",type=Path)
    args = parser.parse_args()
    with preview(args.dist.resolve()) as address, sync_playwright() as pw:
        browser = pw.chromium.launch(channel="chrome")
        context = browser.new_context(base_url=address,viewport=dict(width=1536,height=864),reduced_motion="no-preference")
        context.set_default_timeout(5000)
        errors = []
        context.on("weberror", lambda event: errors.append(str(event.error)))
        try:
            check(context.new_page(), args.shots)
            assert not errors, errors
        finally:
            context.close()
            browser.close()
    print("Разбивка, выбор рамки, анимация, запись и вывод проверены.")
