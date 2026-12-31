"""Эффект текста слайда, смена материала и ручное снятие на отдельной базе."""

import argparse
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

from run_editor_browser import preview, send


def check(page, shots):
    api = page.request
    words = "После встречи оставайтесь на чай.\nЖдём вас в большом зале."
    send(api, "edit", slide_id="welcome", section="Анонс",
         material=dict(title="Объявление о встрече", kind="song", text=words))
    send(api, "arm", value=True)
    send(api, "publish", targets="program", slide_id="welcome")
    output = page.context.new_page()
    output.goto("/display/audience")
    page.goto("/?capture=manual")
    page.bring_to_front()
    tile = page.locator("#deck-slide-welcome")
    dialog = page.get_by_role("dialog", name="Бегущая строка", exact=True)
    line = output.locator(".slide-ticker-track")
    button = lambda name: page.get_by_role("button", name=name, exact=True)
    saved = lambda: api.get("/api/state").json()

    def open_effect():
        tile.click(button="right")
        page.get_by_role("menuitem", name="Бегущая строка…").click()
        expect(dialog).to_be_visible()

    def shot(name, target):
        if shots:
            target.screenshot(path=shots / (name + ".png"))

    def save():
        dialog.get_by_role("button", name="Сохранить").click()
        expect(dialog).to_have_count(0)

    button("Бегущая строка из текста слайда").click()
    expect(dialog.locator(".slide-ticker-track")).to_have_text(words.replace("\n"," "))
    for width, height in [(390,800),(1366,768),(1920,1080)]:
        page.set_viewport_size({"width":width,"height":height})
        assert dialog.evaluate("node => node.scrollWidth <= node.clientWidth + 1")
        shot("effect-" + str(width), dialog)
    dialog.get_by_role("button",name="Слева направо").click()
    page.keyboard.press("Escape")
    assert not saved()["plan"][0].get("view",{}).get("ticker")
    open_effect()
    expect(dialog.get_by_label("Продолжать при смене слайдов")).to_be_checked()
    save()
    expect(button("Запустить строку")).to_be_visible()
    expect(line).to_have_count(0)
    button("Запустить строку").click()
    expect(line).to_have_text(words.replace("\n"," "))
    expect(output.locator(".slide-layer:last-child .surface-content")).not_to_contain_text(words)
    output.bring_to_front()
    output.wait_for_function("document.querySelector('.slide-ticker-track').getAnimations()[0].currentTime > 1500")
    elapsed = line.evaluate("node => (window.movement=node.getAnimations()[0]).currentTime")
    page.locator("#deck-slide-verse-1").click()
    expect(output.locator(".slide-layer:last-child .surface-content")).to_contain_text(next(s for s in saved()["plan"] if s["id"]=="verse-1")["text"].splitlines()[0])
    output.wait_for_timeout(250)
    assert line.evaluate("node => node.getAnimations()[0]===movement && movement.currentTime") > elapsed
    assert not saved()["program"]["layers"]["props"]
    shot("continued",output)
    page.bring_to_front()
    shot("console",page)
    button("Снять строку").click()
    expect(line).to_have_count(0)
    assert saved()["program"]["base_id"] == "verse-1"
    open_effect()
    dialog.get_by_label("Продолжать при смене слайдов").uncheck()
    dialog.get_by_role("button",name="Слева направо").click()
    save()
    tile.click()
    expect(line).to_be_visible()
    assert line.evaluate("node=>node.getAnimations()[0].effect.getKeyframes()[1].transform") == "translateX(1920px)"
    output.emulate_media(reduced_motion="reduce")
    expect(output.locator(".slide-ticker .stage-fitted")).to_contain_text("После встречи")
    page.locator("#deck-slide-verse-1").click()
    expect(output.locator(".slide-ticker")).to_have_count(0)
    open_effect()
    dialog.get_by_role("button",name="Убрать эффект со слайда").click()
    save()
    assert not saved()["plan"][0]["view"].get("ticker")
    assert saved()["plan"][0]["text"] == words
    tile.click()
    expect(output.locator(".slide-layer:last-child .surface-content")).to_contain_text(words)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--dist", type=Path, required=True)
    parser.add_argument("--shots", type=Path)
    args = parser.parse_args()
    with preview(args.dist.resolve()) as address, sync_playwright() as pw:
        browser = pw.chromium.launch(channel="chrome")
        ctx = browser.new_context(base_url=address,reduced_motion="no-preference",viewport=dict(width=1366,height=768))
        ctx.set_default_timeout(5000)
        errors = []
        ctx.on("weberror", lambda event: errors.append(str(event.error)))
        try:
            check(ctx.new_page(), args.shots)
            assert not errors, errors
        finally:
            ctx.close()
            browser.close()
    print("Эффект слайда и продолжение строки проверены.")
