"""Управление папками на тестовой базе без доступа к рабочему плееру."""
import argparse
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory

from playwright.sync_api import expect, sync_playwright
from run_editor_browser import preview


def check(page, source, shots):
    api = page.request
    page.add_init_script("localStorage.setItem('efir.dock.view', 'classic')")
    page.goto("/")
    dock = page.locator("#output-audio")
    picker = dock.get_by_label("Аудиоплейлист")
    popup = dock.locator(".folder-popup")
    dialog = dock.locator(".folder-dialog")
    rows = dock.locator(".audio-tracks button.catalog-row")
    expect(picker).to_be_enabled()
    for name in ("Утро", "Вечер"):
        resp = api.post("/api/media", params=dict(scope="audio", filename=name + ".mp3", audio_duration=90),
                        data=source.read_bytes())
        assert resp.ok, resp.text()
    page.reload()
    expect(rows).to_have_count(2)
    before = api.get("/api/state").json()

    def form(name):
        dialog.get_by_label("Название папки").fill(name)
        dialog.get_by_label("Название папки").press("Enter")
        expect(dialog).to_be_hidden()
        expect(picker).to_have_text(name)

    def options(name):
        picker.click(button="right")
        popup.get_by_text(name, exact=True).click()

    def select(name):
        picker.click()
        popup.get_by_text(name, exact=name != "Все дорожки").click()

    def drag(row, target, copy=False):
        if copy:
            page.keyboard.down("Control")
        row.hover()
        page.mouse.down()
        def hover(button):
            rect = button.bounding_box()
            page.mouse.move(rect["x"] + 15, rect["y"] + 12, steps=12)
            page.mouse.move(rect["x"] + 16, rect["y"] + 12)
        hover(picker)
        expect(popup).to_be_visible()
        hover(popup.get_by_title(target, exact=True))
        page.mouse.up()
        if copy:
            page.keyboard.up("Control")
        expect(popup).to_be_hidden()
        expect(dock.get_by_role("status").filter(has_text=target.split(" / ")[-1])).to_be_visible()

    dock.get_by_label("Создать папку").click()
    page.route("**/api/media/audio-folders", lambda route: route.abort(), times=1)
    dialog.get_by_label("Название папки").fill("Музыка")
    dialog.get_by_label("Название папки").press("Enter")
    expect(dialog.get_by_role("alert")).to_contain_text("Нет связи")
    expect(dialog.get_by_label("Название папки")).to_have_value("Музыка")
    form("Музыка")
    options("Создать вложенную папку")
    form("Подготовка")
    options("Переименовать")
    form("Молитва")
    select("Все дорожки")
    rows.first.click(button="right")
    page.get_by_role("menuitem", name="Добавить в папку").click()
    page.get_by_role("menuitem", name="Музыка", exact=True).click()
    expect(dock).to_contain_text("Добавлено")
    select("Музыка")
    expect(rows).to_have_count(1)
    rows.first.click()
    player = page.locator(".audio-player audio")
    expect(player).to_have_js_property("paused", False)
    playing = player.get_attribute("src")
    options("Дублировать")
    form("Запас")
    expect(rows).to_have_count(1)
    picker.click()
    popup.get_by_text("Запас", exact=True).drag_to(popup.get_by_text("Музыка", exact=True),
                                                target_position=dict(x=10, y=1))
    expect(popup).to_be_hidden()
    expect(picker).to_be_enabled()
    picker.click()
    expect(popup.locator(".folder-line").first).to_contain_text("Запас")
    page.keyboard.press("Escape")
    select("Музыка")
    drag(rows.first, "Запас / Молитва", True)  # Путь виден при наведении
    expect(rows).to_have_count(1)
    drag(rows.first, "Музыка / Молитва")
    expect(rows).to_have_count(0)
    options("Переименовать")
    form("Музыка для воскресного собрания и праздничных богослужений")
    for width, height in ((1920, 1080), (390, 844)):
        page.set_viewport_size(dict(width=width, height=height))
        picker.click()
        expect(popup).to_be_in_viewport(ratio=1)
        assert popup.evaluate("el => el.scrollWidth <= el.clientWidth + 1")
        popup.screenshot(path=shots / f"folders-{width}.png")
        page.keyboard.press("Escape")
        options("Удалить папку")
        dialog.screenshot(path=shots / f"confirm-{width}.png")
        page.keyboard.press("Escape")
    options("Удалить папку")
    dialog.get_by_text("Удалить", exact=True).click()
    expect(picker).to_have_text("Все дорожки")
    expect(rows).to_have_count(2)
    expect(player).to_have_attribute("src", playing)
    expect(player).to_have_js_property("paused", False)
    select("Молитва")
    page.reload()
    expect(picker).to_have_text("Молитва")
    expect(rows).to_have_count(1)
    assert api.get("/api/state").json() == before


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--dist", type=Path, required=True)
    parser.add_argument("--shots", type=Path, required=True)
    args = parser.parse_args()
    args.shots.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory() as tmp, preview(args.dist.resolve()) as url, sync_playwright() as pw:
        source = Path(tmp) / "music.mp3"
        subprocess.run(["ffmpeg", "-loglevel", "error", "-f", "lavfi", "-i", "sine=frequency=220",
                        "-t", "90", str(source)], check=True)
        browser = pw.chromium.launch(channel="chrome", args=["--mute-audio"])
        page = browser.new_page(base_url=url, viewport=dict(width=1920, height=1080), reduced_motion="reduce")
        page.set_default_timeout(4000)
        errors = []
        page.on("pageerror", lambda error: errors.append(str(error)))
        try:
            check(page, source, args.shots)
        finally:
            page.screenshot(path=args.shots / "last.png")
            browser.close()
        assert not errors, errors
        print("Папки и перенос дорожек проверены.")
