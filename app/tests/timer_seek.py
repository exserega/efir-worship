"""Точный остаток отсчёта и ползунок в карточке на временном пульте."""

import re

from playwright.sync_api import expect


def check_seek(page, row, overlay, state, command, shot):
    def deadline():
        return state()["timers"][0]["ends_at_ms"]

    slider = row.get_by_role("slider", name="Остаток таймера")
    slider.scroll_into_view_if_needed()
    box = slider.bounding_box()
    x, y = box["x"], box["y"] + box["height"] / 2
    middle = x + box["width"] / 2
    before = state()
    page.mouse.move(middle, y)
    expect(row.locator(".timer-progress span")).to_have_text("2:00")
    page.mouse.down()
    page.mouse.move(x, y, steps=4)
    expect(slider).to_have_value("0")
    shot("seek-before-start")
    page.keyboard.press("Escape")
    page.mouse.up()
    expect(slider).to_have_value("240")
    assert before == state()
    page.mouse.click(middle, y)
    expect(row.locator("output")).to_have_text("2:00")
    expect(row).to_have_attribute("data-status", "ready")
    expect(overlay.locator(".output-countdown")).to_have_text("2:00")
    assert deadline() is None and state()["revision"] == before["revision"] + 1
    slider.press("ArrowRight")
    expect(row.locator("output")).to_have_text("2:01")
    expect(slider).to_be_focused()
    command("Убавить время")
    expect(row.locator("output")).to_have_text("1:46")
    assert deadline() is None
    command("Сброс")
    command("Старт")
    slider.scroll_into_view_if_needed()
    box = slider.bounding_box()
    middle, y = box["x"] + box["width"] / 2, box["y"] + box["height"] / 2
    before = state()
    page.mouse.move(box["x"] + 20, y)
    page.mouse.down()
    page.mouse.move(middle, y, steps=5)
    expect(slider).to_have_value("120")
    assert state() == before
    expect(overlay.locator(".output-countdown")).to_have_text(re.compile(r"(?:3:|4:)\d\d"))
    shot("seek-running")
    page.mouse.up()
    expect(overlay.locator(".output-countdown")).to_have_text("2:00")
    assert state()["revision"] == before["revision"] + 1
    command("Пауза")
    expect(row).to_have_attribute("data-status", "paused")
    shot("pause")
    row.locator(".timer-digits").click()
    remaining = row.get_by_label("Оставшееся время")
    remaining.fill("4:60")
    expect(row.get_by_label("Установить время")).to_be_disabled()
    remaining.press("Escape")
    expect(row.locator(".timer-digits")).to_be_focused()
    row.locator(".timer-digits").click()
    remaining.fill("0:01:23")
    shot("seek-entry")
    page.route("**/api/commands", lambda r: r.fulfill(status=400, json={"detail": "Не удалось изменить время"}), times=1)
    remaining.press("Enter")
    expect(page.get_by_text("Не удалось изменить время", exact=False).first).to_be_visible()
    expect(remaining).to_have_value("0:01:23")
    remaining.press("Enter")
    expect(row.locator("output")).to_have_text("1:23")
    expect(row.locator(".timer-digits")).to_be_focused()
    expect(overlay.locator(".output-countdown")).to_have_text("1:23")
    expect(row).to_have_attribute("data-status", "paused")
    assert deadline() is None
    command("Продолжить")
    expect(row).to_have_attribute("data-status", "running")
    command("Пауза")
    slider.press("Home")
    expect(row.locator("output")).to_have_text("0:00")
    expect(row).to_have_attribute("data-status", "finished")
    assert deadline() is None
    command("Добавить время")
    expect(row.locator("output")).to_have_text("0:15")
    assert deadline() is None
    command("Сброс")
