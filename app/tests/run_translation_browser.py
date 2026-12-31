"""Пульт с синтетическим Dante и отдельным процессом без подключения к Agape."""

import argparse
from pathlib import Path
import sys
from unittest.mock import patch

from playwright.sync_api import expect, sync_playwright

from run_editor_browser import preview, send

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from test_translation import TEST_URL, simulate, synthetic
from backend.translation.profile import Profile


def exercise(ctx, shots):
    page = ctx.new_page()
    api = ctx.request
    # Эмуляция offline в Chrome не закрывает уже открытые локальные WebSocket.
    page.add_init_script("""{
      const Native = window.WebSocket;
      window.WebSocket = class extends Native {
        constructor(url, ...args) {
          super(url, ...args);
          if (new URL(url).pathname === '/ws/translation') window.translationSocket = this;
        }
      }
    }""")
    page.goto("/")
    dock = page.locator(".translation-dock")
    tab = page.locator(".topbar").get_by_role("button", name="Перевод", exact=True)

    def btn(name):
        return dock.get_by_role("button", name=name, exact=True)

    def shot(name, el=dock):
        assert el.evaluate("el => el.scrollWidth <= el.clientWidth + 1"), name
        if shots:
            el.screenshot(path=shots / (name + ".png"))

    def widths(state):
        for w,h in [(1850,1000),(1366,768),(390,844)]:
            page.set_viewport_size({"width":w,"height":h})
            shot(f"{state}-{w}")
            if w == 1366 and shots:
                page.screenshot(path=shots / (state + "-console.png"))

    tab.click()
    expect(btn("Запустить перевод")).to_be_enabled()
    widths("empty")
    page.keyboard.press("Control+,")
    preferences = page.get_by_role("dialog", name="Настройки", exact=True)
    preferences.get_by_role("button", name="Перевод", exact=True).click()
    preferences.get_by_label("Спикер").select_option("ru")
    preferences.get_by_role("checkbox", name="Английский").check()
    preferences.get_by_role("button", name="Аудио", exact=True).click()
    preferences.get_by_role("button", name="Перевод", exact=True).click()
    expect(preferences.get_by_label("Спикер")).to_have_value("ru")
    expect(preferences.get_by_role("checkbox", name="Английский")).to_be_checked()
    page.keyboard.press("Escape")
    expect(dock).to_be_visible()
    btn("Настройки перевода").click()
    expect(dock.get_by_label("Спикер")).to_have_value("ru")
    expect(dock.get_by_role("checkbox", name="Английский")).to_be_checked()
    dock.get_by_label("Спикер").select_option("auto")
    dock.get_by_role("checkbox", name="Английский").uncheck()
    dock.get_by_role("combobox", name="Вход Dante").select_option("efir")
    dock.get_by_role("combobox", name="Канал").select_option("1")
    btn("Проверить вход").click()
    expect(dock.get_by_text("-18 дБFS")).to_be_visible()
    shot("settings")
    btn("Настройки перевода").click()
    page.get_by_role("button", name="Стих по речи",exact=True).last.click()
    page.get_by_label("Настройки распознавания").click()
    expect(page.locator("#output-voice").get_by_label("Приёмник в Via")).to_have_value("efir")
    tab.click()
    btn("Создать без фото").click()
    dock.get_by_label("Название", exact=True).fill("Воскресная служба")
    btn("Сохранить").click()
    expect(btn("Показать QR в зале")).to_be_enabled()
    send(api, "screen", surface="audience", value=True)
    send(api, "publish", targets="program", slide_id="welcome")
    before = api.get("/api/state").json()
    btn("Запустить перевод").click()
    dialog = page.get_by_role("dialog")
    expect(btn("Разрешить и запустить")).to_be_disabled()
    shot("consent",dialog)
    btn("Отмена").click()
    assert api.get("/api/translation/status").json()["generation"] == 0
    btn("Запустить перевод").click()
    dialog.get_by_role("checkbox").check()
    btn("Разрешить и запустить").click()
    expect(dock.get_by_text("Перевод идёт")).to_be_visible()
    widths("live")
    header = page.locator(".topbar")
    header.get_by_role("button", name="Стих по речи", exact=True).click()
    expect(dock).to_be_hidden()
    sockets = []

    def speech(socket):
        sockets.append(socket)
        socket.send('{"type":"ready","translations":[]}')

    page.route_web_socket("**/ws/voice*", speech)
    page.get_by_role("button", name="Включить микрофон").click()
    expect(page.locator("#output-voice").get_by_text("Слушаю", exact=True)).to_be_visible()
    expect(header.locator('[aria-controls="output-voice"] small')).to_have_text("Слушает")
    expect(header.locator('[aria-controls="output-translation"] small')).to_have_text("Идёт")
    expect(header.locator(".service-action small:visible")).to_have_count(2)
    if shots:
        header.screenshot(path=shots / "services.png")
        page.set_viewport_size({"width": 2560, "height": 1362})
        header.screenshot(path=shots / "services-wide.png")
        page.set_viewport_size({"width": 390, "height": 844})
    assert len(sockets) == 1 and "endpoint=efir" in sockets[0].url and "channel=1" in sockets[0].url
    page.keyboard.press("Control+,")
    preferences.get_by_role("button", name="Аудио", exact=True).click()
    expect(preferences.get_by_text("Песни и Писание · Слушает", exact=True)).to_be_visible()
    expect(preferences.get_by_text("Перевод · Переводит", exact=True)).to_be_visible()
    expect(preferences.get_by_label("Приёмник в Via")).to_be_disabled()
    expect(preferences.get_by_label("Канал Dante")).to_have_value("1")
    if shots:
        preferences.screenshot(path=shots / "shared.png")
    preferences.get_by_role("button", name="Перевод", exact=True).click()
    expect(preferences.get_by_text("Остановите перевод, чтобы изменить языки")).to_be_visible()
    expect(preferences.get_by_label("Спикер")).to_be_disabled()
    page.keyboard.press("Escape")
    page.get_by_role("button", name="Остановить микрофон").click()
    sockets[0].close()
    expect(page.get_by_role("button", name="Включить микрофон")).to_be_visible()
    header.get_by_role("button", name="Перевод", exact=True).click()
    expect(dock.get_by_text("Перевод идёт")).to_be_visible()
    assert api.get("/api/translation/status").json()["generation"] == 1
    btn("2 слушателя").click()
    expect(dock.get_by_text("Оценка расхода",exact=False)).to_be_visible()
    shot("cost")
    btn("2 слушателя").click()
    page.reload()
    tab.click()
    expect(dock.get_by_text("Перевод идёт")).to_be_visible()
    assert before["revision"] == api.get("/api/state").json()["revision"]
    btn("Показать QR в зале").click()
    expect(btn("Снять QR с экрана")).to_be_visible()
    ctx.set_offline(True)
    page.evaluate("window.translationSocket.close()")
    try:
        expect(dock.get_by_text("Нет связи", exact=True)).to_be_visible(timeout=15000)
        expect(header.locator('[aria-controls="output-translation"] small')).to_have_text("Нет связи")
        widths("offline")
    finally:
        ctx.set_offline(False)
    expect(dock.get_by_text("Перевод идёт")).to_be_visible()
    assert api.get("/api/translation/status").json()["generation"] == 1
    btn("Остановить перевод").click()
    expect(btn("Запустить перевод")).to_be_enabled()
    assert len(api.get("/api/state").json()["program"]["layers"]["props"]) == 1
    btn("Снять QR с экрана").click()
    expect(btn("Показать QR в зале")).to_be_enabled()
    assert api.get("/api/state").json()["program"]["base"] == before["program"]["base"]
    page.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--dist", type=Path, required=True)
    parser.add_argument("--shots", type=Path)
    args = parser.parse_args()
    profile = Profile(api=TEST_URL.rstrip("/"), url=TEST_URL, project="test-profile", python=Path(sys.executable))
    with (patch.object(Profile, "load", return_value=profile),
          patch("backend.audio_hub.open_dante_audio", synthetic),
          patch("backend.translation.bridge.launch", simulate),
          preview(args.dist.resolve()) as address, sync_playwright() as pw):
        browser = pw.chromium.launch(channel="chrome")
        ctx = browser.new_context(base_url=address)
        ctx.set_default_timeout(6500)
        errors = []
        ctx.on("weberror", lambda event: errors.append(str(event.error)))
        try:
            exercise(ctx, args.shots)
            assert not errors, errors
            print("OK: общий вход, согласие, передача PCM, восстановление, независимый QR и остановка")
        finally:
            ctx.close()
            browser.close()
