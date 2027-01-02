"""Изолированный сценарий каталога, плана и версий. Сеть Agape не используется."""
import argparse
import os
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

from run_catalog_browser import populate, state
from run_editor_browser import prepare, preview, send


def check(page, shots, width):
    def capture(name):
        if shots:
            page.screenshot(path=shots / f"{width}-{name}.png")

    rail = page.locator(".catalog-rail")
    def button(name):
        return rail.get_by_role("button", name=name, exact=True)

    page.goto("/")
    expect(rail.locator(".catalog-source nav button")).to_have_text(["Материалы", "Сет-листы", "Песни"])
    expect(button("Материалы")).to_have_attribute("aria-pressed", "true")
    button("Песни").click()
    page.locator(".catalog-track").first.wait_for()
    search = rail.get_by_label("Название или строка песни")
    before = state(page.request)
    search.fill("Первая строка")
    expect(rail.locator(".song-result")).to_have_count(1)
    capture("local")
    rail.locator(".catalog-track button.icon-button").click()
    expect(rail.locator(".catalog-status")).to_contain_text("Добавлено")
    expect(search).to_have_value("Первая строка")
    assert state(page.request)["library"]["item_id"] == before["library"]["item_id"]
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    search.fill("")
    source = rail.get_by_label("Источник песен")
    source.select_option("agape")
    page.locator(".catalog-track").first.wait_for()
    capture("agape")
    count = rail.locator(".catalog-track").count()
    assert count >= 2
    button("Сет-листы").click()
    capture("active")
    button("Архив").click()
    expect(rail.locator(".song-result").first).to_be_visible()
    capture("archive")
    button("Активные").click()
    listing = rail.locator(".song-result").filter(has_text="Без события").first
    listing.click()
    dialog = page.locator(".song-reader")
    capture("detail")
    expect(dialog.get_by_label("Новые песни")).to_have_value("2")
    n = dialog.locator("li").count()
    assert n > 0
    click = button("Добавить в конец плана")
    if width == 1366:
        def lose_reply(route):
            response = route.fetch()
            assert response.ok
            route.abort()
        page.route("**/api/commands", lose_reply, times=1)
        click.click()
        expect(dialog.locator("[role=alert]")).to_contain_text("Ответ не получен")
    click.click()
    expect(dialog).to_have_count(0)
    after = state(page.request)
    assert len(after["library"]["items"]) == len(before["library"]["items"]) + n + 1
    assert after["program"] == before["program"] and after["outputs"] == before["outputs"]
    assert before["plan"] == after["plan"]
    listing.click()
    click.click()
    expect(dialog).to_have_count(0)
    again = state(page.request)
    assert len(again["library"]["presentations"]) == len(after["library"]["presentations"])
    assert [i["presentation_id"] for i in again["library"]["items"][-n:]] == [
        i["presentation_id"] for i in after["library"]["items"][-n:]]
    button("Песни").click()
    source.select_option("local")
    button("Новая песня").click()
    dialog.locator("textarea").fill("Lantern\n\nVerse 1")
    expect(dialog.get_by_label("Название", exact=True)).to_have_value("")
    dialog.locator("textarea").fill("Lantern\n\nVerse 1\nThe bridge is silver\nMisc 1: Another dawn"
                                    "\n\u00a0\nExample Writer\nCCLI Song # 1234567\n© Example")
    expect(dialog.get_by_label("Название", exact=True)).to_have_value("Lantern")
    expect(dialog.locator("summary")).to_have_text("Предпросмотр · 3")
    dialog.locator("summary").click()
    expect(dialog.locator(".reader-frames section").first).to_contain_text("The bridge is silver")
    expect(dialog.locator(".reader-frames section").nth(1)).to_contain_text("Another dawn")
    expect(dialog.locator(".reader-frames section").last).to_contain_text("CCLI Song")
    expect(dialog).to_contain_text("пропускается при показе")
    dialog.locator("summary").click()
    dialog.get_by_label("Название", exact=True).fill("Evening Song " + str(width))
    dialog.locator("textarea").fill(
        "[Куплет 1]\nСвет сквозь тучи\nНаступает утро\nВижу горизонт\n"
        "[Припев]\nЗвёзды над землёй\nВ небе свет\nВ небе мир\nВот заря\nДень настал")
    split = dialog.get_by_label("Разбивка")
    expect(split).to_have_value("2")
    expect(dialog.locator("summary")).to_have_text("Предпросмотр · 5")
    split.select_option("0")
    expect(dialog.locator("summary")).to_have_text("Предпросмотр · 3")
    split.select_option("2")
    dialog.locator("summary").click()
    expect(dialog.locator(".reader-frames section")).to_have_count(5)
    capture("new")
    page.keyboard.press("Escape")
    button("Продолжить правку").click()
    if width == 1366:
        page.route("**/api/commands", lambda r: r.fulfill(status=503,json={"detail":"Проверка отказа записи"}), times=1)
        button("Сохранить и добавить в план").click()
        expect(dialog.locator("[role=alert]")).to_have_text("Проверка отказа записи")
        assert "Звёзды" in dialog.locator("textarea").input_value()
    button("Сохранить и добавить в план").click()
    expect(dialog).to_have_count(0)
    search.fill("evening song " + str(width))
    expect(rail.locator(".song-result")).to_have_count(1)
    search.fill("звезды над землей")
    expect(rail.locator(".song-result").first).to_contain_text("Evening Song")
    search.fill("звезды землей")
    expect(rail.locator(".song-result").first).to_contain_text("Evening Song")
    search.fill("звезди над землей")
    expect(rail.locator(".song-result").first).to_contain_text("Возможно")
    search.fill("звезды над землей")
    rail.locator(".song-result").first.click()
    expect(dialog.locator(".song-verse h4")).to_have_text(["Куплет 1", "Припев"])
    button("Слайды").click()
    expect(dialog.locator(".reader-frames section")).to_have_count(5)
    expect(dialog.locator(".reader-frames .song-box").first).to_have_text("Свет сквозь тучи\nНаступает утро")
    geometry = """el => {
        const frame = el.getBoundingClientRect()
        const text = el.querySelector('.song-box')
        const box = text.getBoundingClientRect()
        return [frame.width/frame.height, (box.x-frame.x)/frame.width, (box.y-frame.y)/frame.height,
                box.width/frame.width, box.height/frame.height, parseFloat(getComputedStyle(text).fontSize)/frame.width]
    }"""
    sample = dialog.locator(".reader-frames .tile-visual").first.evaluate(geometry)
    capture("slides")
    button("Открыть в сетке").click()
    expect(dialog).to_have_count(0)
    expect(rail.locator(".catalog-status")).to_have_count(0)
    expect(page.locator(".deck-grid .slide-tile")).to_have_count(5)
    original = page.locator(".deck-grid .slide-tile .tile-visual").first.evaluate(geometry)
    assert all(abs(a-b) < .001 for a,b in zip(sample, original)), (sample,original)
    expect(page.locator(".deck-grid .tile-visual .slide-emblem, .deck-grid .tile-visual .slide-name")).to_have_count(0)
    plan = state(page.request)["plan"]
    assert [len(s["text"].splitlines()) for s in plan] == [2, 1, 2, 2, 1]
    assert all(s["style"]["composition"]["primary"]["sizing"] == "auto" for s in plan)
    assert all(s["style"]["composition"]["primary"]["width"] < 1680 for s in plan)
    button("Действия с плейлистом").click()
    button("Классическая панель").click()
    page.reload()
    expect(page.locator(".catalog-source")).to_have_count(0)
    page.locator("#service-navigation-first").wait_for()
    capture("classic")
    button("Действия с плейлистом").click()
    button("Песни и сет-листы").click()
    expect(search).to_be_visible()
    rail.locator(".catalog-plan-items .catalog-row").last.click()
    button("Действия с плейлистом").click()
    button("Версия для службы…").click()
    rail.get_by_label("Название версии для службы").fill("Вариант для плана")
    button("Сохранить название").click()
    page.locator(".studio-canvas").first.wait_for()
    page.get_by_role("button", name="Кадры", exact=True).click()
    end = state(page.request)
    assert end["title"] == "Вариант для плана" and end["program"] == before["program"]
    assert end["outputs"] == before["outputs"]
    canvas = page.locator(".studio-canvas")
    expect(canvas.locator(".song-box")).to_have_text(plan[0]["text"])
    canvas.locator(".canvas-object").click()
    entry = canvas.locator(".canvas-entry")
    expect(entry).to_have_count(0)
    canvas.locator(".canvas-object").dblclick()
    expect(entry).to_be_focused()
    page.keyboard.press("Control+End")
    page.keyboard.insert_text("!")
    expect(entry).to_have_text(plan[0]["text"] + "!")
    page.keyboard.press("Control+z")
    expect(entry).to_have_text(plan[0]["text"])
    page.keyboard.press("Control+y")
    page.keyboard.press("Control+s")
    expect(page.locator(".studio-save-status")).to_contain_text("сохранён")
    saved = state(page.request)
    assert saved["program"] == before["program"] and saved["outputs"] == before["outputs"]
    assert saved["plan"][0]["text"] == plan[0]["text"] + "!"
    capture("lyrics")
    page.get_by_role("button", name="К показу", exact=True).click()
    send(page.request, "publish", targets="program", slide_id=saved["plan"][0]["id"])
    page.goto("/display/audience")
    expect(page.locator(".song-box")).to_have_text(saved["plan"][0]["text"])
    expect(page.locator(".slide-name, .slide-emblem, .slide-reference")).to_have_count(0)
    capture("audience")


if __name__ == "__main__":
    args = argparse.ArgumentParser()
    args.add_argument("--dist", type=Path, required=True)
    args.add_argument("--shots", type=Path)
    args.add_argument("--library", type=Path)
    opts = args.parse_args()
    if not opts.library:
        os.environ.update(EFIR_AGAPE_FILE=str(Path(__file__).parent / "fixtures" / "agape.json"),
                          EFIR_AGAPE_PROJECT="example", EFIR_AGAPE_BRANCH="test")
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel="chrome")
        for width, height in [(1366,768), (1920,1080), (1536,864), (2560,1440), (3440,1440)]:
            with preview(opts.dist.resolve(), opts.library) as address:
                errors = []
                page = browser.new_page(base_url=address, viewport=dict(width=width,height=height), reduced_motion="reduce")
                page.on("pageerror", lambda e: errors.append(str(e)))
                page.set_default_timeout(4500)
                prepare(page.request)
                populate(page.request)
                try:
                    check(page, opts.shots, width)
                except Exception:
                    if opts.shots:
                        page.screenshot(path=opts.shots / f"{width}-failure.png")
                    raise
                page.context.close()
                assert not errors, errors
                print(width, "OK")
        browser.close()
