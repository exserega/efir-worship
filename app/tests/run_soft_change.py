"""Мягкая смена слайдов, стихов, фото и роликов. Кадры перехода останавливаются и сверяются попиксельно."""
import argparse
from io import BytesIO
from pathlib import Path
from subprocess import run

from PIL import Image, ImageChops
from playwright.sync_api import expect, sync_playwright

from run_audio_settings import upload
from run_editor_browser import preview, send

# Уборка старого слоя ждёт, пока снимаем остановленные кадры.
HOLD = """() => {
    const later = window.setTimeout.bind(window)
    window.held = []
    window.setTimeout = (run, delay, ...args) => window.holding && delay >= 300 && delay < 1000
        ? (window.held.push(run), 0) : later(run, delay, ...args)
}"""
A, B = (120, 120, 700, 200), (1100, 700, 700, 200)


def box(place, **extra):
    x, y, width, height = place
    return dict(x=x, y=y, width=width, height=height, sizing="wrap", line_height=1.1, font="Arial",
                size=110, color="#ffffff", bold=True, **extra)


def slide(text, place, color):
    scene = dict(objects=[{**box((0, 0, 1920, 1080)), "kind": "rect", "color": color}])
    caption = {**box((120, 930, 500, 80)), "size": 40, "text": "ПОДПИСЬ"}
    return dict(title="Проба", kind="song", text=text, style=dict(theme="original", scene=scene, composition=dict(
        width=1920, height=1080, primary=box(place), additional=[caption])))


def shot(page):
    return Image.open(BytesIO(page.screenshot(animations="allow"))).convert("RGB")


def ink(picture, place):
    """Доля самого яркого пикселя надписи над фоном."""
    x, y, width, height = [round(v * picture.width / 1920) for v in place]
    red = picture.crop((x, y, x + width, y + height)).getchannel("R").getextrema()
    return (red[1] - red[0]) / 255


def frames(page, change, times):
    page.evaluate("window.held = []; window.holding = true")
    change()
    page.wait_for_function("document.getAnimations().length > 1 && held.length > 0")
    page.evaluate("document.getAnimations().forEach(a => a.pause())")
    result = []
    for moment in times:
        page.evaluate("t => document.getAnimations().forEach(a => { a.currentTime = t })", moment)
        result.append(shot(page))
    page.evaluate("window.holding = false; document.getAnimations().forEach(a => a.finish()); held.splice(0).forEach(f => f())")
    return result


def spread(first, second, place):
    """Наибольшее расхождение двух кадров в области."""
    x, y, width, height = [round(v * first.width / 1920) for v in place]
    area = (x, y, x + width, y + height)
    return max(high for _, high in ImageChops.difference(first.crop(area), second.crop(area)).getextrema())


def check_text(page, api, shots):
    empty, caption = (800, 380, 280, 280), (100, 920, 400, 100)
    send(api, "edit", slide_id="welcome", section="1", material=slide("ПЕРВЫЙ", A, "#3a5a8a"))
    send(api, "edit", slide_id="prayer", section="2", material=slide("ВТОРОЙ", B, "#3a5a8a"))
    send(api, "publish", targets="program", slide_id="welcome")
    expect(page.locator(".slide-layer")).to_have_count(1)
    page.wait_for_timeout(500)
    before = shot(page)
    times = [0, 40, 80, 120, 160, 200, 260, 310]
    pictures = frames(page, lambda: send(api, "publish", targets="program", slide_id="prayer"), times)
    values = [(round(ink(p, A), 2), round(ink(p, B), 2)) for p in pictures]
    print("Старый и новый текст по кадрам:", values)
    for moment, picture, (old, new) in zip(times, pictures, values):
        if shots:
            picture.save(shots / f"text-{moment:03}.png")
        assert spread(before, picture, empty) <= 2, ("Фон мигнул", moment)
        assert spread(before, picture, caption) <= 6, ("Общая подпись мигнула", moment)
        assert min(old, new) < .2, ("Видно два текста", moment, old, new)
    assert values[0][0] > .6 and values[-1][1] > .6 and values[-1][0] < .05
    assert [v[0] for v in values] == sorted([v[0] for v in values], reverse=True)
    expect(page.locator(".slide-layer")).to_have_count(1)

    # Быстрое листание не возвращает уже снятый текст.
    for name in ("welcome", "prayer", "welcome"):
        send(api, "publish", targets="program", slide_id=name)
    expect(page.locator(".slide-layer")).to_have_count(1)
    page.wait_for_timeout(120)
    assert ink(shot(page), A) > .6 and ink(shot(page), B) < .05

    send(api, "edit", slide_id="prayer", section="2", material={
        **slide("ВТОРОЙ", B, "#3a5a8a"), "view": dict(transition="instant")})
    page.evaluate("window.seen = 0; new MutationObserver(() => { seen = Math.max(seen, document.querySelectorAll('.slide-layer').length) })"
                  ".observe(document.body, {childList:true, subtree:true})")
    send(api, "publish", targets="program", slide_id="prayer")
    expect(page.locator(".slide-layer")).to_have_count(1)
    expect(page.locator(".slide-layer")).to_contain_text("ВТОРОЙ")
    assert page.evaluate("document.getAnimations().length") == 0


def check_verse(page, api, shots):
    def verse(number, text):
        return dict(title="Иоанна", kind="scripture", text=text, reference=f"Иоанна 3:{number} · НРП")
    send(api, "overlay", targets="program", material=verse(16, "Первый стих о любви"))
    page.wait_for_timeout(700)
    corner = (10, 10, 60, 60)
    before = shot(page)
    for i, picture in enumerate(frames(page, lambda: send(api, "overlay", targets="program",
                                                          material=verse(17, "Другой стих о спасении")), [60, 150, 250])):
        assert spread(before, picture, corner) <= 2, "Фон стиха мигнул"
        if shots:
            picture.save(shots / f"verse-{i}.png")
    expect(page.locator(".slide-layer")).to_have_count(1)
    send(api, "dismiss", targets="program")


def check_message(page, api):
    banner = page.locator(".show-banner:not([data-leaving])")
    leaving = page.locator(".show-banner[data-leaving]")
    send(api, "show_note", layer="message", text="Машина мешает выезду")
    expect(banner).to_have_text("Машина мешает выезду")
    page.wait_for_timeout(400)
    page.evaluate("""() => { window.softened = []; new MutationObserver(list => list.forEach(change => {
        for (const node of change.addedNodes) if (node.matches?.('.show-banner'))
          softened.push([node.textContent, node.dataset.leaving === 'true', node.getAnimations().length > 0])
    })).observe(document.querySelector('.show-graphics'), {childList:true}) }""")
    send(api, "show_note", layer="message", text="Детям пора на занятия")
    expect(banner).to_have_text("Детям пора на занятия")
    expect(leaving).to_have_count(0)
    send(api, "show_note", layer="message", text="")
    expect(page.locator(".show-banner")).to_have_count(0)
    seen = page.evaluate("softened")
    assert ["Машина мешает выезду", True, True] in seen and ["Детям пора на занятия", False, True] in seen, seen
    assert ["Детям пора на занятия", True, True] in seen, seen


def check_media(page, api, shots, folder):
    send(api, "clear_slide", targets="program")
    ids = []
    for name, color, kind in [("red", "0xb04040", "png"), ("blue", "0x4040b0", "png"), ("green", "0x40b040", "mp4"), ("grey", "0xa0a0a0", "mp4")]:
        path = folder / f"{name}.{kind}"
        source = ["-f", "lavfi", "-i", f"color={color}:s=1920x1080:r=30:d=4"]
        run(["ffmpeg", "-loglevel", "error", "-y", *source, *(["-frames:v", "1"] if kind == "png" else ["-pix_fmt", "yuv420p"]), str(path)], check=True)
        ids.append(upload(api, path.name, path.read_bytes(), "visual"))
    send(api, "background", targets="program", asset_id=ids[0], clip=False, fit="cover")
    page.wait_for_timeout(900)
    for index in (1, 2, 3, 0):
        level = lambda p: sum(p.resize((1, 1)).getpixel((0, 0)))
        before = level(shot(page))
        pictures = frames(page, lambda: send(api, "background", targets="program", asset_id=ids[index], clip=False, fit="cover"),
                          [0, 100, 200, 300, 395])
        page.wait_for_timeout(150)
        after = level(shot(page))
        levels = [level(p) for p in pictures]
        print("Яркость при смене медиа:", before, levels, after)
        assert min(levels) >= min(before, after) - 12, "Между материалами виден чёрный кадр"
        assert abs(levels[0] - before) <= 12 and abs(levels[-1] - after) <= 24
        expect(page.locator(".cue-in")).to_have_count(1)
        if shots:
            pictures[2].save(shots / f"media-{index}.png")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--dist", type=Path, required=True)
    parser.add_argument("--shots", type=Path, required=True)
    args = parser.parse_args()
    args.shots.mkdir(parents=True, exist_ok=True)
    with preview(args.dist.resolve()) as url, sync_playwright() as pw:
        browser = pw.chromium.launch(channel="chrome", args=["--mute-audio"])
        # При отключённой анимации Windows зал всё равно получает мягкую смену.
        context = browser.new_context(base_url=url, viewport=dict(width=960, height=540), reduced_motion="reduce")
        context.set_default_timeout(6000)
        context.add_init_script("(" + HOLD + ")()")
        errors = []
        context.on("weberror", lambda error: errors.append(str(error.error)))
        api = context.request
        send(api, "arm", value=True)
        send(api, "screen", surface="audience", value=True)
        page = context.new_page()
        page.goto("/display/audience")
        check_text(page, api, args.shots)
        check_verse(page, api, args.shots)
        check_message(page, api)
        check_media(page, api, args.shots, args.shots)
        assert not errors, errors
        context.close()
        browser.close()
    print("Мягкая смена проверена.")
