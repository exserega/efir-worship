"""Браузер и адаптер Agape на вымышленном документе, без рабочего профиля."""
import argparse
import json
import os
from pathlib import Path
import sys
from tempfile import TemporaryDirectory

from playwright.sync_api import expect, sync_playwright
from run_catalog_browser import state
from run_editor_browser import preview, send

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from backend.catalog.agape import parse_song
from backend.catalog.cache import Snapshot, Setlist, Entry


def fixture(path):
    obj = json.loads(Path(__file__).with_name("fixtures").joinpath("phrases-v1.json").read_text(encoding="utf8"))
    song = parse_song(obj["id"], obj)["song"]
    assert not song.get("stale_phrases")
    rows = [Entry(position_id=str(i), song=obj["id"], order=i) for i in (1, 2)]
    listing = Setlist(id="test", title="Порядок песен", branch="test", type="shared", updated="1", items=rows)
    path.write_text(Snapshot(songs=[song], lists=[listing]).model_dump_json(), encoding="utf8")
    os.environ.update(EFIR_AGAPE_PROJECT="demo-efir", EFIR_AGAPE_BRANCH="test", EFIR_AGAPE_FILE=str(path))


def check(page, shots):
    page.goto("/")
    api = page.request
    page.get_by_role("button", name="Сет-листы", exact=True).click()
    page.locator(".song-result", has_text="Порядок песен").first.click()
    page.get_by_role("button", name="Добавить в конец плана", exact=True).click()
    expect(page.locator(".song-reader")).to_have_count(0)
    data = state(api)
    first, last = data["library"]["items"][-2:]
    assert first["presentation_id"] == last["presentation_id"] and first["id"] != last["id"]
    send(api, "library", operation=dict(kind="open_presentation", presentation_id=first["presentation_id"], item_id=first["id"]))
    data = state(api)
    assert len(data["plan"]) == 3
    assert not data["program"]["base"]
    send(api, "arm", value=True)
    send(api, "publish", targets="program", slide_id=data["plan"][0]["id"])
    screen = page.context.new_page()
    screen.goto("/display/audience")
    boxes = screen.locator(".song-box")
    live = page.locator('[data-target="program"]')
    swap = live.get_by_role("button", name="Поменять местами")
    for n, (w,h) in enumerate([(1920,1080),(1920,720)]):
        screen.set_viewport_size(dict(width=w,height=h))
        page.set_viewport_size(dict(width=1920 if not n else 780,height=1080 if not n else 830))
        expect(boxes.first).to_contain_text("Свет над рекой")
        expect(boxes).to_have_count(2)
        expect(swap).to_be_visible()
        page.screenshot(path=shots/f"desk-{n}.png")
        screen.screenshot(path=shots/f"ru-{h}.png")
        before = state(api)
        swap.click()
        expect(boxes.first).to_contain_text("Өзен")
        expect(boxes.last).to_contain_text("Свет над рекой")
        assert state(api)["outputs"]["obs"] == before["outputs"]["obs"]
        screen.screenshot(path=shots/f"kk-{h}.png")
        page.keyboard.press("Alt+j")
        expect(boxes.first).to_contain_text("Свет над рекой")
    page.set_viewport_size(dict(width=1366,height=840))
    page.get_by_role("button", name="Языки песни", exact=True).click()
    dialog = page.locator(".phrase-dialog")
    dialog.get_by_label("Добавить язык…").select_option("de")
    original = dialog.get_by_label("Оригинал")
    before = dialog.get_by_label("RU", exact=True).input_value()
    original.select_option("de")
    expect(dialog.get_by_label("DE", exact=True)).to_have_value(before)
    expect(dialog.get_by_label("RU", exact=True)).to_have_value("")
    pair = dialog.get_by_role("combobox", name="Песня", exact=True)
    expect(pair).to_have_value("de-kk")
    frame = dialog.get_by_label("Кадр", exact=True)
    frame.select_option("1")
    expect(original).to_have_value("de")
    expect(dialog.get_by_label("DE", exact=True)).to_have_value("Вместе мы поём")
    dialog.get_by_role("button", name="Отменить").click()
    expect(original).to_have_value("ru")
    expect(pair).to_have_value("ru-kk")
    frame.select_option("0")
    en = dialog.locator("textarea").nth(2)
    en.fill("Test")
    dialog.get_by_role("button", name="Отменить").click()
    expect(en).to_have_value("Light over the river\nA new day dawns")
    en.fill("Morning light")
    dialog.locator(".song-box").first.wait_for()
    page.screenshot(path=shots/"edit.png")
    page.route("**/api/commands", lambda route: route.fulfill(status=503), times=1)
    save = dialog.get_by_role("button", name="Сохранить на пульте")
    save.click()
    expect(dialog.locator("[role=alert]")).to_contain_text("Не удалось")
    save.click()
    expect(dialog).to_have_count(0)
    assert state(api)["plan"][0]["languages"]["phrase"]["texts"]["en"] == "Morning light"
    send(api, "publish", targets="program", slide_id=data["plan"][1]["id"])
    expect(boxes.first).to_contain_text("Вместе")
    swap.click()
    expect(boxes.first).to_contain_text("Бірге")
    send(api, "publish", targets="program", slide_id=data["plan"][2]["id"])
    expect(boxes.first).to_contain_text("Бірге")
    send(api, "library", operation=dict(kind="open_presentation", presentation_id=last["presentation_id"], item_id=last["id"]))
    page.locator('[data-target="item"] select').last.select_option("en")
    expect(page.locator('[data-target="item"] select').last).to_have_value("en")
    expect(boxes.first).to_contain_text("Бірге")
    send(api, "publish", targets="program", slide_id=data["plan"][0]["id"])
    expect(boxes.last).to_contain_text("Morning light")
    screen.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--dist", type=Path, required=True)
    parser.add_argument("--shots", type=Path, required=True)
    opts = parser.parse_args()
    opts.shots.mkdir(exist_ok=True, parents=True)
    with TemporaryDirectory() as temp, sync_playwright() as pw:
        fixture(Path(temp)/"demo.json")
        with preview(opts.dist.resolve()) as address:
            browser = pw.chromium.launch(channel="chrome")
            page = browser.new_context(base_url=address, viewport={"width":1920,"height":1080}, reduced_motion="reduce").new_page()
            page.set_default_timeout(4500)
            page.on("pageerror", lambda e: print("ERROR",e))
            try:
                check(page, opts.shots)
                print("OK")
            except Exception:
                page.screenshot(path=opts.shots/"failure.png")
                raise
            finally:
                browser.close()
