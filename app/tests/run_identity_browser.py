"""Проверка заставки и шапки пульта на отдельной базе в Chrome."""

import argparse
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

from run_editor_browser import preview, send


def check(page, shots):
    def shot(name, area):
        if shots:
            area.screenshot(path=shots / f"{name}.png")

    # Удерживаем первый снимок до проверки заставки, не замедляя сам пульт.
    page.add_init_script("""{
        const Socket = WebSocket
        window.WebSocket = class extends Socket {
            constructor(...args) {
                super(...args)
                if (new URL(args[0]).pathname === '/ws') window.feed = this
                this.addEventListener('message', event => {
                    if (location.pathname === '/' && !window.ready) {
                        event.stopImmediatePropagation()
                        window.resume = () => {
                            window.ready = true
                            this.dispatchEvent(new MessageEvent('message', {data: event.data}))
                        }
                    }
                })
            }
        }
    }""")
    initial_plan = page.request.get("/api/state").json()["library"]["plan_id"]
    for width, height in [(1920, 1080), (1980, 1080), (2560, 1440), (3440, 1440), (1366, 768), (760, 800), (390, 844)]:
        send(page.request, "library", operation={"kind": "select_plan", "plan_id": initial_plan})
        page.set_viewport_size({"width": width, "height": height})
        page.goto("/")
        page.wait_for_function("typeof window.resume === 'function'")
        logo = page.get_by_role("img", name="Эфир", exact=True)
        expect(page.locator(".starting")).to_be_visible()
        logo.evaluate("img => img.decode()")
        mark = page.locator(".identity").bounding_box()
        assert mark["width"] == mark["height"] and mark["width"] <= 144
        assert logo.evaluate("img => img.naturalWidth === img.naturalHeight && img.naturalWidth >= 256")
        assert page.get_by_role("status").bounding_box()["y"] >= mark["y"] + mark["height"]
        shot(f"start-{width}", page)
        page.evaluate("window.resume()")
        for mode in ("presentation", "scripture"):
            if mode == "scripture":
                page.goto("/scripture")
            expect(page.locator(".connection")).to_have_text("Сервер подключён")
            expect(page.locator(".starting")).to_have_count(0)
            anchor = page.locator(".identity") if mode == "scripture" else page.locator(".topbar").get_by_role("button", name="Поиск", exact=True)
            expect(anchor).to_be_visible()
            bounds = anchor.bounding_box()
            if mode == "scripture":
                assert abs(bounds["x"] + bounds["width"] / 2 - width / 2) < 1, bounds
            else:
                menu = page.locator(".topbar").get_by_role("button", name="Эфир", exact=True)
                expect(menu).to_be_visible()
                menu_bounds = menu.bounding_box()
                assert menu_bounds["x"] < 24, menu_bounds
                if bounds["y"] >= menu_bounds["y"] + menu_bounds["height"]:
                    assert bounds["x"] < 24, bounds
                else:
                    assert bounds["x"] >= menu_bounds["x"] + menu_bounds["width"], (menu_bounds, bounds)
            assert 0 < bounds["height"] <= 48, bounds
            shot(f"{mode}-{width}", page.locator(".topbar"))
            if mode == "presentation":
                expect(page.locator("#deck-slide-welcome")).to_be_visible()
                send(page.request, "library", operation={"kind": "create_plan", "title": "Пустой план"})
                expect(page.locator(".slide-empty")).to_be_visible()
            page.evaluate("window.feed.close()")
            expect(page.locator(".connection")).to_have_text("Восстанавливаем связь")
            expect(page.locator(".server-state")).to_be_visible()
            if width in (390, 1920):
                shot(f"offline-{mode}-{width}", page)
                expect(page.locator(".connection")).to_have_text("Сервер подключён", timeout=12000)
                expect(page.locator(".server-state")).to_be_hidden()
            expect(anchor).to_be_visible()
            expect(page.locator(".starting")).to_have_count(0)

    icon = page.locator("link[rel=icon]").get_attribute("href")
    icon_data = page.request.get(icon).body()
    assert icon_data.startswith(bytes([0, 0, 1, 0]))
    # Проверяем реальные изображения внутри ICO вплоть до размера панели задач.
    from struct import unpack_from
    sides = []
    for i in range(unpack_from("<H", icon_data, 4)[0]):
        width, height, length, offset = unpack_from("<BB6xII", icon_data, 6+i*16)
        assert width == height
        sides.append(width or 256)
        png = icon_data[offset:offset+length]
        assert unpack_from(">II", png, 16) == (sides[-1], sides[-1])
        assert png[25] == 6  # RGBA
    assert {16, 20, 24, 32, 48, 256}.issubset(sides)
    assert page.request.get("/efir.svg").body() == icon_data
    for output in ("audience", "stage", "obs", "scripture"):
        page.goto("/display/" + output)
        expect(page.locator(".viewer")).to_be_visible()
        expect(page.locator(".identity, .starting")).to_have_count(0)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--dist", type=Path, required=True)
    parser.add_argument("--shots", type=Path)
    args = parser.parse_args()
    with preview(args.dist.resolve()) as address, sync_playwright() as pw:
        browser = pw.chromium.launch(channel="chrome")
        page = browser.new_page(base_url=address)
        errors = []
        page.on("pageerror", lambda error: errors.append(str(error)))
        check(page, args.shots)
        page.context.close()
        browser.close()
        assert not errors, errors
    print("Заставка, шапка, значок и изоляция выходов проверены.")
