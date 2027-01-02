"""Подложка, команды и плотность сетки при открытой медиатеке на Full HD."""

import argparse
from base64 import b64decode
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

from run_editor_browser import prepare, preview, send


def fill(api):
    prepare(api)
    image = b64decode("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=")
    response = api.post("/api/media?filename=sunday.png", data=image)
    assert response.ok
    asset = response.json()["id"]
    plan = api.get("/api/state").json()["plan"]
    style = plan[0]["style"]
    style["theme"] = "black"
    box = style["composition"]["primary"]
    box.update(size=62, line_height=1.15, height=200)
    style["composition"]["additional"] = []
    for i in range(24):
        section = ("Куплет 1", "Припев", "Куплет 2", "Бридж")[i // 6]
        material = dict(kind="song", title=f"Часть {i+1}", style=style,
                        text="Две строки на большом экране\nСвет над землёй")
        if i < len(plan):
            send(api, "edit", slide_id=plan[i]["id"], section=section, material=material)
        else:
            send(api, "add", section=section, material=material)
    state = api.get("/api/state").json()
    slides = [dict(s) for s in state["plan"]]
    slides[1]["actions"] = dict(media=asset)
    send(api, "save_deck", presentation_id=state["library"]["presentation_id"], before=state["plan"], slides=slides)
    send(api, "publish", targets="program", slide_id="welcome")


def check(page, shots):
    page.goto("/")
    expect(page.locator(".media-tile").first).to_be_visible()
    tiles = page.locator(".deck-grid .slide-tile")
    expect(tiles).to_have_count(24)
    state = page.request.get("/api/state").json()
    for width in (1920, 1980):
        page.set_viewport_size(dict(width=width, height=1080))
        page.evaluate("document.fonts.ready")
        if shots:
            page.screenshot(path=shots / f"workspace-{width}.png")
        geometry = tiles.evaluate_all("""els => {
          const box = selector => document.querySelector(selector).getBoundingClientRect()
          const viewport = box('.deck-scroll')
          const rects = els.map(e => e.getBoundingClientRect())
          const languages = document.querySelectorAll('.language-bar').length
          return [viewport.top - box('.deck-panel').top, languages, rects.filter(r=>r.top === rects[0].top).length,
                  rects.filter(r=>r.bottom <= viewport.bottom).length,
                  box('.media-files-heading').top - box('.deck-footer').bottom]
        }""")
        print(width, geometry)
        header, languages, columns, visible, gap = geometry
        assert header <= 32 and languages == 0 and columns >= 4 and visible >= 16 and gap <= 2, geometry
    picker = page.get_by_label("Подложка миниатюр")
    picker.select_option("grid")
    frame = tiles.first.locator(".tile-visual")
    expect(frame).to_have_attribute("data-transparent", "true")
    assert "conic-gradient" in frame.evaluate("el => getComputedStyle(el).backgroundImage")
    picker.select_option("black")
    expect(frame).to_have_css("background-image", "none")
    picker.select_option("media")
    expect(tiles.nth(1).locator(".tile-poster .media-backdrop > img")).to_be_visible()
    page.reload()
    expect(picker).to_have_value("media")
    picker.select_option("grid")
    page.locator("#find-slide").click()
    page.keyboard.type("9999")
    expect(tiles).to_have_count(0)
    page.keyboard.press("Escape")
    expect(tiles).to_have_count(24)
    scale = page.get_by_label("Размер миниатюр", exact=True)
    scale.fill("415")
    page.reload()
    expect(scale).to_have_value("415")
    scale.dblclick()
    expect(scale).not_to_have_value("415")
    after = page.request.get("/api/state").json()
    assert after["revision"] == state["revision"] and after["outputs"] == state["outputs"]


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--dist", type=Path, required=True)
    parser.add_argument("--shots", type=Path)
    args = parser.parse_args()
    with preview(args.dist.resolve()) as address, sync_playwright() as pw:
        browser = pw.chromium.launch(channel="chrome")
        page = browser.new_page(base_url=address, viewport=dict(width=1920, height=1080), reduced_motion="reduce")
        fill(page.request)
        check(page, args.shots)
        browser.close()
