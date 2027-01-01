"""Стенд видеоввода с искусственными камерами и отдельным HTTPS-входом на loopback."""

import argparse
from base64 import b64encode
import os
from pathlib import Path
from unittest.mock import patch

from playwright.sync_api import expect, sync_playwright
from run_editor_browser import drag, open_editor, prepare, preview, send
from browser_helpers import DECODER


def scan_invitation(page, code):
    page.add_script_tag(path=DECODER)
    return page.evaluate("""async src => {
      const image = new Image()
      image.src = 'data:image/png;base64,' + src
      await image.decode()
      const canvas = document.createElement('canvas')
      canvas.width = image.width
      canvas.height = image.height
      const ctx = canvas.getContext('2d')
      ctx.drawImage(image, 0, 0)
      const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height)
      return jsQR(pixels.data, pixels.width, pixels.height)?.data
    }""", b64encode(code.screenshot()).decode("ascii"))


def check(page, browser, shots):
    api = page.request
    prepare(api)
    send(api, "screen", surface="obs", value=True)
    page.goto("/")
    settings = page.locator("dialog.efir-settings")
    sources = settings.get_by_role("navigation", name="Источники видео")
    editor = page.locator("dialog.studio-editor")
    insert = page.locator(".insert-dialog")

    def button(name, root=page):
        return root.get_by_role("button", name=name, exact=True)

    def source(name):
        return sources.get_by_role("button").filter(has=page.get_by_text(name, exact=True))

    def shot(container, name):
        if shots:
            container.screenshot(path=shots / (name + ".png"))
        assert container.evaluate("e => e.scrollWidth <= e.clientWidth + 1")

    # Новый профиль сначала запрашивает сохранённые настройки, пульт появляется после ответа.
    expect(page.locator("#deck-slide-welcome")).to_be_visible()
    page.keyboard.press("Control+,")
    settings.get_by_label("Поиск настроек").fill("источники видео")
    settings.get_by_label("Поиск настроек").press("Enter")
    expect(button("Новый источник", sources)).to_be_focused()
    page.keyboard.press("Enter")
    settings.get_by_role("radio", name="Телефон", exact=True).click()
    name = settings.get_by_label("Название", exact=True)
    expect(name).to_have_value("")
    expect(settings.get_by_text("127.0.0.1", exact=True)).to_be_visible()
    shot(settings, "qr-ready")
    expect(button("Создать QR", settings)).to_be_enabled(timeout=1500)
    page.set_viewport_size(dict(width=390, height=844))
    button("Создать QR", settings).press("Enter")
    expect(settings.locator(".live-qr")).to_be_visible()
    expect(name).to_have_value("Телефон")
    expect(settings.locator(".live-qr svg")).to_be_in_viewport(ratio=1)
    shot(settings, "qr-390")
    page.set_viewport_size(dict(width=1920, height=1080))
    shot(settings, "qr-created")
    phone_url = scan_invitation(page, settings.locator(".live-qr svg"))
    assert phone_url and phone_url.startswith("https://127.0.0.1:")
    page.evaluate("""() => Object.defineProperty(navigator.clipboard, 'writeText', {
      value: async url => { window.testLink = url }
    })""")
    button("Скопировать ссылку", settings).click()
    expect(button("Ссылка скопирована", settings)).to_be_visible()
    assert page.evaluate("window.testLink") == phone_url
    assert (await_status := page.request.get(phone_url.split("#")[0] + "api/state", ignore_https_errors=True).status) == 404, await_status
    phone = browser.new_page(permissions=["camera"], ignore_https_errors=True, viewport={"width":390, "height":844})
    phone.goto(phone_url)
    button("Включить камеру", phone).click()
    button("Передать оператору", phone).click()
    expect(button("Разрешить подключение", settings)).to_be_visible()
    assert not settings.locator('[data-signal=on]').count()
    button("Разрешить подключение", settings).click()
    expect(settings.get_by_text("Есть изображение")).to_be_visible(timeout=10000)
    expect(phone.get_by_text("Видео передаётся.", exact=False)).to_be_visible()
    expect(settings.get_by_text("WebRTC", exact=True)).to_be_visible()
    assert phone.evaluate("peer.getSenders().map(s=>s.track.kind)") == ["video"]
    shot(settings, "phone")
    phone.evaluate("fallback()")
    expect(settings.get_by_text("HTTPS", exact=True)).to_be_visible()
    expect(settings.get_by_text("Есть изображение")).to_be_visible()
    button("Отключить", phone).click()
    expect(button("Создать QR", settings)).to_be_visible()
    phone.close()
    page.bring_to_front()
    page.route("**/api/inputs/interfaces", lambda route: route.fulfill(json=[]))
    button("Новый источник", sources).click()
    expect(button("Обновить адреса", settings)).to_be_visible()
    expect(button("Создать QR", settings)).to_be_disabled()
    shot(settings, "qr-no-network")
    page.unroute("**/api/inputs/interfaces")
    button("Обновить адреса", settings).click()
    expect(button("Создать QR", settings)).to_be_enabled()
    name.fill("  ")
    button("Сохранить", settings).click()
    expect(name).to_have_value("Телефон 2")
    name.fill("Телефон у сцены")
    button("Сохранить", settings).click()
    expect(source("Телефон у сцены")).to_have_attribute("aria-current", "true")
    expect(source("Телефон у сцены")).to_contain_text("Отключён")
    button("Новый источник", sources).click()
    settings.get_by_role("radio", name="Камера", exact=True).click()
    settings.get_by_label("Название", exact=True).fill("Камера у сцены")
    button("Найти камеры", settings).click()
    button("Подключить", settings).click()
    expect(settings.get_by_text("Есть изображение")).to_be_visible()
    shot(settings, "windows")
    page.set_viewport_size(dict(width=390, height=844))
    shot(settings, "windows-390")
    page.set_viewport_size(dict(width=1920, height=1080))
    source("Телефон у сцены").click()
    page.once("dialog", lambda dialog: dialog.accept())
    button("Удалить источник", settings).click()
    expect(source("Телефон у сцены")).to_have_count(0)
    expect(sources.locator('button[aria-current="true"]')).to_have_count(1)
    source("Телефон").click()
    button("Создать QR", settings).click()
    expect(settings.locator(".live-qr")).to_be_visible()
    expect(source("Телефон")).to_contain_text("Ожидание")
    phone = browser.new_page(ignore_https_errors=True, viewport={"width": 390, "height": 844})
    phone.goto(scan_invitation(page, settings.locator(".live-qr svg")))
    phone.evaluate("""() => {
        window.cameraRequested = false
        navigator.mediaDevices.getUserMedia = () => { window.cameraRequested = true; throw Error() }
    }""")
    button("Проверить без камеры", phone).click()
    expect(button("Передать оператору", phone)).to_be_visible()
    assert not phone.evaluate("window.cameraRequested")
    if shots:
        phone.screenshot(path=shots / "no-camera.png")
    button("Передать оператору", phone).click()
    button("Разрешить подключение", settings).click()
    expect(settings.get_by_text("WebRTC", exact=True)).to_be_visible(timeout=10000)
    expect(settings.get_by_text("Есть изображение")).to_be_visible()
    shot(settings, "phone-pattern")
    page.bring_to_front()
    button("Закрыть настройки").click()
    live = page.context.new_page()
    live.goto("/display/audience")
    obs = page.context.new_page()
    obs.goto("/display/obs")
    page.bring_to_front()
    previous = api.get("/api/state").json()["program"]
    open_editor(page)
    button("Вставка", editor).click()
    button("Видео", editor).click()
    insert.get_by_label("Сохранённые источники").select_option(label="Телефон · подключён")
    button("Вставить в слайд", insert).click()
    expect(insert.locator(".input-picture")).to_have_attribute("data-signal", "on")
    frame = insert.locator(".input-box")
    drag(page, frame, 150, 30)
    drag(page, frame.locator("[data-edge=se]"), -50, -15)
    shot(insert, "insert")
    button("Применить", insert).click()
    button("Отменить", editor).click()
    button("Повторить", editor).click()
    button("Веб", editor).click()
    insert.get_by_label("Название", exact=True).fill("Местное время")
    button("Открыть страницу", insert).click()
    expect(insert.get_by_text("Есть изображение")).to_be_visible(timeout=18000)
    button("Вставить в слайд", insert).click()
    drag(page, insert.locator(".input-box").last, -210, 0)
    shot(insert, "web")
    page.set_viewport_size(dict(width=390, height=844))
    shot(insert, "web-390")
    page.set_viewport_size(dict(width=1920, height=1080))
    button("Применить", insert).click()
    with page.expect_response("**/api/commands") as reply:
        button("Сохранить", editor).click()
    assert reply.value.ok, reply.value.text()
    button("К показу", editor).click()
    state = api.get("/api/state").json()
    assert state["program"] == previous
    feeds = state["plan"][0]["style"]["feeds"]
    assert len(feeds) == 2 and feeds[0]["width"] < 50
    assert not live.locator(".input-picture").count()
    send(api, "publish", targets="program", slide_id="welcome")
    expect(live.locator("[data-signal=on]")).to_have_count(2)
    expect(live.get_by_text("Первая строка").last).to_be_visible()
    expect(obs.locator("[data-signal=on]")).to_have_count(2)
    shot(live.locator("main"), "audience")
    send(api, "freeze", targets=["audience"], value=True)
    video = live.locator(".input-picture").first
    expect(video).to_have_attribute("data-signal", "on")
    live.wait_for_timeout(300)
    held = video.evaluate("c=>c.toDataURL()")
    live.wait_for_timeout(400)
    assert held == video.evaluate("c=>c.toDataURL()")
    expect(obs.locator("[data-signal=on]")).to_have_count(2)
    send(api, "black", targets=["audience"], value=True)
    expect(live.locator(".input-picture")).to_have_count(0)
    send(api, "black", targets=["audience"], value=False)
    send(api, "freeze", targets=["audience"], value=False)
    expect(live.locator("[data-signal=on]")).to_have_count(2)
    page.keyboard.press("Control+,")
    button("Видеоввод", settings).click()
    expect(source("Телефон")).to_contain_text("Подключён")
    source("Телефон").click()
    button("Отключить", settings).click()
    expect(video).to_have_attribute("data-signal", "off")
    expect(phone.get_by_text("Соединение закрыто.", exact=False)).to_be_visible()
    phone.close()
    source("Камера у сцены").click()
    button("Отключить", settings).click()
    expect(live.get_by_text("Первая строка").last).to_be_visible()
    send(api, "publish", targets="program", slide_id="prayer")
    expect(live.locator(".input-picture")).to_have_count(0)
    source("Местное время").click()
    button("Отключить", settings).click()
    button("Закрыть настройки").click()
    page.reload()
    open_editor(page)
    button("Вставка", editor).click()
    button("Веб", editor).click()
    expect(insert.locator(".input-box")).to_have_count(2)
    button("Отмена", insert).click()
    for tab in (obs, live, page):
        tab.goto("about:blank")
    page.wait_for_timeout(500)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--dist", type=Path, required=True)
    parser.add_argument("--shots", type=Path)
    args = parser.parse_args()
    os.environ["EFIR_CAMERA_PORT"] = "0"
    for key in ("EFIR_CAMERA_CERT", "EFIR_CAMERA_HOST", "EFIR_CAMERA_KEY"):
        os.environ.pop(key, None)
    with preview(args.dist.resolve()) as address, sync_playwright() as pw, patch(
            "backend.live.api.interfaces", return_value=["127.0.0.1"]):
        browser = pw.chromium.launch(channel="chrome", args=["--use-fake-device-for-media-stream"])
        page = browser.new_context(base_url=address, permissions=["camera"], viewport={"width":1920,"height":1080}).new_page()
        page.set_default_timeout(6000)
        errors = []
        page.on("pageerror", lambda e: errors.append(str(e)))
        try:
            check(page, browser, args.shots)
            assert not errors, errors
        except Exception:
            if args.shots:
                page.screenshot(path=args.shots / "failure.png")
            print(errors)
            raise
        finally:
            browser.close()
    print("Камеры, приглашение, сайт, редактор, удержание, отключение и показ проверены.")
