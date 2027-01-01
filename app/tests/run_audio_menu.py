"""ПКМ, команды аудиотеки и изоляция звучащих дорожек от действий в меню."""

import argparse
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory
from unittest.mock import patch
from uuid import uuid4

from playwright.sync_api import expect, sync_playwright

from audio_player_browser import check_effect, check_player, check_preview
from run_editor_browser import preview
from run_media_menu import populate_media, track_feeds
from browser_helpers import close_feeds

BEHAVIOR = "Поведение при воспроизведении"


def check(browser, url, shots, source, group):
    api = browser.new_context(base_url=url).request
    populate_media(api)
    before = api.get("/api/state").json()
    for name in ["Утро.mp3", "Воскресная встреча · Длинное название аудиозаписи для служения.mp3",
                 "Звонок.mp3", "Заключение.mp3"]:
        res = api.post("/api/media", params=dict(scope="audio", filename=name, playlist=group, audio_duration=45),
                       data=source.read_bytes())
        assert res.ok, res.text()
    for width, height in [(390, 844), (1366, 768), (1536, 864), (2560, 1440), (3440, 1440), (1920, 1080)]:
        page = browser.new_page(base_url=url, viewport=dict(width=width, height=height),
                                device_scale_factor=1.25 if width == 1536 else 1, reduced_motion="reduce")
        page.set_default_timeout(5000)
        track_feeds(page)
        page.goto("/")
        dock = page.locator("#output-audio")
        rows = dock.locator(".audio-tracks button.catalog-row")
        expect(rows).to_have_count(4)
        second = rows.nth(1)
        menu = page.locator(".media-menu").first
        dialog = page.locator("dialog.cue-inspector")
        second.click(button="right")
        expect(menu).to_be_in_viewport(ratio=1)
        expect(menu.locator("button")).to_have_count(7)
        expect(menu.get_by_role("menuitem", name="Добавить в план")).to_be_visible()
        expect(page.locator("audio")).to_have_count(0)
        page.screenshot(path=shots / f"menu-{width}.png")
        menu.get_by_text(BEHAVIOR).click()
        expect(page.locator(".media-submenu")).to_be_in_viewport(ratio=1)
        expect(page.get_by_role("menuitemradio", name="Остановить")).to_have_attribute("aria-checked", "true")
        if width == 1920:
            page.screenshot(path=shots / "submenu.png", clip=dict(x=1310, y=660, width=610, height=420))
        page.keyboard.press("Escape")
        menu.get_by_text("Свойства…").click()
        expect(dialog.get_by_role("slider", name="Позиция прослушивания")).to_be_enabled()
        expect(dialog.locator(".audio-wave")).to_be_visible()
        expect(dialog.locator("audio")).to_have_js_property("paused", True)
        dialog.screenshot(path=shots / f"properties-{width}.png")
        page.keyboard.press("Escape")
        expect(second).to_be_focused()
        if width != 1920:
            close_feeds(page)
            page.close()

    picker = dock.get_by_label("Аудиоплейлист")
    button = lambda name: dialog.get_by_role("button", name=name, exact=True)
    second.press("Shift+F10")
    page.keyboard.press("Enter")
    expect(dialog.locator(".original-path")).to_contain_text("Windows")
    page.keyboard.press("Escape")
    expect(page.locator("audio")).to_have_count(0)
    row_y = rows.first.bounding_box()["y"]
    rows.first.click()
    player = page.locator(".audio-player audio")
    expect(player).to_have_js_property("paused", False)
    assert abs(row_y - rows.first.bounding_box()["y"]) < 1
    original = player.get_attribute("src")
    second.press("F2")
    title = dialog.get_by_role("textbox")
    title.fill("Служение")
    page.route("**/api/media/change", lambda r: r.fulfill(status=503, json={"detail": "Повторите сохранение"}), times=1)
    button("Сохранить").click()
    expect(dialog.get_by_role("alert")).to_contain_text("Повторите")
    expect(title).to_have_value("Служение")
    button("Сохранить").click()
    expect(second).to_contain_text("Служение")
    expect(player).to_have_attribute("src", original)
    expect(player).to_have_js_property("paused", False)
    check_effect(page, second, player)
    check_player(page, player, shots)
    second.click()
    second.click()
    effects = page.locator("audio.audio-effect")
    expect(effects).to_have_count(2)
    expect(effects.last).to_have_js_property("paused", False)
    expect(player).to_have_js_property("paused", False)
    page.get_by_label("Остановить музыку", exact=True).click()
    expect(effects).to_have_count(0)
    expect(player).to_have_js_property("paused", True)
    second.click(button="right")
    menu.get_by_text("Задать тип «аудиодорожка»").click()
    expect(second.locator('[aria-label="Аудиодорожка"]')).to_have_count(1)
    rows.first.press("Shift+F10")
    for key in ["ArrowDown", "ArrowRight", "ArrowDown", "Enter"]:
        page.keyboard.press(key)
    expect(player).to_have_js_property("loop", True)
    rows.first.click()
    expect(player).to_have_js_property("paused", False)
    rows.first.click(button="right")
    menu.get_by_text(BEHAVIOR).click()
    page.get_by_role("menuitemradio", name="Следующая дорожка").click()
    expect(player).to_have_js_property("loop", False)
    expect(page.locator(".audio-player")).to_contain_text("Далее · Служение")
    player.evaluate("a => a.currentTime = a.duration - .15")
    expect(player).not_to_have_attribute("src", original)
    expect(player).to_have_js_property("paused", False)
    expect(second).to_have_attribute("aria-pressed", "true")
    playing = player.get_attribute("src")
    second.click(button="right")
    menu.get_by_text("Свойства…").click()
    check_preview(page, dialog, player)
    expect(dialog.locator("audio")).to_have_js_property("paused", False)
    button("Пауза").click()
    button("Вперёд на 15 секунд").click()
    assert dialog.locator("audio").evaluate("a => a.currentTime") > 14
    dialog.locator("input[type=file]").set_input_files(source)
    expect(dialog.locator(".cue-filename")).to_contain_text("замена после сохранения")
    dialog.get_by_label("Громкость, %").fill("50")
    button("Сохранить").click()
    expect(dialog).to_have_count(0)
    expect(player).to_have_js_property("volume", .3)
    expect(player).to_have_attribute("src", playing)
    expect(player).to_have_js_property("paused", False)
    second.press("Delete")
    expect(dialog).to_contain_text("из этого списка")
    page.keyboard.press("Escape")
    expect(rows).to_have_count(4)
    second.press("Delete")
    button("Удалить").click()
    expect(rows).to_have_count(3)
    expect(player).to_have_js_property("paused", False)
    picker.get_by_text("Все дорожки").click()
    expect(rows).to_have_count(4)
    dock.get_by_label("Найти дорожку").fill("служение")
    expect(rows).to_have_count(1)
    rows.first.click()
    expect(player).not_to_have_attribute("src", playing)
    rows.first.press("Delete")
    expect(dialog).to_contain_text("из аудиотеки и всех плейлистов")
    button("Удалить").click()
    expect(rows).to_have_count(0)
    close_feeds(page)
    page.reload()
    expect(rows).to_have_count(3)
    expect(picker).to_have_attribute("data-folder", "all")
    picker.get_by_text("Воскресное служение", exact=True).click()
    expect(picker).to_have_attribute("data-folder", group)
    expect(rows.first.get_by_label("Следующая дорожка")).to_have_count(1)
    assert api.get("/api/state").json() == before
    close_feeds(page)
    page.close()


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--dist", type=Path, required=True)
    parser.add_argument("--shots", type=Path, required=True)
    args = parser.parse_args()
    args.shots.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory() as folder, preview(args.dist.resolve()) as url, sync_playwright() as pw:
        from backend.media_playlists import MediaPlaylist
        group = str(uuid4()).upper()

        def lists(db, scope):
            return [MediaPlaylist(id=group, name="Воскресное служение")] if scope == "audio" else []

        source = Path(folder) / "Проверка.mp3"
        subprocess.run(["ffmpeg", "-loglevel", "error", "-f", "lavfi", "-i",
                        "aevalsrc=0.03*sin(2*PI*220*t)*(1+sin(1.3*t)+sin(4*t)):s=22050",
                        "-t", "45", str(source)], check=True)
        with patch("backend.media_playlists.read_playlists", lists):
            browser = pw.chromium.launch(channel="chrome", args=["--mute-audio"])
            check(browser, url, args.shots, source, group)
            browser.close()
    print("Меню аудио, клавиатура, эффекты, автосмена, свойства, замена и удаление проверены.")


if __name__ == "__main__":
    main()
