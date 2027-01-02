"""Проверка переноса строк на временной базе с текстами из комплекта."""

import argparse
import json
import lzma
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

from browser_helpers import close_feeds
from run_editor_browser import preview, send


def examples():
    folder = Path(__file__).resolve().parents[1] / "translations"
    for entry in json.loads((folder / "catalog.json").read_text(encoding="utf-8")):
        with lzma.open(folder / entry["file"], "rt", encoding="utf-8") as source:
            edition = json.load(source)
        verses = {v["reference"]: v["text"] for v in edition["verses"]}
        longest = max(verses, key=lambda ref: len(verses[ref]))
        romans, cor, john = (("Римлянам", "1 Коринфянам", "Иоанна") if entry["file"] == "synodal.json.xz"
                             else ("Romans", "1 Corinthians", "John"))
        for ref in (longest, romans + " 12:2", cor + " 13:1-8", john + " 1:1-14"):
            if "-" in ref:
                chapter, last = ref.split(":1-")
                text = "\n".join(verses[f"{chapter}:{n}"] for n in range(1, int(last) + 1))
            else:
                text = verses[ref]
            yield dict(kind="scripture", title=ref, reference=ref, text=text, translation=edition["translation"])


# Измеряем сами строки, поскольку overflow:hidden может скрыть их за границей блока.
MEASURE = """async root => {
    await document.fonts.ready
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
    const frame = root.getBoundingClientRect()
    if (root.matches('.monitor-audience') && Math.abs(frame.height - frame.width * 9 / 16) > 1)
        throw Error('Unexpected monitor shape ' + JSON.stringify(frame))
    const layer = root.querySelector('.slide-layer:last-child')
    const region = layer.querySelector('.verse-region').getBoundingClientRect()
    const bar = layer.querySelector('.stage-next')
    const bottom = bar ? bar.getBoundingClientRect().top : frame.bottom
    const range = new Range()
    const lines = []
    for (const tag of ['p','span']) {
        const el = layer.querySelector('.verse-copy ' + tag)
        const starts = []
        let top
        for (let i = 0; i < el.textContent.length; i++) {
            if (!el.textContent[i].trim()) continue
            range.setStart(el.firstChild,i)
            range.setEnd(el.firstChild,i+1)
            const r = range.getBoundingClientRect()
            if (!r.height || r.left < Math.max(0,frame.left,region.left) - .5 ||
                r.right > Math.min(innerWidth,frame.right,region.right) + .5 ||
                r.top < Math.max(0,frame.top,region.top) - .5 ||
                r.bottom > Math.min(innerHeight,frame.bottom,region.bottom) + .5 ||
                (bar && r.bottom >= bottom)) {
                throw Error(tag + ' outside frame ' + JSON.stringify({i,frame,region,bottom,r}))
            }
            if (top === undefined || Math.abs(r.top-top) > .5) starts.push(i)
            top = r.top
        }
        if (!starts.length) throw Error('Missing ' + tag)
        lines.push(starts)
    }
    return lines
}"""


def measure(root, material):
    copy = root.locator(".slide-layer:last-child .verse-copy")
    text = material["text"]
    if material["translation"] == "American Standard Version 1901 (ASV)":
        text = text.replace("[", "").replace("]", "")
    expect(copy.locator("p")).to_have_text(text)
    expect(copy.locator("span")).to_have_text(material["reference"])
    return root.evaluate(MEASURE)


def check(ctx):
    api = ctx.request
    send(api, "arm", value=True)
    for surface in ("audience", "stage"):
        send(api, "screen", surface=surface, value=True)
    send(api, "publish", targets="program", slide_id="welcome")
    ctx.add_init_script("""{
        window.feeds = new Set()
        window.WebSocket = class extends WebSocket {
            constructor(...args) {
                super(...args)
                window.feeds.add(this)
                this.addEventListener('close', () => window.feeds.delete(this))
            }
        }
    }""")
    desk = ctx.new_page()
    desk.goto("/")
    monitor = desk.locator(".monitor-audience")
    expect(monitor).to_be_visible()
    audience, stage = ctx.new_page(), ctx.new_page()
    audience.goto("/display/audience")
    stage.goto("/display/stage")
    for material in examples():
        print(material["translation"], material["reference"])
        send(api, "overlay", targets="program", material=material)
        for width, height in ((1920, 1080), (1280, 720), (1024, 768)):
            for page in (audience, stage):
                page.set_viewport_size({"width": width, "height": height})
            bar = stage.locator(".stage-next")
            expect(bar).to_be_visible()
            size = bar.evaluate("el => parseFloat(getComputedStyle(el).fontSize)")
            assert abs(size - min(width * .0235, height * .042)) < 1, size
            measure(stage.locator(".viewer-stage"), material)
            lines = measure(audience.locator(".viewer-audience"), material)
            if width == 1920:
                preview_lines = measure(monitor, material)
                assert lines == preview_lines, (material["reference"], lines, preview_lines)
    for page in (desk, audience, stage):
        close_feeds(page)
        page.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--dist", type=Path, required=True)
    args = parser.parse_args()
    with preview(args.dist.resolve()) as url, sync_playwright() as pw:
        browser = pw.chromium.launch(channel="chrome")
        ctx = browser.new_context(base_url=url, viewport={"width": 1440, "height": 900})
        ctx.set_default_timeout(10000)
        errors = []
        ctx.on("weberror", lambda event: errors.append(str(event.error)))
        try:
            check(ctx)
            assert not errors, errors
            print("OK: audience, stage, desk")
        finally:
            ctx.close()
            browser.close()
