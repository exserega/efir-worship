"""Плавное снятие на временном сервере, без окон на физических выходах."""
import argparse
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

from run_editor_browser import preview, send
from run_player import fixture


def observe(page, selector):
    page.bring_to_front()
    page.evaluate("() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())))")
    page.evaluate("""selector => {
        const node = document.querySelector(selector)
        if (!node) throw Error(selector)
        window.samples = []
        clearInterval(window.sampling)
        function read() {
            if (!node.isConnected || window.samples.length > 160) {
                clearInterval(window.sampling)
                return
            }
            window.samples.push([performance.now(), Number(getComputedStyle(node).opacity)])
        }
        read()
        window.sampling = setInterval(read, 12)
    }""", selector)


def verify(page, selector):
    expect(page.locator(selector)).to_have_count(0, timeout=2200)
    samples = page.evaluate("window.samples")
    values = [opacity for _, opacity in samples]
    assert values[0] == 1 and any(0.05 < value < .95 for value in values), (selector, samples)
    assert all(a >= b for a, b in zip(values, values[1:])), (selector, samples)
    print(selector, "intermediate frames", sum(0 < a < 1 for a in values))


def check(context, shots):
    api = context.request
    clip = fixture(api)
    send(api, "screen", surface="obs", value=True)
    send(api, "publish", targets="program", slide_id="welcome")
    send(api, "background", targets="program", asset_id=clip, clip=False)
    hall, obs, dock = [context.new_page() for _ in range(3)]
    hall.set_viewport_size({"width": 720, "height": 405})
    hall.goto("/display/audience")
    obs.goto("/display/obs")
    dock.goto("/")
    slide = ".viewer .surface-content"
    media = ".viewer .cue-stage"
    monitor = ".live-screen .surface-content"
    title = ".viewer .lower-third"
    hall.wait_for_function("document.querySelector('video')?.currentTime > 0")
    for page, selector in [(hall, slide), (obs, title), (dock, monitor)]:
        expect(page.locator(selector)).to_be_visible()
    hall.evaluate("window.original = document.querySelector('video')")
    if shots:
        hall.screenshot(path=shots / "visible.png")
    # Sample in the foreground. Chromium can suspend animation frames in a background tab.
    for page, selector in [(obs, title), (dock, monitor), (hall, slide)]:
        send(api, "publish", targets="program", slide_id="welcome")
        expect(page.locator(selector)).to_have_css("opacity", "1")
        observe(page, selector)
        send(api, "clear_slide", targets="program")
        if shots and page == hall:
            hall.wait_for_timeout(135)
            hall.screenshot(path=shots / "fading.png")
        verify(page, selector)
    assert hall.evaluate("original === document.querySelector('video') && !original.paused")
    expect(obs.locator(".viewer")).to_have_css("background-color", "rgba(0, 0, 0, 0)")
    if shots:
        hall.screenshot(path=shots / "background.png")
    hall.bring_to_front()
    send(api, "publish", targets="program", slide_id="prayer")
    expect(hall.locator(slide)).to_be_visible()
    observe(hall, media)
    send(api, "media_transport", targets="program", asset_id=clip, operation="stop")
    verify(hall, media)
    expect(hall.locator(slide)).to_contain_text("Не заменять")

    send(api, "clear_slide", targets="program")
    expect(hall.locator(".leaving-slide")).to_have_count(1)
    send(api, "publish", targets="program", slide_id="welcome")
    hall.wait_for_timeout(550)
    expect(hall.locator(slide)).to_contain_text("Первая строка")
    expect(hall.locator(slide)).to_have_css("opacity", "1")
    send(api, "background", targets="program", asset_id=clip, clip=True)
    hall.wait_for_function("document.querySelector('video')?.currentTime > 0")
    observe(hall, media)
    send(api, "clear", targets="program")
    expect(hall.locator(".leaving-media video")).to_have_js_property("muted", True)
    verify(hall, media)
    expect(hall.locator(slide)).to_have_count(0)
    send(api, "publish", targets="program", slide_id="welcome")
    expect(hall.locator(slide)).to_be_visible()
    observe(hall, slide)
    send(api, "screen", surface="audience", value=False)
    expect(hall.locator(".leaving-slide")).to_have_count(1)
    verify(hall, slide)
    send(api, "screen", surface="audience", value=True)
    send(api, "publish", targets="program", slide_id="welcome")
    expect(hall.locator(slide)).to_be_visible()
    send(api, "clear_slide", targets="program")
    expect(hall.locator(".leaving-slide")).to_have_count(1)
    send(api, "black", targets=["audience"], value=True)
    expect(hall.locator(slide)).to_have_count(0, timeout=300)
    hall.emulate_media(reduced_motion="no-preference")
    send(api, "black", targets=["audience"], value=False)
    send(api, "edit", slide_id="welcome", section="Куплет",
         material=dict(title="Текст", text="Свет", kind="text", view=dict(transition="blur", duration=150)))
    send(api, "publish", targets="program", slide_id="welcome")
    expect(hall.locator(".slide-entrance .surface-content")).to_be_visible()
    hall.wait_for_timeout(250)
    observe(hall, slide)
    send(api, "clear_slide", targets="program")
    verify(hall, slide)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--dist", type=Path, required=True)
    parser.add_argument("--shots", type=Path)
    args = parser.parse_args()
    if args.shots:
        args.shots.mkdir(parents=True, exist_ok=True)
    with preview(args.dist.resolve()) as url, sync_playwright() as pw:
        browser = pw.chromium.launch(channel="chrome", args=["--mute-audio"])
        context = browser.new_context(base_url=url, viewport=dict(width=1366, height=768), reduced_motion="reduce")
        context.set_default_timeout(6000)
        errors = []
        context.on("weberror", lambda error: errors.append(str(error.error)))
        try:
            check(context, args.shots)
            assert not errors, errors
        finally:
            context.close()
            browser.close()
