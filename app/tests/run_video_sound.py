"""Звук ролика: фон и передний план, зал включён и выключен, без задвоения."""
import argparse
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

from run_editor_browser import preview, send
from run_player import fixture

HEARD = """async e => {
    const before = [e.webkitAudioDecodedByteCount, e.currentTime]
    await new Promise(done => setTimeout(done, 1200))
    return {muted:e.muted, paused:e.paused, volume:e.volume, ready:e.readyState, seconds:e.currentTime - before[1],
        bytes:e.webkitAudioDecodedByteCount - before[0], total:e.webkitAudioDecodedByteCount}
}"""


def heard(player):
    """Запись не просто идёт: декодер действительно отдаёт звук."""
    value = player.evaluate(HEARD)
    assert not value["muted"] and not value["paused"] and value["seconds"] > .5 and value["total"] > 0, value


def check(context, shots):
    api = context.request
    clip = fixture(api)
    send(api, "screen", surface="audience", value=False)
    desk, hall = context.new_page(), context.new_page()
    hall.goto("/display/audience")
    desk.goto("/")
    desk.bring_to_front()
    sound = desk.locator("audio.program-sound")
    picture = hall.locator("video").first
    volume = desk.get_by_label("Громкость роликов")

    def seconds(player):
        return player.evaluate("e => [e.currentTime, performance.timeOrigin + performance.now()]")

    for foreground in (False, True):
        # Зал выключен: звук слышно с пульта, монитор молчит.
        send(api, "background", targets="program", asset_id=clip, clip=foreground, fit="contain")
        expect(sound).to_have_js_property("muted", False)
        heard(sound)
        expect(desk.locator(".monitor-well video").first).to_have_js_property("muted", True)
        expect(volume).to_be_enabled()
        if shots:
            desk.locator(".transport-strip").screenshot(path=shots / f"desk-{'clip' if foreground else 'background'}.png")
        place, stamp = seconds(sound)
        shown, other = seconds(desk.locator(".monitor-well video").first)
        drift = (shown - place) - (other - stamp) / 1000
        print("Картинка и звук пульта расходятся на", round(drift * 1000), "мс")
        assert abs(drift) < .15

        # Только что запущенный ролик новое окно показывает с начала, поэтому ждём середины.
        desk.wait_for_function("document.querySelector('.program-sound').currentTime > 2.5")
        place = seconds(sound)[0]

        # Зал включён: ролик продолжается в его окне, пульт замолкает.
        send(api, "screen", surface="audience", value=True)
        expect(sound).to_have_count(0)
        expect(picture).to_have_js_property("muted", False)
        heard(picture)
        assert seconds(picture)[0] > place, "Ролик начался заново"
        expect(volume).to_be_enabled()
        volume.fill("35")
        expect(picture).to_have_js_property("volume", .35)

        send(api, "black", targets=["audience"], value=True)
        expect(picture).to_have_count(0)
        expect(sound).to_have_count(0)
        expect(volume).to_be_disabled()
        expect(desk.locator(".music-state")).to_contain_text("Зал затемнён")
        send(api, "black", targets=["audience"], value=False)
        expect(picture).to_have_js_property("muted", False)

        # Удержание: зал играет прежний ролик, громкость остаётся в руках оператора.
        send(api, "freeze", targets=["audience"], value=True)
        expect(volume).to_be_enabled()
        send(api, "freeze", targets=["audience"], value=False)

        send(api, "screen", surface="audience", value=False)
        expect(sound).to_have_js_property("volume", .35)
        heard(sound)
        volume.fill("100")

    send(api, "media_transport", targets="program", asset_id=clip, operation="pause")
    expect(sound).to_have_js_property("paused", True)
    send(api, "media_transport", targets="program", asset_id=clip, operation="resume")
    expect(sound).to_have_js_property("paused", False)
    desk.get_by_role("button", name="Выключить звук роликов").click()
    expect(sound).to_have_js_property("muted", True)
    send(api, "background", targets="program", asset_id=None)
    expect(sound).to_have_count(0)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--dist", type=Path, required=True)
    parser.add_argument("--shots", type=Path)
    args = parser.parse_args()
    if args.shots:
        args.shots.mkdir(exist_ok=True, parents=True)
    with preview(args.dist.resolve()) as url, sync_playwright() as pw:
        browser = pw.chromium.launch(channel="chrome", args=["--mute-audio", "--autoplay-policy=no-user-gesture-required",
            "--disable-renderer-backgrounding", "--disable-backgrounding-occluded-windows"])
        context = browser.new_context(base_url=url, viewport=dict(width=1920, height=1080), reduced_motion="reduce")
        context.set_default_timeout(6000)
        try:
            check(context, args.shots)
        finally:
            context.close()
            browser.close()
    print("Проверка звука роликов завершена.")
