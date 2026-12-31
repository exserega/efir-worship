"""Изолированная проверка вкладок «Сцена», «Таймеры» и очистки программы."""

import argparse
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

from run_editor_browser import preview, send


def check(page, shots):
    api = page.request
    page.add_init_script("""{
        const Socket = window.WebSocket
        window.WebSocket = class extends Socket {
            constructor(...args) {
                super(...args)
                if (new URL(args[0]).pathname === '/ws') window.feed = this
            }
        }
    }""")
    page.goto("/")
    dock = page.locator(".output-dock")
    tabs = dock.locator(".dock-tabs")

    def button(name):
        return dock.get_by_role("button", name=name, exact=True)

    def shot(name):
        if shots:
            dock.screenshot(path=shots / (name + ".png"))

    tabs.get_by_title("Таймеры", exact=True).click()
    button("Добавить таймер").click()
    page.get_by_label("Название таймера").fill("Служение")
    button("Добавить таймер").click()
    button("Изменить таймер «Служение»").click()
    page.get_by_label("Название таймера").fill("Молитва")
    page.get_by_label("Длительность, сек").fill("50")
    button("Сохранить").click()
    expect(dock.locator(".show-timer output")).to_have_text("0:50")
    button("Изменить таймер «Молитва»").click()
    dock.locator(".timer-fields select").select_option("clock")
    page.get_by_label("До времени суток").fill("00:00:00")
    shot("timer")
    button("Сохранить").click()
    expect(dock.locator(".show-timer output")).to_have_text("До 00:00")
    assert len(api.get("/api/state").json()["timers"]) == 1
    button("Зал").click()
    expect(dock.locator(".timer-destinations button").first).to_have_attribute("aria-pressed", "true")
    expect(button("Снять все слои")).to_have_count(0)
    send(api, "publish", targets="program", slide_id="verse-1")
    send(api, "screen", surface="audience", value=True)
    expected = api.get("/api/live/audience").json()
    page.get_by_role("button", name="Ещё инструменты").click()
    tabs.get_by_title("Сцена", exact=True).click()
    panel = dock.locator(".stage-panel")
    row = button("Основная сцена")
    expect(row).to_have_attribute("aria-expanded", "false")
    expect(panel.locator("select:visible,textarea:visible")).to_have_count(0)
    expect(panel.locator(".stage-mini")).to_be_visible()
    shot("list")
    before = api.get("/api/state").json()["revision"]
    row.click()
    expect(row).to_have_attribute("aria-expanded", "true")
    assert api.get("/api/state").json()["revision"] == before
    button("Включить сцену").click()
    stage = page.context.new_page()
    stage.goto("/display/stage")
    mode = page.get_by_label("Макет сцены")
    mode.select_option("lyrics")
    page.get_by_label("Таймер сцены").select_option("follow")
    expect(stage.locator(".stage-lyrics p")).to_have_count(2)
    expect(stage.locator(".output-countdown")).to_have_text("00:00")
    current, upcoming = stage.locator(".stage-lyrics p").evaluate_all(
        "(lines) => lines.map(line => parseFloat(getComputedStyle(line).fontSize))"
    )
    assert current > upcoming > 0
    expect(dock.locator(".live-screen .stage-lyrics p")).to_have_count(2)
    shot("stage")
    if shots:
        stage.screenshot(path=shots / "lyrics.png")
    mode.select_option("slides")
    expect(stage.locator(".surface-audience")).to_have_count(1)
    expect(stage.locator(".stage-next")).to_have_count(0)
    mode.select_option("timer")
    expect(stage.locator(".timer-stage .output-countdown")).to_have_count(1)
    expect(stage.locator(".surface-content")).to_have_count(0)
    actual = api.get("/api/live/audience").json()
    assert actual == {**expected, "revision": actual["revision"]}
    button("Снять все слои").click()
    expect(stage.locator(".output-countdown")).to_have_count(0)
    expect(button("Снять все слои")).to_have_count(0)
    expect(dock.locator(".empty-screen")).to_be_visible()
    assert api.get("/api/live/audience").json()["material"] is None
    for width in (1366, 390):
        page.set_viewport_size({"width": width, "height": 840})
        expect(mode).to_be_visible()
        assert dock.locator(".stage-panel").evaluate("(el) => el.scrollWidth <= el.clientWidth + 1")
        shot("empty-" + str(width))
        page.evaluate("window.feed.close()")
        expect(mode).to_be_disabled()
        expect(mode).to_be_enabled()
    row.click()
    panel.get_by_title("Общая подсказка для сцен").click()
    panel.get_by_label("Общая подсказка для сцен").fill("Начало")
    button("Показать на сцене").click()
    expect(stage.locator(".stage-note")).to_have_text("Начало")
    panel.get_by_role("button", name="Снять", exact=True).click()
    expect(stage.locator(".stage-note")).to_have_count(0)
    stage.goto("about:blank")
    stage.close()
    page.goto("about:blank")


def check_displays(page, shots):
    """Схема Windows с отрицательными координатами. Настоящие окна не открываются."""
    page.set_viewport_size({"width": 2560, "height": 1380})
    page.add_init_script("""{
        const host = window.chrome.webview = new EventTarget()
        window.sent = []
        const devices = [
            { device:'left', label:'Монитор 1 · 1920×1080', route:'/display/audience',
              x:-1920, y:180, width:1920, height:1080 },
            { device:'right', label:'Монитор 2 · 2560×1440 · основной', route:null,
              x:0, y:0, width:2560, height:1440 },
        ]
        host.postMessage = message => {
            if (message.startsWith('header:') || message.startsWith('show-keys:')) return
            if (message !== 'stage-monitor') {
                window.sent.push(message)
                if (message === 'stage-target::right') devices[1].route = '/display/stage'
            }
            const labels = devices[1].route ? { '/display/stage':devices[1].label } : {}
            host.dispatchEvent(new MessageEvent('message', {data:{type:'stage-monitor', devices, labels}}))
        }
    }""")
    page.goto("/")
    page.get_by_role("button", name="Ещё инструменты").click()
    page.locator(".dock-tabs").get_by_title("Сцена", exact=True).click()
    panel = page.locator(".stage-panel")
    panel.evaluate("el => { el.style.width = '500px'; el.parentElement.style.width = '500px' }")
    add = panel.get_by_title("Добавить экран сцены")
    if shots:
        panel.screenshot(path=shots / "compact.png")
    add.click()
    devices = panel.locator(".stage-devices")
    expect(devices.get_by_role("button", name="Монитор 1")).to_be_disabled()
    expect(devices.locator("svg rect")).to_have_count(4)
    if shots:
        panel.screenshot(path=shots / "monitors.png")
    devices.get_by_role("button", name="Монитор 2").click()
    sent = page.evaluate("window.sent")
    assert sent == ["service-mode:off", "stage-target::right"], sent
    add.click()
    panel.get_by_label("Название экрана").fill("Хор")
    panel.get_by_text("Создать экран", exact=True).click()
    expect(devices.get_by_role("button", name="Монитор 2")).to_be_disabled()
    screen = page.request.get("/api/state").json()["stages"][0]
    assert not screen["output"]["enabled"]
    panel.get_by_role("button", name="Переименовать экран").click()
    panel.get_by_label("Название экрана").fill("Ведущий")
    panel.get_by_text("Сохранить", exact=True).click()
    expect(panel.get_by_role("button", name="Ведущий", exact=True)).to_be_visible()
    page.once("dialog", lambda dialog: dialog.accept())
    panel.get_by_title("Удалить экран").click()
    expect(panel.locator(".stage-row")).to_have_count(1)
    assert page.evaluate("window.sent")[-1] == "stage-removed:" + screen["id"]
    page.goto("about:blank")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--dist", type=Path, required=True)
    parser.add_argument("--shots", type=Path)
    args = parser.parse_args()
    with preview(args.dist.resolve()) as address, sync_playwright() as pw:
        browser = pw.chromium.launch(channel="chrome")
        context = browser.new_context(base_url=address, viewport={"width": 1920, "height": 1080})
        page = context.new_page()
        page.set_default_timeout(5000)
        errors = []
        context.on("weberror", lambda event: errors.append(str(event.error)))
        check(page, args.shots)
        check_displays(context.new_page(), args.shots)
        context.close()
        assert not errors, errors
        browser.close()
    print("OK")
