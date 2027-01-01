"""Смешанный план. Отдельная база, Agape из файла, без физических выходов."""
import argparse
import json
import os
from pathlib import Path
from tempfile import TemporaryDirectory

from playwright.sync_api import expect, sync_playwright

from run_audio_settings import upload
from run_catalog_browser import capture, state
from run_editor_browser import preview
from browser_helpers import close_feeds
from run_media_menu import track_feeds
from run_player import fixture


def check(page, shots, source):
    api = page.request
    fixture(api)
    upload(api, "Добро пожаловать.png", page.screenshot(clip=dict(x=0,y=0,width=160,height=90)), "visual")
    track_feeds(page)
    page.add_init_script("localStorage.setItem('efir-show-library','true')")
    page.goto("/")
    rail = page.locator(".catalog-rail")
    rows = rail.locator(".plan-rows .catalog-row")
    feed = page.locator(".plan-flow")
    before = state(api)
    def btn(name):
        return rail.get_by_role("button", name=name, exact=True)

    def create(menu, name, title):
        btn(menu).click()
        btn(name).click()
        field = rail.locator(".rail-inline input")
        field.fill(title)
        field.press("Enter")
        expect(field).to_have_count(0)

    btn("Материалы").click()
    menu = "Создать в библиотеке или плане"
    btn(menu).click()
    capture(page, shots, "create")
    btn("Папка библиотеки").click()
    rail.locator(".rail-inline input").press("Escape")
    expect(rail.locator(".rail-inline")).to_have_count(0)
    create(menu, "Папка библиотеки", "Воскресные материалы")
    expect(rail.locator(".catalog-row[title='Воскресные материалы'] .library-mark")).to_be_visible()
    create(menu, "Папка плейлистов", "Воскресные")
    create(menu, "Новый плейлист", "20 декабря")
    node = rail.locator(".plan-node button[title='20 декабря']")
    node.drag_to(rail.locator(".plan-folder"))
    expect(rail.locator(".plan-node[data-nested=true]")).to_contain_text("20 декабря")
    btn("Свернуть библиотеку").click()
    expect(btn("Развернуть библиотеку")).to_be_visible()
    btn("Развернуть библиотеку").click()
    for width, height in [(1366,768),(390,844),(1920,1080)]:
        page.set_viewport_size(dict(width=width,height=height))
        capture(page, shots, f"empty-{width}")
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        page.context.set_offline(True)
        page.evaluate("window.feeds.forEach(f => f.close())")
        expect(page.get_by_text("Нет связи",exact=True).first).to_be_visible()
        capture(page, shots, f"offline-{width}")
        page.context.set_offline(False)
        expect(btn(menu)).to_be_enabled()

    btn(menu).click()
    btn("Из сет-листа…").click()
    rail.locator(".song-result").first.click(button="right")
    page.get_by_role("menuitem", name="Создать план для правки…").click()
    dialog = rail.locator(".rail-popup[open]")
    dialog.get_by_label("Название").fill("Хвала")
    dialog.get_by_role("button", name="Создать план").click()
    expect(rows).to_have_count(2)
    original = state(api)["library"]
    data = json.loads(source.read_text(encoding="utf8"))
    data["lists"][0]["items"][0]["order"] = 0
    source.write_text(json.dumps(data),encoding="utf8")
    btn("Обновить Agape").click()
    btn("Сет-лист изменился · Сравнить").click()
    expect(rail.locator(".setlist-compare")).to_be_visible()
    capture(page,shots,"changes")
    btn("Закрыть").click()
    assert state(api)["library"]["items"] == original["items"]
    btn("Материалы").click()
    create("Добавить материал","Раздел","Объявления")
    create("Добавить материал","Заметка оператора","Дождаться выхода пастора")
    expect(rows).to_have_count(4)
    target = rail.locator(".plan-rows")
    video = page.locator("button.media-tile[title$='.mp4']")
    audio = page.locator("#output-audio .audio-tracks button.catalog-row").first
    for index, media in enumerate((video, audio), 5):
        media.drag_to(target, target_position={"x":40, "y":target.bounding_box()["height"]-8})
        expect(rows).to_have_count(index)
    page.locator("button.media-tile[title$='.png']").click(button="right")
    page.get_by_role("menuitem",name="Добавить в план",exact=True).click()
    expect(rows).to_have_count(7)
    expect(feed.locator(".plan-media")).to_have_count(3)
    expect(rows.nth(4)).to_contain_text("1:15")
    expect(rows.nth(5)).to_contain_text("1:05")
    rows.nth(4).click()
    expect(rows.nth(4)).to_have_attribute("aria-pressed","true")
    feed.locator(".plan-cover").first.click()
    expect(page.locator("dialog.plan-preview[open]")).to_be_visible()
    page.keyboard.press("Escape")
    expect(page.locator("dialog.plan-preview[open]")).to_have_count(0)
    after = state(api)
    assert [item.get("extra",{}).get("kind") for item in after["library"]["items"][2:]] == [
        "section","note","video","audio","image"]
    assert before["program"] == after["program"] and before["outputs"] == after["outputs"]
    capture(page,shots,"mixed")
    music = page.locator(".transport-strip audio")
    def use(kind, name):
        feed.locator(f'[data-media-kind="{kind}"]').get_by_role("button",name=name,exact=True).click()
    use("audio","Воспроизвести")
    expect(music).to_have_js_property("paused", False)
    use("video","Запустить ролик")
    strip = page.locator(".transport-strip")
    strip.get_by_role("button",name="Приостановить ролик").click()
    expect(feed.locator('[data-media-kind="video"]')).to_contain_text("Пауза")
    expect(music).to_have_js_property("paused", False)
    use("audio","Пауза")
    expect(music).to_have_js_property("paused", True)
    capture(page,shots,"players")
    use("audio","Остановить")
    use("video","Остановить")
    use("image","Как фон")
    expect(feed.locator('[data-media-kind="image"]')).to_contain_text("На фоне")
    use("image","Снять")
    expect(feed.locator('[data-media-kind="image"]')).not_to_contain_text("На фоне")
    for width, height in [(1366,768),(390,844),(2560,1440),(3440,1440)]:
        page.set_viewport_size(dict(width=width,height=height))
        capture(page, shots, f"mixed-{width}")
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    assert not state(api)["program"].get("media")
    close_feeds(page)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--dist", type=Path, required=True)
    parser.add_argument("--shots", type=Path)
    args = parser.parse_args()
    with TemporaryDirectory() as tmp, sync_playwright() as pw:
        source = Path(tmp) / "agape.json"
        source.write_bytes((Path(__file__).parent / "fixtures/agape.json").read_bytes())
        os.environ.update(EFIR_AGAPE_FILE=str(source), EFIR_AGAPE_PROJECT="example", EFIR_AGAPE_BRANCH="test")
        with preview(args.dist.resolve()) as address:
            browser = pw.chromium.launch(channel="chrome", args=["--mute-audio"])
            page = browser.new_page(base_url=address, viewport=dict(width=1920,height=1080), reduced_motion="reduce")
            errors = []
            page.on("pageerror", lambda e: errors.append(str(e)))
            page.set_default_timeout(5500)
            try:
                check(page,args.shots,source)
                assert not errors, errors
            except Exception:
                capture(page,args.shots,"failure")
                raise
            finally:
                browser.close()
    print("Сет-лист, смешанный план и плееры проверены.")
