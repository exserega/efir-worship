import argparse
from pathlib import Path
from subprocess import run
from tempfile import TemporaryDirectory

from playwright.sync_api import expect, sync_playwright

from run_audio_settings import upload
from run_catalog_browser import capture, state
from run_editor_browser import prepare, preview, send
from run_media_menu import track_feeds
from browser_helpers import close_feeds


def fixture(api):
    prepare(api)
    with TemporaryDirectory() as folder:
        directory = Path(folder)
        song, video = directory / "song.mp3", directory / "clip.mp4"
        run(["ffmpeg", "-loglevel", "error", "-f", "lavfi", "-i", "sine=frequency=440",
             "-t", "65", str(song)], check=True)
        run(["ffmpeg", "-loglevel", "error", "-f", "lavfi", "-i",
             "gradients=s=320x180:r=10:c0=0x183a76:c1=0xec8a44:speed=0.01",
             "-f", "lavfi", "-i", "sine=frequency=500", "-t", "75", "-c:v", "libx264",
             "-pix_fmt", "yuv420p", "-preset", "ultrafast", str(video)], check=True)
        upload(api, "Вечер хвалы · инструментальная версия.mp3", song.read_bytes(), "audio")
        return upload(api, "Воскресное собрание · Добро пожаловать.mp4", video.read_bytes(), "visual")


def check(page, shots):
    api = page.request
    clip = fixture(api)
    page.goto("/")
    strip = page.locator(".transport-strip")
    music = strip.locator("audio")
    row = page.locator("#output-audio .audio-tracks button.catalog-row").first
    choice = page.locator(".transport-choice")

    def show(foreground=True):
        send(api, "background", targets="program", asset_id=clip, clip=foreground, fit="contain")
        expect(strip.get_by_label("Позиция в ролике")).to_be_enabled()

    def shot(name):
        capture(page, shots, name)
        if shots:
            strip.screenshot(path=shots / (name + "-panel.png"), animations="disabled")

    show()
    shot("video")
    send(api, "background", targets="program", asset_id=None)
    row.click()
    expect(music).to_have_js_property("paused", False)
    shot("music")
    send(api, "background", targets="program", asset_id=clip, clip=True, fit="contain")
    expect(choice).to_be_visible()
    shot("both")
    choice.get_by_label("Управление видео").click()
    expect(strip.get_by_label("Позиция в ролике")).to_be_enabled()
    shot("selected")

    video = strip.locator(".media-transport")
    audio = strip.locator(".audio-player")
    monitor = page.locator(".monitor-sources")
    timeline = video.get_by_label("Позиция в ролике")
    audience = page.context.new_page()
    track_feeds(audience)
    audience.goto("/display/audience")
    page.bring_to_front()
    picture = audience.locator("video").first
    expect(picture).to_have_js_property("muted", False)
    expect(page.locator(".monitor-well video").first).to_have_js_property("muted", True)

    def button(name):
        return strip.get_by_role("button", name=name, exact=True)

    def dimensions(panel):
        return panel.evaluate("""e => ['.music-toggle', '.player-stop', '.audio-volume', '.audio-scrub input']
            .map(selector => {
                const r = e.querySelector(selector).getBoundingClientRect(), p = e.getBoundingClientRect()
                return [r.left - p.left, r.top - p.top, r.width, r.height]
            })""")

    button("Приостановить ролик").click()
    expect(video).to_contain_text("Пауза")
    expect(picture).to_have_js_property("paused", True)
    expect(music).to_have_js_property("paused", False)
    button("Начать ролик сначала").click()
    expect(timeline).to_have_value("0")
    button("Вперёд на 15 секунд").click()
    expect(timeline).to_have_value("15")
    button("Назад на 15 секунд").click()
    expect(timeline).to_have_value("0")
    button("Последние 10 секунд").click()
    expect(video).to_contain_text("−0:10")
    timeline.press("Home")
    expect(timeline).to_have_value("0")
    rect = timeline.bounding_box()
    page.mouse.click(rect["x"] + rect["width"] * .5, rect["y"] + rect["height"] / 2)
    expect(video).to_contain_text("0:37")
    video.get_by_label("Громкость роликов").fill("40")
    expect(picture).to_have_js_property("volume", 0.4)
    button("Выключить звук роликов").click()
    expect(picture).to_have_js_property("muted", True)
    expect(music).to_have_js_property("muted", False)
    button("Включить звук роликов").click()
    expect(picture).to_have_js_property("muted", False)
    snapshot = state(api)["program"]
    for width, height in [(3440,1440), (2560,1440), (1366,768), (390,844), (1920,1080)]:
        page.set_viewport_size(dict(width=width, height=height))
        assert strip.evaluate("e => e.scrollWidth <= e.clientWidth + 1")
        shot(f"paused-{width}")
        controls = dimensions(video)
        choice.get_by_label("Управление музыкой").click()
        assert controls == dimensions(audio)
        choice.get_by_label("Управление видео").click()
    choice.get_by_label("Управление музыкой").click()
    expect(audio.get_by_label("Громкость аудио")).to_have_value("60")
    button("Пауза").click()
    audio.get_by_label("Позиция дорожки").press("Home")
    button("Вперёд на 15 секунд").click()
    expect(audio.get_by_label("Позиция дорожки")).to_have_value("15")
    audio.get_by_label("Громкость аудио").fill("23")
    expect(music).to_have_js_property("volume", .23)
    expect(picture).to_have_js_property("volume", .4)
    button("Играть").click()
    assert state(api)["program"] == snapshot
    choice.get_by_label("Управление видео").click()
    button("Продолжить ролик").click()
    expect(picture).to_have_js_property("paused", False)
    button("Остановить ролик").click()
    expect(video).to_have_count(0)
    expect(music).to_have_js_property("paused", False)
    assert state(api)["program"]["media"] is None
    send(api, "publish", targets="program", slide_id="welcome")
    text = state(api)["program"]["base"]
    send(api, "background", targets="program", asset_id=clip, clip=False)
    choice.get_by_label("Управление видео").click()
    expect(video.get_by_label("Громкость роликов")).to_be_enabled()
    expect(picture).to_have_js_property("muted", False)
    shot("background")
    page.context.set_offline(True)
    page.evaluate("window.feed.close()")
    expect(video).to_contain_text("Нет связи")
    expect(button("Остановить ролик")).to_be_disabled()
    page.context.set_offline(False)
    expect(button("Остановить ролик")).to_be_enabled(timeout=12000)
    page.get_by_role("button", name="Режим и команды показа").click()
    monitor.get_by_text("На выходе").click()
    send(api, "freeze", targets=["audience"], value=True)
    expect(button("Остановить ролик")).to_be_disabled()
    expect(video).to_contain_text("Удержание")
    send(api, "freeze", targets=["audience"], value=False)
    button("Остановить ролик").click()
    expect(video).to_have_count(0)
    after = state(api)
    assert after["program"]["media"] and after["outputs"]["audience"]["media"] is None
    assert after["program"]["base"] == text and after["outputs"]["audience"]["base"] == text
    page.get_by_role("button", name="Режим и команды показа").click()
    monitor.get_by_text("Программа", exact=True).click()
    choice.get_by_label("Управление видео").click()
    button("Остановить ролик").click()
    expect(choice).to_have_count(0)
    button("Остановить аудио").click()
    expect(music).to_have_js_property("paused", True)
    assert state(api)["program"]["base"] == text
    send(api, "background", targets="program", asset_id=clip, clip=True)
    choice.get_by_label("Управление видео").click()
    timeline.press("End")
    expect(video).to_contain_text("Завершено")
    button("Повторить ролик").click()
    expect(video).to_contain_text("Идёт")
    expect(music).to_have_js_property("paused", True)
    close_feeds(audience)
    audience.close()

    close_feeds(page)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--dist", type=Path, required=True)
    parser.add_argument("--shots", type=Path)
    args = parser.parse_args()
    if args.shots:
        args.shots.mkdir(exist_ok=True, parents=True)
    with preview(args.dist.resolve()) as url, sync_playwright() as pw:
        browser = pw.chromium.launch(channel="chrome", args=["--mute-audio", "--autoplay-policy=no-user-gesture-required"])
        context = browser.new_context(base_url=url, viewport=dict(width=1920, height=1080), reduced_motion="reduce")
        page = context.new_page()
        page.set_default_timeout(5000)
        track_feeds(page)
        errors = []
        page.on("pageerror", lambda error: errors.append(str(error)))
        try:
            check(page, args.shots)
            assert not errors, errors
        except Exception:
            capture(page, args.shots, "failure")
            raise
        finally:
            page.context.close()
            browser.close()
    print("Проверка плеера завершена.")
