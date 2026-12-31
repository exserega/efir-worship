"""Снятие таймера и дополнительных слоёв на отдельном пульте Chrome."""

import argparse
from pathlib import Path
from uuid import uuid4

from playwright.sync_api import expect, sync_playwright

from run_editor_browser import prepare, preview, send


def check(page, shots):
    api = page.request
    prepare(api)
    read = lambda: api.get("/api/state").json()
    key = str(uuid4())
    send(api, "save_timer", timer_id=key, name="Обсуждение в группах", seconds=1200)
    send(api, "timer_control", timer_id=key, operation="start")
    for surface in ("audience", "stage", "obs"):
        send(api, "screen", surface=surface, value=True)
        send(api, "route_timer", surface=surface, timer_id=key)
    page.goto("/")
    dock = page.locator(".output-dock")
    rail = dock.locator(".layer-clears")
    timer = rail.get_by_role("button", name="Снять слой «Таймер»")
    divider = page.get_by_role("separator", name="Ширина панели выхода")
    expect(rail).to_be_visible()
    before = read()
    dock.screenshot(path=shots / "assigned.png")
    divider.press("End")
    page.screenshot(path=shots / "maximum.png")
    width = dock.bounding_box()["width"]
    print("Максимальная ширина", width)
    assert width > 960
    page.reload()
    expect(rail).to_be_visible()
    assert dock.bounding_box()["width"] == width
    for w, h in [(3440, 1440), (1366, 768), (1920, 1080)]:
        page.set_viewport_size(dict(width=w, height=h))
        divider.press("Enter")
        pos = divider.bounding_box()
        page.mouse.move(pos["x"] + pos["width"] / 2, pos["y"] + 90)
        page.mouse.down()
        page.mouse.move(w * .46, pos["y"] + 90, steps=6)
        page.mouse.up()
        assert dock.bounding_box()["width"] > w / 2
        assert page.locator(".deck-panel").first.bounding_box()["width"] >= 320
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth + 1")
    divider.press("Enter")
    expect(timer).to_be_enabled()
    expect(rail.locator("button:visible")).to_have_count(7)
    assert timer.bounding_box()["width"] >= 42
    assert read() == before
    page.route("**/api/commands", lambda r: r.fulfill(status=503, json={"detail": "Повторите команду"}), times=1)
    timer.click()
    expect(timer).to_be_enabled()
    assert read() == before
    timer.press("Enter")
    idle = rail.get_by_role("button", name="Открыть таймеры")
    expect(idle).to_be_visible()
    after = read()
    assert after["revision"] == before["revision"] + 1
    assert after["timers"] == before["timers"]
    assert after["program"]["base"] == before["program"]["base"]
    for output in [after["program"], *after["outputs"].values()]:
        assert not output["layers"].get("timers")
    idle.click()
    expect(dock.locator(".timer-panel")).to_be_visible()
    assert read() == after
    dock.locator(".timer-destinations").get_by_role("button", name="Зал").click()
    expect(timer).to_be_enabled()
    message = rail.get_by_label("Снять слой «Сообщение»")
    note = rail.get_by_label("Снять слой «Подсказка сцене»")
    overlays = rail.get_by_label("Снять все оверлеи")
    expect(message).to_be_hidden()
    expect(note).to_be_visible()
    expect(overlays).to_be_visible()
    send(api, "show_note", layer="message", text="Начало в 11:00")
    expect(message).to_be_enabled()
    expect(rail.locator("button:visible")).to_have_count(7)
    expect(overlays).to_be_hidden()
    expect(note).to_be_visible()
    group = read()["prop_collections"][0]["id"]
    prop = str(uuid4())
    block = dict(id=str(uuid4()), source="text", x=100, y=300, width=200, height=100, text="Титр",
                 size=70, font="Montserrat", color="#ffffff", bold=True, align="left")
    send(api, "prop_edit", operation=dict(kind="save", prop=dict(id=prop, name="Ведущий", blocks=[block],
                                                                  collections=[group], targets=["audience"])))
    send(api, "prop_edit", operation=dict(kind="show", id=prop, collection=group))
    expect(overlays).to_be_enabled()
    expect(note).to_be_hidden()
    expect(rail.locator("button:visible")).to_have_count(7)
    send(api, "show_note", layer="stage_note", text="Ещё раз припев")
    expect(note).to_be_enabled()
    expect(rail.locator("button:visible")).to_have_count(8)
    dock.screenshot(path=shots / "all.png")
    page.get_by_role("separator", name="Высота монитора выхода").press("Home")
    for w, h in [(1366, 768), (390, 844)]:
        page.set_viewport_size(dict(width=w, height=h))
        dock.scroll_into_view_if_needed()
        dock.screenshot(path=shots / f"small-{w}.png")
        assert rail.evaluate("e => e.scrollHeight <= e.clientHeight + 1")
        assert timer.bounding_box()["height"] >= 21
        picture = dock.locator(".live-screen").bounding_box()
        assert picture["x"] + picture["width"] <= dock.locator(".clear-program").bounding_box()["x"] + 1
    message.click()
    expect(message).to_be_hidden()
    expect(rail.locator("button:visible")).to_have_count(7)
    expect(overlays).to_be_enabled()
    expect(note).to_be_enabled()
    expect(timer).to_be_enabled()


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--dist", type=Path, required=True)
    parser.add_argument("--shots", type=Path, required=True)
    args = parser.parse_args()
    args.shots.mkdir(parents=True, exist_ok=True)
    with preview(args.dist.resolve()) as url, sync_playwright() as pw:
        browser = pw.chromium.launch(channel="chrome")
        page = browser.new_page(base_url=url, viewport=dict(width=1920, height=1080), reduced_motion="reduce")
        page.set_default_timeout(5000)
        errors = []
        page.on("pageerror", lambda error: errors.append(str(error)))
        check(page, args.shots)
        assert not errors, errors
        browser.close()
    print("Ширина, снятие таймера и доступность активных слоёв проверены.")
