"""Два вида пульта, аудиотека и карточки на изолированной базе."""

import argparse
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory

from playwright.sync_api import expect, sync_playwright
from run_editor_browser import prepare, preview, send


def check(page, shots, source):
    api = page.request
    prepare(api)
    send(api, "screen", surface="stage", value=False)
    for name in ["Свет", "Тихая музыка для начала и завершения служения", "Объявления"]:
        response = api.post("/api/media", params=dict(scope="audio", filename=name + ".mp3", audio_duration=90),
                            data=source.read_bytes())
        assert response.ok, response.text()
    page.add_init_script("""{
        Object.defineProperty(window.chrome, 'webview', {value: Object.assign(new EventTarget(), {postMessage() {}})})
        const key = 'efir.dock.navigation.v1'
        if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify({
            tabs: ['audio', 'timers', 'songs', 'voice', 'stage'], hidden: ['props']
        }))
    }""")
    page.goto("/")
    dock = page.locator(".output-dock")
    rail = dock.locator(".dock-tabs")
    tab = lambda name: rail.get_by_role("button", name=name, exact=True)
    read = lambda: api.get("/api/state").json()
    before = read()

    def view(mode):
        page.evaluate("""mode => chrome.webview.dispatchEvent(
            new MessageEvent('message', { data: 'dock-' + mode }))""", mode)
        expect(dock.locator(".output-tools")).to_have_attribute("data-view", mode)

    expect(tab("Сцена")).to_be_visible()
    expect(tab("Устный перевод")).to_be_visible()
    tab("Аудио").press("ArrowDown")
    expect(tab("Таймеры")).to_be_focused()
    expect(tab("Аудио")).to_have_attribute("aria-pressed", "true")
    view("classic")
    page.reload()
    expect(tab("Устный перевод")).to_be_hidden()
    expect(tab("Сцена")).to_be_visible()
    expect(dock.locator(".folder-trigger")).to_be_visible()
    view("side")
    rail.click(button="right")
    settings = page.get_by_role("dialog", name="Настроить панель")
    settings.get_by_text("По умолчанию").click()
    settings.get_by_text("Сохранить", exact=True).click()
    expect(tab("Сцена")).to_be_hidden()
    folders = dock.locator(".folder-list")
    rows = dock.locator(".audio-tracks .catalog-row")
    dialog = dock.locator(".folder-dialog")
    split = dock.get_by_role("separator", name="Высота папок аудио")
    expect(rows).to_have_count(3)
    for name in ("Музыка", "Отбивки", "Фоновая музыка перед началом служения"):
        dock.get_by_label("Создать папку").click()
        dialog.get_by_label("Название папки").fill(name)
        dialog.get_by_label("Название папки").press("Enter")
        expect(folders.locator("button[aria-pressed=true]")).to_contain_text(name)
    folders.get_by_title("Отбивки", exact=True).click(button="right")
    dock.locator(".folder-popup:popover-open").get_by_text("Переименовать").click()
    dialog.get_by_label("Название папки").fill("Сигналы")
    dialog.get_by_label("Название папки").press("Enter")
    expect(folders.get_by_title("Сигналы")).to_be_visible()
    size = int(split.get_attribute("aria-valuenow"))
    split.press("ArrowDown")
    expect(split).to_have_attribute("aria-valuenow", str(size + 12))
    page.reload()
    expect(split).to_have_attribute("aria-valuenow", str(size + 12))
    split.press("Enter")
    folders.get_by_text("Все дорожки").click()
    expect(rows).to_have_count(3)
    rows.first.drag_to(folders.get_by_title("Музыка", exact=True))
    expect(dock.get_by_role("status").filter(has_text="Музыка")).to_be_visible()
    folders.get_by_title("Музыка", exact=True).click()
    expect(rows).to_have_count(1)
    rows.first.click()
    audio = dock.locator(".audio-player audio")
    expect(audio).to_have_js_property("paused", False)
    original = audio.element_handle()
    folders.get_by_text("Все дорожки").click()
    expect(rows).to_have_count(3)
    expect(dock.locator(".audio-split > .split-rest h3")).to_contain_text("4:30")
    assert read() == before
    for width, height in ((1366, 768), (390, 844), (1920, 1080)):
        page.set_viewport_size(dict(width=width, height=height))
        expect(rows.first).to_be_visible()
        if width == 390:
            dock.scroll_into_view_if_needed()
        expect(rows.first).to_be_in_viewport(ratio=1)
        assert dock.locator(".split-rest .audio-tracks").bounding_box()["height"] >= 40
        assert rows.first.bounding_box()["y"] > folders.bounding_box()["y"]
        assert folders.evaluate("e => e.scrollWidth <= e.clientWidth + 1")
        dock.screenshot(path=shots / f"audio-{width}.png")

    tab("Таймеры").click()
    cards = dock.locator(".show-timer")
    for name, seconds in [("Проповедь", 240), ("Обсуждение в группах", 1200), ("Фойе", 1800)]:
        add = dock.get_by_label("Добавить таймер")
        add.click()
        dock.get_by_label("Название таймера").fill(name)
        dock.get_by_label("Длительность, сек").fill(str(seconds))
        dock.locator(".timer-save").click()
        expect(cards.filter(has_text=name)).to_be_visible()
    header = cards.nth(1).locator(".timer-disclosure")
    revision = read()["revision"]
    header.click()
    expect(header).to_have_attribute("aria-expanded", "true")
    expect(cards.first.locator(".timer-controls")).to_be_hidden()
    header.click()
    expect(dock.locator(".timer-controls:visible")).to_have_count(0)
    assert read()["revision"] == revision
    cards.first.get_by_label("Старт").click()
    expect(cards.first).to_have_attribute("data-status", "running")
    expect(cards.first.locator(".timer-controls")).to_be_hidden()
    cards.first.locator(".timer-disclosure").click()
    cards.first.get_by_role("button", name="Сцена", exact=True).click()
    expect(cards.first.locator(".timer-routes")).to_contain_text("Подготовлен")
    running = read()
    assert running["timers"][0]["ends_at_ms"]
    dock.screenshot(path=shots / "timers.png")
    view("classic")
    expect(dock.locator(".timer-controls:visible")).to_have_count(3)
    expect(tab("Сцена")).to_be_visible()
    dock.screenshot(path=shots / "classic.png")
    view("side")
    expect(dock.locator(".timer-controls:visible")).to_have_count(1)
    cards.last.locator(".timer-edit").click()
    dock.get_by_label("Название таймера").fill("Проба")
    dock.get_by_text("Отмена", exact=True).click()
    expect(cards.last).to_contain_text("Фойе")
    assert read() == running
    assert audio.evaluate("(e, previous) => e === previous && !e.paused", original)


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
        page.set_default_timeout(5000)
        errors = []
        page.on("pageerror", lambda error: errors.append(str(error)) or print(error))
        check(page, args.shots, source)
        assert not errors, errors
        browser.close()
    print("Два вида панели, папки, таймеры и сохранность воспроизведения проверены.")
