"""Проверка ленты плана на изолированном пульте без реальных выходов."""

import argparse
import re
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

from run_editor_browser import prepare, preview, send


def populate(api):
    prepare(api)
    state = api.get("/api/state").json()
    original = state["library"]
    plan = original["plan_id"]

    def operation(kind, **values):
        return send(api, "library", operation=dict(kind=kind, **values))

    operation("add_extra", plan_id=plan, extra={"kind": "section", "title": "Прославление", "color": "#245456"})
    operation("create_presentation", title="Вторая песня · Припев на двух языках", add_to_plan=True)
    for number in range(12):
        send(api, "add", section="Куплет" if number < 5 else "Припев",
             material=dict(kind="song", text=f"Строка {number + 1}", title=f"Песня · {number + 1}"))
    operation("add_extra", plan_id=plan, extra={"kind": "note", "title": "Оставить фон до следующей песни"})
    operation("catalog_add", plan_id=plan, mode="append", scope="",
              entries=[{"presentation": original["presentation_id"]} for _ in range(97)])
    return operation("open_presentation", item_id=original["item_id"], presentation_id=original["presentation_id"])


def verify(page, shots):
    before = populate(page.request)
    items = before["library"]["items"]
    page.goto("/")
    rows = page.locator(".plan-rows [data-position]")
    entries = page.locator(".flow-entry")
    expect(entries).to_have_count(len(items))
    expect(entries.nth(2).locator(".slide-tile")).to_have_count(12)
    expect(page.locator(".tile-live")).to_have_count(1)
    expect(entries.first.locator(".tile-live")).to_have_count(1)
    expect(entries.first.locator(".tile-live")).to_have_css("outline-color", "rgb(255, 171, 66)")
    assert page.locator(".slide-tile").count() < 120, "Сразу загружена вся длинная лента"
    expect(page.locator(".flow-note")).to_contain_text("Оставить фон")
    expect(page.locator(".flow-section")).to_have_text("Прославление")
    deck = page.locator(".deck-scroll")
    page.evaluate("document.fonts.ready")
    page.screenshot(path=shots / "flow.png")
    deck.hover()
    page.mouse.wheel(0, 540)
    expect(rows.nth(2)).to_have_attribute("data-viewed", "true")
    assert page.request.get("/api/state").json()["revision"] == before["revision"]
    second = entries.nth(2)
    second.locator(".slide-tile").nth(5).click(button="right")
    expect(rows.nth(2)).to_have_attribute("aria-pressed", "true")
    expect(second.locator(".slide-tile").nth(5)).to_have_attribute("aria-pressed", "true")
    rows.nth(4).click()
    expect(rows.nth(4)).to_have_attribute("aria-pressed", "true")
    expect(entries.first.locator(".tile-live")).to_have_count(1)
    prepared = page.request.get("/api/state").json()
    for attr in ["program", "outputs"]:
        assert prepared[attr] == before[attr], attr
    entries.first.locator("header button").first.click()
    expect(entries.first.locator(".slide-tile")).to_have_count(0)
    page.get_by_role("button", name="К программе", exact=True).click()
    expect(entries.first.locator(".tile-live")).to_be_in_viewport()
    assert page.request.get("/api/state").json()["revision"] == prepared["revision"]
    entries.nth(5).locator("[data-slide=welcome]").click()
    expect(entries.nth(5).locator(".tile-live")).to_have_count(1)
    expect(page.locator(".tile-live")).to_have_count(1)
    after = page.request.get("/api/state").json()
    assert after["program"]["base_item_id"] == items[5]["id"]
    assert after["library"]["item_id"] == items[5]["id"]
    second.locator(".slide-tile").nth(8).click()
    expect(second.locator(".slide-tile").nth(8)).to_have_class(re.compile(r"\btile-live\b"))
    assert page.request.get("/api/state").json()["program"]["base_item_id"] == items[2]["id"]
    page.set_viewport_size(dict(width=1280, height=800))
    expect(second.locator(".slide-tile").nth(8)).to_be_in_viewport()
    page.screenshot(path=shots / "flow-narrow.png")
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    rows.last.click()
    expect(entries.last.locator(".slide-tile").first).to_be_in_viewport()
    page.get_by_role("button", name="К программе", exact=True).click()
    expect(second.locator(".tile-live")).to_be_in_viewport()
    page.set_viewport_size(dict(width=390, height=844))
    page.goto("/")
    expect(entries.last).to_be_attached()
    page.evaluate("document.fonts.ready")
    assert page.evaluate("scrollY < 5 && document.documentElement.scrollWidth <= innerWidth")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--dist", required=True, type=Path)
    parser.add_argument("--shots", required=True, type=Path)
    args = parser.parse_args()
    with preview(args.dist.resolve()) as address, sync_playwright() as pw:
        browser = pw.chromium.launch(channel="chrome")
        page = browser.new_page(base_url=address, viewport=dict(width=1920, height=1080), reduced_motion="reduce")
        errors = []
        page.on("pageerror", lambda exc: errors.append(str(exc)))
        verify(page, args.shots)
        assert not errors, errors
        browser.close()
    print("Прокрутка, повторы, сворачивание, подготовка и показ соседнего слайда проверены.")
