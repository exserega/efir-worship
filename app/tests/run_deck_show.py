"""Сетка и голосовые подсказки с имитацией WebSocket и без реального микрофона."""

import argparse
import json
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

from run_editor_browser import prepare, preview, send


def check_voice(page, shots):
    api = page.request
    prepare(api)
    original = api.get("/api/state").json()["library"]
    title = "Новая песня · Длинное название для проверки подсказки"
    phrase = "утренний свет наполняет далёкие горы золотым сиянием"
    send(api, "library", operation=dict(kind="create_presentation", title=title, add_to_plan=True))
    send(api, "add", section="Припев", material=dict(kind="song", title=title, text=phrase))
    before = send(api, "library", operation=dict(kind="open_presentation", item_id=original["item_id"],
                                                 presentation_id=original["presentation_id"]))
    def mock(socket):
        def receive(data):
            if isinstance(data, str):
                event = json.loads(data)
                if event["type"] == "settings":
                    socket.send(json.dumps(dict(type="level", dbfs=-18)))
                    socket.send(json.dumps(dict(type="lyrics", context=event["context"], text=phrase, final=True)))
        socket.on_message(receive)
        socket.send(json.dumps(dict(type="ready", translations=[])))

    page.route_web_socket("**/ws/voice*", mock)
    page.goto("/")
    tile = page.locator("#deck-slide-welcome")
    expect(tile).to_be_enabled()
    page.locator(".song-quick").click()
    start = page.locator(".song-power")
    expect(start).to_be_visible()
    top = tile.bounding_box()["y"]
    start.click()
    note = page.locator(".deck-notice .song-change")
    expect(note).to_contain_text("Новая песня", timeout=8000)
    page.locator(".song-quick").click()
    expect(note).to_be_visible()
    print("top", top, tile.bounding_box()["y"])
    head = page.locator(".deck-panel .workspace-heading").bounding_box()
    box = note.bounding_box()
    print("head", head, "note", box)
    if shots:
        page.locator(".deck-panel").screenshot(path=shots / "other-song.png")
    assert abs(tile.bounding_box()["y"] - top) < 1
    assert abs(head["x"] + head["width"]/2 - box["x"] - box["width"]/2) < 2
    page.locator(".song-open").click()
    expect(page.locator(".deck-title h2")).to_contain_text("Новая песня")
    after = api.get("/api/state").json()
    assert after["outputs"] == before["outputs"] and after["program"] == before["program"]
    page.locator(".song-history button").first.click()
    expect(tile).to_be_enabled()


def check_tools(page, shots):
    page.goto("/")
    api = page.request
    state = lambda: api.get("/api/state").json()
    before = state()
    tile = page.locator("#deck-slide-welcome")
    expect(tile).to_be_enabled()
    dialog = page.locator("dialog.slide-settings")
    button = lambda name: dialog.get_by_role("button", name=name, exact=True)

    def open_menu(name):
        tile.click(button="right")
        page.get_by_role("menuitem", name=name, exact=True).click()

    def save():
        button("Сохранить").click()
        expect(dialog).to_have_count(0)
        expect(tile).to_be_enabled()

    page.get_by_label("Переходы презентации").click()
    button("В избранном · От центра").click()
    button("Избранные").click()
    button("От центра").click()
    expect(button("От центра")).to_have_attribute("aria-pressed", "true")
    dialog.get_by_role("spinbutton").fill("750")
    save()
    assert all(s["view"]["transition"] == "curtain" and s["view"]["duration"] == 750 for s in state()["plan"])
    open_menu("Переходы…")
    button("Недавние").click()
    expect(button("От центра")).to_be_visible()
    button("Отмена").click()
    open_menu("Горячая клавиша…")
    page.keyboard.press("KeyB")
    expect(button("Сохранить")).to_be_disabled()
    page.keyboard.press("KeyD")
    if shots:
        dialog.screenshot(path=shots / "hotkey.png")
    save()
    assert state()["plan"][0]["hotkey"] == "D"
    open_menu("Макет и тема…")
    button("Две колонки").click()
    dialog.get_by_placeholder("Название макета").fill("Песня на двух языках")
    button("Добавить в мои макеты").click()
    if shots:
        dialog.screenshot(path=shots / "layout.png")
    save()
    slide = state()["plan"][0]
    layout = slide["style"]["composition"]
    assert layout["primary"]["x"] < layout["additional"][0]["x"]
    assert slide["text"] == "Первая строка" and layout["additional"][0]["text"] == "Вторая строка"
    open_menu("Макет и тема…")
    expect(button("Песня на двух языках")).to_be_visible()
    button("Отмена").click()
    open_menu("Добавить действие")
    page.get_by_role("menuitem", name="Аудио…", exact=True).click()
    button("Остановить музыку и эффекты").click()
    save()
    assert state()["plan"][0]["actions"]["audio"] == "stop"
    open_menu("Добавить действие")
    page.get_by_role("menuitem", name="Аудио…", exact=True).click()
    button("Снять действие · Аудио").click()
    save()
    assert not state()["plan"][0]["actions"]["audio"]
    assert state()["program"] == before["program"] and state()["outputs"] == before["outputs"]
    page.get_by_label("Автопоказ презентации").click()
    button("5 с").click()
    dialog.get_by_label("Повторять по кругу").check()
    if shots:
        dialog.screenshot(path=shots / "auto.png")
    dialog.get_by_role("spinbutton").fill("1")
    dialog.get_by_role("spinbutton").press("Enter")
    expect(dialog).to_be_visible()
    assert not state().get("advance_ms") and state()["program"] == before["program"]
    button("Запустить в программе").click()
    expect(page.locator(".stop-advance")).to_be_visible()
    expect(page.locator("#deck-slide-prayer")).to_have_attribute("aria-current", "true", timeout=4000)
    toggle = page.locator(".auto-toggle")
    if shots:
        page.locator(".deck-panel").screenshot(path=shots / "running.png")
    stop = page.get_by_role("button", name="Остановить автопоказ", exact=True)
    expect(stop).to_be_enabled(timeout=1200)
    expect(stop).to_have_attribute("aria-pressed", "true")
    stop.click()
    expect(page.locator(".stop-advance")).to_have_count(0)
    stopped = state()
    assert not stopped.get("advance_ms") and not stopped.get("autoplay")
    expect(toggle).to_have_attribute("aria-pressed", "false")
    expect(toggle).to_be_enabled()
    page.mouse.move(0, 0)
    if shots:
        page.locator(".deck-panel").screenshot(path=shots / "stopped.png")
    page.get_by_role("button", name="Настроить автопоказ").click()
    expect(dialog.get_by_role("spinbutton")).to_have_value("1")
    dialog.get_by_role("spinbutton").fill("10")
    button("Отмена").click()
    expect(toggle).to_have_attribute("title", "Запустить автопоказ в программе · 1 с")
    page.wait_for_timeout(1200)
    assert state()["program"] == stopped["program"] and state()["outputs"] == stopped["outputs"]
    toggle.click()
    expect(stop).to_be_enabled()
    stop.press("Space")
    expect(page.locator(".stop-advance")).to_have_count(0)
    toggle.click()
    page.locator(".stop-advance").click()
    expect(page.locator(".stop-advance")).to_have_count(0)
    assert not state().get("advance_ms")
    expect(toggle).to_have_attribute("aria-pressed", "false")
    print("Автопоказ, переходы, действия, макеты и горячая клавиша проверены.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--dist", type=Path, required=True)
    parser.add_argument("--shots", type=Path)
    args = parser.parse_args()
    with preview(args.dist.resolve()) as address, sync_playwright() as pw:
        browser = pw.chromium.launch(channel="chrome", args=["--use-fake-device-for-media-stream",
                                                             "--use-fake-ui-for-media-stream"])
        page = browser.new_page(base_url=address, viewport=dict(width=1920, height=1080))
        check_voice(page, args.shots)
        page.close()
        page = browser.new_page(base_url=address, viewport=dict(width=1920, height=1080))
        check_tools(page, args.shots)
        browser.close()
