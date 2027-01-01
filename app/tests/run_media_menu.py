"""Проверка контекстного меню на временной базе с тестовыми изображениями и видео."""

import argparse
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory

from playwright.sync_api import expect, sync_playwright
from run_catalog_browser import capture, populate, state
from run_editor_browser import prepare, preview, send
from browser_helpers import close_feeds
from media_properties_browser import check_properties, check_replacement, check_video_replacement, mock_origins


def track_feeds(page):
    page.add_init_script("""{
        window.feeds = new Set()
        window.WebSocket = class extends WebSocket {
            constructor(...args) {
                super(...args)
                window.feeds.add(this)
                this.addEventListener('close', () => window.feeds.delete(this))
                if (new URL(args[0]).pathname === '/ws') window.feed = this
            }
        }
    }""")


def populate_media(api):
    prepare(api)
    populate(api)
    with TemporaryDirectory() as folder:
        for name, source in [
            ("Свет над горами.png", "gradients=s=640x300:c0=0x354795:c1=0xee9867:x0=0:y0=0:x1=550:y1=260"),
            ("Воскресная встреча · Қош келдіңіз · Добро пожаловать.mp4", "testsrc2=size=480x270:rate=25"),
            ("Вечер.png", "gradients=s=360x320:c0=0x20354b:c1=0x269a89:x0=0:y0=0:x1=350:y1=290"),
        ]:
            path = Path(folder) / name
            params = ["-frames:v", "1"] if name.endswith("png") else ["-t", "2", "-c:v", "libx264"]
            subprocess.run(["ffmpeg", "-loglevel", "error", "-f", "lavfi", "-i", source, *params, str(path)], check=True)
            response = api.post("/api/media", params={"filename": name}, data=path.read_bytes())
            assert response.ok, response.text()


def check(browser, address, shots, workflow_only=False):
    api = browser.new_context(base_url=address).request
    populate_media(api)
    before = state(api)
    for width, height in ([(1920, 1080), (2560, 1440), (3440, 1440), (1366, 768), (390, 844), (1536, 864)] if not workflow_only else []):
        page = browser.new_page(base_url=address, viewport=dict(width=width, height=height),
                                device_scale_factor=1.25 if width == 1536 else 1, reduced_motion="reduce")
        page.set_default_timeout(3500)
        track_feeds(page)
        if width in (1920, 390):
            mock_origins(page, missing=width == 390)
        page.goto("/")
        tiles = page.locator("button.media-tile")
        expect(tiles).to_have_count(3)
        for number in [0, 1]:
            tile = tiles.nth(number)
            tile.scroll_into_view_if_needed()
            page.evaluate("window.addEventListener('contextmenu', e => window.prevented = e.defaultPrevented, {once:true})")
            tile.click(button="right")
            capture(page, shots, f"menu-{width}-{number}")
            assert page.evaluate("window.prevented"), "Появится меню браузера"
            menu = page.locator(".media-menu").first
            expect(menu).to_be_in_viewport(ratio=1)
            if width in (390, 1920):
                scale = menu.get_by_role("menuitem", name="Масштабирование", exact=True)
                scale.click()
                expect(page.locator(".media-submenu")).to_be_in_viewport(ratio=1)
                page.keyboard.press("Escape")
                expect(scale).to_be_focused()
            page.keyboard.press("Escape")
            expect(tile).to_be_focused()
        check_properties(page, shots, width)
        if width in (390, 1920):
            query = page.get_by_label("Найти медиафайл")
            query.fill("свет")
            expect(tiles).to_have_count(1)
            query.fill("ничего похожего")
            expect(page.locator(".media-empty")).to_be_visible()
            query.fill("")
            page.evaluate("feed.close()")
            expect(tiles.first).to_be_disabled()
            expect(tiles.first).to_be_enabled()
        close_feeds(page)
        page.close()
    assert state(api) == before
    workflow(browser, address, shots)


def workflow(browser, address, shots):
    page = browser.new_page(base_url=address, viewport=dict(width=1366, height=768))
    track_feeds(page)
    page.set_default_timeout(4200)
    errors = []
    page.on("pageerror", lambda err: errors.append(str(err)))
    page.goto("/")
    api = page.request
    before = state(api)
    tiles = page.locator("button.media-tile")
    first, video = tiles.nth(0), tiles.nth(1)
    dialog = page.locator("dialog.cue-inspector")
    menu = page.locator(".media-menu").first

    def item(name):
        return menu.get_by_role("menuitem", name=name, exact=True)

    def button(name):
        return dialog.get_by_role("button", name=name, exact=True)

    def save():
        button("Сохранить").click()
        expect(dialog).to_have_count(0)
        expect(first).to_be_enabled()

    page.locator("#deck-slide-welcome").click(button="right")
    slide_menu = page.locator('[role=menu][aria-label^="Действия со слайдом"]')
    expect(slide_menu.get_by_text("Быстрое редактирование")).to_be_visible()
    expect(slide_menu.get_by_text("Свойства…")).to_have_count(0)
    expect(slide_menu.get_by_text("Инспектор…")).to_have_count(0)
    expect(menu).to_have_count(0)
    capture(page, shots, "slide-menu")
    page.keyboard.press("Escape")
    video.press("Shift+F10")
    expect(slide_menu).to_have_count(0)
    expect(menu.get_by_text("Быстрое редактирование")).to_have_count(0)
    expect(item("Свойства…")).to_be_focused()
    page.keyboard.press("ArrowDown")
    page.keyboard.press("ArrowDown")
    page.keyboard.press("ArrowRight")
    sub = page.locator(".media-submenu")
    expect(sub.get_by_text("Фон", exact=True)).to_be_focused()
    capture(page, shots, "submenu")
    page.keyboard.press("Escape")
    expect(item("Поведение")).to_be_focused()
    item("Свойства…").click()
    expect(dialog).to_have_attribute("aria-label", "Свойства видео")
    expect(dialog.locator(".cue-info")).to_contain_text("480 × 270")
    expect(dialog.locator(".cue-info")).to_contain_text("25,00 кадр/с")
    expect(dialog.locator(".cue-info")).to_contain_text("H264")
    button("Смотреть").click()
    page.wait_for_function("document.querySelector('.cue-preview video').currentTime > .1")
    button("Пауза").click()
    button("Вперёд на 15 секунд").click()
    expect(dialog.locator(".cue-transport output").first).to_have_text("00:02,000")
    button("Назад на 15 секунд").click()
    expect(dialog.locator(".cue-transport output").first).to_have_text("00:00,000")
    dialog.get_by_label("Кадр предпросмотра").fill("0.7")
    slider = dialog.get_by_label("Кадр предпросмотра")
    slider.press("ArrowRight")
    expect(dialog.locator(".cue-transport output").first).to_have_text("00:00,721")
    button("Предыдущий кадр").click()
    expect(dialog.locator(".cue-transport output").first).to_have_text("00:00,681")
    button("Следующий кадр").click()
    button("Установить на текущий кадр").click()
    expect(dialog.locator(".cue-poster output")).to_have_text("00:00;18")
    page.wait_for_function("""[...document.querySelectorAll('.cue-body video')].every(v =>
        v.readyState >= 2 && !v.seeking && Math.abs(v.currentTime - .721) < .002)""")
    pixels = """v => {
        const canvas = document.createElement('canvas')
        canvas.getContext('2d').drawImage(v, 0, 0, 300, 150)
        return canvas.toDataURL()
    }"""
    saved_frame = dialog.locator(".cue-preview video").evaluate(pixels)
    assert dialog.locator(".cue-poster video").evaluate(pixels) == saved_frame
    capture(page, shots, "inspector")
    button("Показ").click()
    dialog.get_by_label("Поведение").select_option("true")
    button("Воспроизведение").click()
    dialog.get_by_role("combobox", name="Воспроизведение", exact=True).select_option("count")
    dialog.get_by_label("Петля с плавной стыковкой").check()
    dialog.get_by_label("По окончании").select_option("clear")
    dialog.get_by_label("Следующая вставка").select_option("next")
    capture(page, shots, "playback")
    page.keyboard.press("Escape")
    button("Продолжить правку").click()
    button("Переходы").click()
    dialog.get_by_label("Фильтр переходов").fill("штор")
    button("Шторка").click()
    button("Добавить в избранное").click()
    dialog.get_by_label("Фильтр переходов").fill("")
    dialog.get_by_label("Длительность, мс").fill("850")
    button("Проверить переход").click()
    page.wait_for_timeout(200)
    if shots:
        page.screenshot(path=shots / "transition.png")
    expect(dialog.locator(".cue-effect .cue-in")).to_have_css("animation-name", "cue-wipe")
    save()
    expect(video).to_be_focused()
    assert state(api) == before
    first.click(button="right")
    item("Масштабирование").hover()
    sub.get_by_text("Растянуть с заполнением", exact=True).click()
    expect(page.get_by_label("Масштаб фона")).to_have_value("fill")
    first.click()
    page.wait_for_function("!!document.querySelector('.live-screen [data-fit=fill]')")
    program = state(api)["program"]
    assert program["base_id"] == "welcome"
    first.click(button="right")
    page.keyboard.press("F2")
    field = dialog.get_by_label("Название")
    field.fill("Новый фон")
    page.route("**/api/media/change", lambda route: route.fulfill(status=503, json={"detail": "Нет связи"}), times=1)
    button("Сохранить").click()
    expect(dialog.get_by_role("alert")).to_have_text("Нет связи")
    expect(field).to_have_value("Новый фон")
    capture(page, shots, "retry")
    save()
    expect(first).to_have_attribute("aria-label", "Новый фон")
    assert state(api)["program"] == program
    first.press("Control+d")
    expect(tiles).to_have_count(4)
    tiles.nth(1).press("Delete")
    button("Удалить").click()
    expect(tiles).to_have_count(3)
    first.press("Control+c")
    tiles.last.press("Control+v")
    expect(tiles).to_have_count(4)
    tiles.last.press("Control+x")
    first.press("Control+v")
    expect(tiles.nth(1)).to_have_attribute("aria-label", "Новый фон — копия")
    assert state(api)["program"] == program
    page.get_by_label("Список медиа", exact=True).click()
    tiles.first.click(button="right")
    item("Тип альфа-канала").click()
    sub.get_by_text("Предумноженный").click()
    expect(first).to_be_enabled()
    first.click(button="right")
    item("Свойства…").click()
    expect(dialog).to_have_attribute("aria-label", "Свойства изображения")
    expect(dialog.locator("canvas")).to_have_count(1)
    page.set_viewport_size(dict(width=390, height=844))
    capture(page, shots, "inspector-narrow")
    button("Закрыть").click()
    first.press("F2")
    dialog.get_by_label("Название").fill("Не сохранять")
    page.keyboard.press("Escape")
    button("Отбросить правки").click()
    expect(first).to_have_attribute("aria-label", "Новый фон")
    first.press("F2")
    dialog.get_by_label("Название").fill("Фон после правки")
    page.keyboard.press("Escape")
    button("Сохранить и выйти").click()
    expect(first).to_have_attribute("aria-label", "Фон после правки")
    page.set_viewport_size(dict(width=1366, height=768))
    close_feeds(page)
    page.reload()
    clip = page.locator("button.media-tile[title$='.mp4']")
    clip.click(button="right")
    item("Поведение при воспроизведении").click()
    capture(page, shots, "menu-playback")
    expect(sub.get_by_text("Повторять указанное количество раз…")).to_have_attribute("aria-checked", "true")
    page.keyboard.press("Escape")
    page.keyboard.press("Escape")
    expect(menu).to_have_count(0)
    page.get_by_label("Плитки медиа", exact=True).click()
    page.wait_for_function("document.querySelector('.media-thumb video')?.currentTime > .7")
    assert clip.locator("video").evaluate(pixels) == saved_frame
    clip.click(button="right")
    item("Переходы…").click()
    expect(dialog.get_by_text("Недавние", exact=False)).to_be_visible()
    expect(button("Убрать из избранного")).to_be_visible()
    button("Убрать").click()
    button("Отмена").click()
    clip.click(button="right")
    item("Поведение в цикле").click()
    page.keyboard.press("ArrowDown")
    page.keyboard.press("ArrowRight")
    expect(sub.last.get_by_text("450 мс")).to_have_attribute("aria-checked", "true")
    capture(page, shots, "menu-loop")
    sub.last.get_by_text("250 мс").click()
    expect(clip).to_be_enabled()
    viewer = browser.new_page(base_url=address)
    track_feeds(viewer)
    viewer.goto("/display/audience")
    expect(viewer.locator("[data-fit=fill]")).to_be_visible()
    check_replacement(page, viewer, shots)
    clip.click()
    viewer.wait_for_function("document.querySelector('video')?.currentTime > 0.1")
    current = state(api)["program"]
    assert current["media"]["asset"]["options"]["soft_ms"] == 250
    assert current["media"]["asset"]["options"]["transition"] == "wipe"
    assert current["base"] is None and current["media"]["pending"]
    assert current["media"]["asset"]["options"]["foreground"]
    send(api, "media_transport", targets="program", operation="pause")
    viewer.wait_for_function("document.querySelector('video')?.paused")
    send(api, "media_seek", targets="program", asset_id=current["media"]["asset"]["id"], position_ms=3500)
    send(api, "media_transport", targets="program", operation="resume")
    following = current["media"]["pending"][0]["id"]
    expect(viewer.locator(f'[data-media-id="{following}"]')).to_be_visible()
    assert state(api)["program"]["media"]["asset"]["id"] == following
    check_video_replacement(page, clip)
    close_feeds(viewer)
    close_feeds(page)
    viewer.close()
    assert not errors, errors
    page.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--dist", type=Path, required=True)
    parser.add_argument("--shots", type=Path)
    parser.add_argument("--workflow", action="store_true")
    args = parser.parse_args()
    with preview(args.dist.resolve()) as address, sync_playwright() as pw:
        browser = pw.chromium.launch(channel="chrome")
        check(browser, address, args.shots, args.workflow)
        browser.close()
    print("Меню и кадр проверены.")
