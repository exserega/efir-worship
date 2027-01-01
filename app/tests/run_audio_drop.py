"""Настоящие тестовые файлы через протокол перетаскивания Chrome на временном сервере."""

import argparse
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory
from unittest.mock import patch
from uuid import uuid4

from playwright.sync_api import expect, sync_playwright

from run_editor_browser import preview
from run_media_menu import track_feeds
from browser_helpers import close_feeds


def transfer(page, target, files, shots=None, cancel=False):
    target.scroll_into_view_if_needed()
    box = target.bounding_box()
    session = page.context.new_cdp_session(page)
    data = dict(items=[], files=list(map(str, files)), dragOperationsMask=1)
    for action in ["dragEnter", "dragOver", "dragCancel" if cancel else "drop"]:
        session.send("Input.dispatchDragEvent", dict(type=action, data=data,
                     x=box["x"] + box["width"] / 2, y=box["y"] + box["height"] / 2))
        if action == "dragOver":
            expect(page.locator(".audio-drop-target")).to_be_visible()
            if shots:
                page.screenshot(path=shots / "drag.png")
    session.detach()
    expect(page.locator(".audio-drop-target")).to_have_count(0)


def check(browser, url, files, shots, group_id):
    page = browser.new_page(base_url=url, viewport={"width": 1366, "height": 768}, reduced_motion="reduce")
    page.set_default_timeout(5000)
    track_feeds(page)
    page.goto("/")
    api = page.request
    state = api.get("/api/state").json()
    dock = page.locator("#output-audio")
    picker = dock.get_by_label("Аудиоплейлист")
    tracks = dock.locator(".audio-tracks button")
    expect(picker).to_have_attribute("data-folder", group_id)
    expect(page.locator(".audio-scrub")).to_be_hidden()
    if shots:
        dock.screenshot(path=shots / "empty.png")
    transfer(page, dock, files[:1], cancel=True)
    expect(tracks).to_have_count(0)
    transfer(page, dock, files[:2], shots)
    expect(tracks).to_have_count(2)
    expect(page.locator(".audio-scrub")).to_be_visible()
    expect(picker).to_have_attribute("data-folder", group_id)
    expect(page.locator("audio")).to_have_count(0)
    expect(tracks.first).to_contain_text(files[0].name)
    expect(tracks.first.locator("small")).to_contain_text("0:12")
    tracks.first.click()
    player = page.locator("audio").first
    expect(player).to_have_js_property("paused", False)
    source = player.get_attribute("src")
    page.locator(".desk-menu-button").click()
    mode = page.get_by_role("checkbox", name="Режим служения")
    mode.check()
    page.keyboard.press("Escape")
    tracks.first.press("Delete")
    expect(page.locator(".media-inspector")).to_have_count(0)
    tracks.first.click(button="right")
    expect(page.get_by_role("menuitem", name="Удалить", exact=True)).to_be_disabled()
    page.keyboard.press("Escape")
    expect(tracks).to_have_count(2)
    expect(player).to_have_js_property("paused", False)
    page.locator(".desk-menu-button").click()
    mode.uncheck()
    page.keyboard.press("Escape")
    transfer(page, tracks.first, files[2:])
    expect(tracks).to_have_count(6)
    expect(dock.get_by_role("alert")).to_contain_text("Ошибка.txt")
    expect(player).to_have_attribute("src", source)
    expect(player).to_have_js_property("paused", False)
    if shots:
        page.screenshot(path=shots / "mixed.png")
    close_feeds(page)
    page.reload()
    expect(tracks).to_have_count(6)
    assert not api.get("/api/media").json()
    assert len(api.get("/api/media?scope=audio").json()) == 6
    assert api.post("/api/media", params=dict(playlist=group_id, filename="кадр.png"),
                    data=files[0].read_bytes()).status == 400
    picker.get_by_text("Все дорожки").click()
    dock.get_by_label("Найти дорожку").fill("пусто")
    page.route("**/api/media?filename=*", lambda route: route.fulfill(status=503, json={"detail": "Повторите импорт"}), times=1)
    transfer(page, dock, files[:1])
    expect(dock.get_by_role("alert")).to_contain_text("Повторите импорт")
    expect(dock.get_by_label("Найти дорожку")).to_have_value("пусто")
    page.set_viewport_size({"width": 390, "height": 844})
    transfer(page, dock, files[:1])
    expect(tracks).to_have_count(7)
    expect(dock.get_by_role("alert")).to_have_count(0)
    expect(picker).to_have_attribute("data-folder", "all")
    if shots:
        dock.screenshot(path=shots / "narrow.png")
    with page.expect_file_chooser() as chooser:
        dock.get_by_label("Импортировать аудио").press("Enter")
    chooser.value.set_files(files[1])
    expect(tracks).to_have_count(8)
    picker.get_by_text("Воскресное служение").click()
    expect(tracks).to_have_count(6)
    expect(page.locator("audio")).to_have_count(0)
    assert api.get("/api/state").json() == state
    close_feeds(page)
    page.close()


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--dist", type=Path, required=True)
    parser.add_argument("--shots", type=Path)
    args = parser.parse_args()
    if args.shots:
        args.shots.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory() as temp, preview(args.dist.resolve()) as url, sync_playwright() as pw:
        from backend.media_playlists import MediaPlaylist
        group_id = str(uuid4()).upper()

        def lists(db, scope):
            return [MediaPlaylist(id=group_id, name="Воскресное служение")] if scope == "audio" else []

        files = []
        for ext in ["wav", "mp3", "m4a", "flac", "ogg", "opus"]:
            path = Path(temp) / ("Проверка дорожки." + ext)
            subprocess.run(["ffmpeg", "-loglevel", "error", "-f", "lavfi", "-i",
                            "anullsrc=r=44100:cl=stereo", "-t", "12" if ext == "wav" else "1", str(path)], check=True)
            files.append(path)
        invalid = Path(temp) / "Ошибка.txt"
        invalid.write_text("test", encoding="utf-8")
        with patch("backend.media_playlists.read_playlists", lists):
            browser = pw.chromium.launch(channel="chrome", args=["--mute-audio"])
            check(browser, url, [*files, invalid], args.shots, group_id)
            browser.close()
    print("Перенос аудио, плейлист, фильтр, ошибки, повтор и сохранность воспроизведения проверены.")


if __name__ == "__main__":
    main()
