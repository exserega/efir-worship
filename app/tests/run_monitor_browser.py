"""Сверка сетки, трёх источников монитора и серверных кадров на независимом стенде."""

import argparse
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

from run_editor_browser import open_editor, prepare, preview, send


def check(page, shots):
    api = page.request
    state = lambda: api.get("/api/state").json()
    live = lambda route: api.get("/api/live/" + route).json()["material"]
    button = lambda name: page.get_by_role("button", name=name, exact=True)
    first = page.locator("#deck-slide-welcome")
    second = page.locator("#deck-slide-prayer")
    caption = page.locator(".monitor-caption")
    trigger = button("Режим и команды показа")
    menu = page.locator(".monitor-controls .dock-menu")

    def option(name):
        if not menu.is_visible():
            trigger.click()
        return menu.get_by_role("button", name=name, exact=True)

    mark = first.locator(".on-output")

    def shot(name):
        if shots:
            shots.mkdir(exist_ok=True, parents=True)
            page.screenshot(path=shots / (name + ".png"))

    def settings(**changes):
        original = state()
        updated = state()["plan"]
        updated[0].update(changes)
        send(api, "save_deck", presentation_id=original["library"]["presentation_id"],
             before=original["plan"], slides=updated)

    page.add_init_script("""{
        const Socket = window.WebSocket
        window.WebSocket = class extends Socket {
            constructor(...args) {
                super(...args)
                if (new URL(args[0]).pathname === '/ws') window.feed = this
            }
        }
    }""")
    prepare(api)
    send(api, "arm", value=False)
    settings(view=dict(destination="stage"))
    send(api, "screen", surface="audience", value=True)
    page.goto("/")
    first.click()
    expect(button("Снять слой «Слайд»")).to_be_enabled()
    option("На выходе").click()
    assert all(live(route) is None for route in ("audience", "stage", "obs"))
    shot("destination")
    expect(mark).to_have_count(0)
    expect(caption).to_contain_text("Только сцена")
    send(api, "screen", surface="stage", value=True)
    expect(mark).to_contain_text("Сцена")
    assert live("stage")["text"] == "Первая строка"
    send(api, "freeze", targets=["stage"], value=True)
    second.click()
    expect(second.locator(".on-output")).to_contain_text("Зал")
    expect(mark).to_contain_text("Сцена")
    send(api, "black", targets=["stage"], value=True)
    expect(mark).to_have_count(0)
    send(api, "black", targets=["stage"], value=False)
    expect(mark).to_contain_text("Сцена")
    send(api, "freeze", targets=["stage"], value=False)
    expect(mark).to_have_count(0)
    send(api, "screen", surface="stage", value=False)
    settings(view=dict(audience="media"))
    first.click()
    expect(second.locator(".on-output")).to_have_count(0)
    expect(mark).to_have_count(0)
    assert live("audience") is None

    send(api, "arm", value=False)
    settings(view=None)
    page.reload()
    open_editor(page)
    hall = page.locator('.editor-outputs [data-surface="audience"] button').first
    hall.click()
    expect(hall).to_have_attribute("aria-pressed", "true")
    button("К показу").click()
    expect(trigger).to_have_text("На выходе")
    expect(caption).to_contain_text("Куплет")
    expect(mark).to_contain_text("Зал")
    shot("addressed")
    monitor = page.locator(".monitor-controls")
    divider = page.get_by_role("separator", name="Ширина панели выхода")
    divider.press("Home")
    expect(divider).to_have_attribute("aria-valuenow", "266")
    assert monitor.evaluate("el => el.scrollWidth <= el.clientWidth")
    if shots:
        monitor.screenshot(path=shots / "compact.png")
    divider.press("Enter")
    for width, height in [(390, 844), (1366, 768), (1920, 1080)]:
        page.set_viewport_size(dict(width=width, height=height))
        monitor.scroll_into_view_if_needed()
        assert monitor.evaluate("el => el.scrollWidth <= el.clientWidth")
        page.evaluate("window.feed.close()")
        expect(caption).to_contain_text("Нет связи")
        expect(page.locator(".server-state")).to_contain_text("Нет связи")
        expect(mark).to_have_count(0)
        expect(menu.get_by_label("Затемнить", exact=True)).to_be_disabled()
        expect(menu.get_by_label("Снять до логотипа", exact=True)).to_be_disabled()
        expect(mark).to_have_count(1)
        expect(caption).to_contain_text("Куплет")
        if shots:
            monitor.screenshot(path=shots / f"restored-{width}.png")
    control_height = monitor.bounding_box()["height"]
    button("Снять в зале").click()
    expect(mark).to_have_count(0)
    assert monitor.bounding_box()["height"] == control_height
    assert live("audience") is None and state()["program"]["base"] is None

    first.click()
    expect(mark).to_contain_text("Зал")
    button("Подготовить следующий слайд").click()
    expect(trigger).to_have_text("Предпросмотр")
    expect(caption).to_contain_text("Припев")
    before = state()["revision"]
    option("Подготовка").click()
    expect(caption).to_contain_text("Припев")
    option("Программа").click()
    expect(caption).to_contain_text("Куплет")
    option("На выходе").click()
    expect(caption).to_contain_text("Куплет")
    assert state()["revision"] == before
    shot("program")
    option("Затемнить").click()
    expect(mark).to_have_count(0)
    expect(caption).to_contain_text("Затемнение")
    button("Снять затемнение").click()
    expect(mark).to_be_visible()

    settings(actions=dict(delay=5))
    send(api, "publish", slide_id="welcome", targets="program")
    open_editor(page)
    expect(page.locator(".studio-editor .stop-advance")).to_be_visible()
    shot("timer")
    page.locator(".studio-editor").get_by_role("button", name="Остановить автопереход и снять слайд в зале").click()
    expect(hall).to_have_attribute("aria-pressed", "false")
    assert not state().get("advance_ms")
    assert live("audience") is None and state()["program"]["base_id"] == "welcome"
    button("К показу").click()
    expect(trigger).to_have_text("На выходе")
    expect(caption).to_contain_text("Выход пуст")
    send(api, "clear_slide", targets="program")
    page.evaluate("""localStorage.setItem("efir-output-name-audience", "Экран большого зала")""")
    page.reload()
    first.click()
    expect(mark).to_contain_text("Экран большого зала")
    option("На выходе").click()
    expect(button("Остановить автопереход и снять слайд в зале")).to_be_visible()
    assert monitor.evaluate("el => el.scrollWidth <= el.clientWidth")
    shot("long-name")
    page.locator(".deck-footer .stop-advance").click()
    expect(page.locator(".stop-advance")).to_have_count(0)
    expect(button("Снять в зале")).to_be_visible()
    button("Подготовить следующий слайд").press("Enter")
    button("Показать №2").press("Enter")
    expect(second.locator(".on-output")).to_contain_text("Экран большого зала")
    assert live("audience")["text"] == "Не заменять"
    option("Удержать").press("Enter")
    expect(option("Удержать")).to_have_attribute("aria-pressed", "true")
    option("На выходе").click()
    expect(caption).to_contain_text("Удержание")
    expect(button("Снять в зале")).to_have_count(0)

    clear = option("Снять до логотипа")
    expect(option("Снять до логотипа")).to_have_attribute("title", "Логотип не выбран — экраны станут пустыми · L")
    with page.expect_response(lambda response: response.url.endswith("/api/commands")) as result:
        clear.click()
    assert result.value.ok and result.value.request.post_data_json["action"] == "clear_to_logo"
    assert live("audience")["text"] == "Не заменять"
    send(api, "freeze", targets=["audience", "stage", "obs"], value=False)
    assert live("audience") is None

    from test_media import PNG

    logo = api.post("/api/media", params={"filename": "Логотип.png", "scope": "visual"}, data=PNG)
    assert logo.ok, logo.text()
    logo_id = logo.json()["id"]
    send(api, "save_preferences", preferences={**state()["preferences"], "logo_asset_id": logo_id})
    expect(option("Снять до логотипа")).to_have_attribute("title", "Снять всё и показать логотип · L")
    page.keyboard.press("Escape")
    expect(trigger).to_be_focused()
    before = state()["revision"]
    with page.expect_response(lambda response: response.url.endswith("/api/commands")) as result:
        page.keyboard.press("KeyL")
    assert result.value.ok and result.value.request.post_data_json["action"] == "clear_to_logo"
    assert state()["revision"] == before + 1
    assert state()["outputs"]["audience"]["media"]["asset"]["id"] == logo_id
    shot("logo")

    # Слайд, у которого клавиша L была назначена до запрета новых назначений,
    # сохраняет приоритет над «Снять до логотипа» — старое поведение не ломается.
    settings(hotkey="L")
    first_slide = state()["plan"][0]
    expect(option("Снять до логотипа")).to_have_attribute("title", "Клавиша L занята слайдом «" + first_slide["title"] + "» · L")
    page.locator("#find-slide").fill("Логотип")
    before = state()["revision"]
    page.keyboard.press("KeyL")
    assert state()["revision"] == before
    page.locator("#find-slide").fill("")
    trigger.focus()
    with page.expect_response(lambda response: response.url.endswith("/api/commands")) as result:
        page.keyboard.press("KeyL")
    assert result.value.ok and result.value.request.post_data_json["action"] == "publish"
    assert result.value.request.post_data_json["slide_id"] == first_slide["id"]
    assert state()["revision"] == before + 1

    # Сняв клавишу у слайда, снова получаем логотип по L.
    settings(hotkey="")
    expect(option("Снять до логотипа")).to_have_attribute("title", "Снять всё и показать логотип · L")
    page.keyboard.press("Escape")
    expect(trigger).to_be_focused()
    before = state()["revision"]
    with page.expect_response(lambda response: response.url.endswith("/api/commands")) as result:
        page.keyboard.press("KeyL")
    assert result.value.ok and result.value.request.post_data_json["action"] == "clear_to_logo"
    assert state()["revision"] == before + 1

    settings(hotkey="A")
    expect(first.locator("kbd")).to_have_text("A")
    with page.expect_response(lambda response: response.url.endswith("/api/commands")) as result:
        page.keyboard.press("KeyA")
    assert result.value.ok and result.value.request.post_data_json["action"] == "publish"
    # Следующее окно проверяет первый запуск с новыми настройками.
    page.evaluate("localStorage.removeItem('efir-startup-applied')")
    page.goto("about:blank")


def check_startup(page):
    api = page.request
    disarmed = send(api, "arm", value=False)
    assert not disarmed["armed"] and disarmed["outputs"]["audience"]["enabled"]
    send(api, "save_preferences", preferences={**disarmed["preferences"], "startup_audience": True,
         "startup_stage": True, "startup_service": True})
    requests = []
    pending_feed = []

    def connect(feed):
        if pending_feed:
            feed.connect_to_server()
        else:
            pending_feed.append(feed)

    session = page.context.new_page()
    session.route_web_socket("**/ws", connect)
    session.on("request", lambda request: requests.append(request.post_data_json)
               if request.url.endswith("/api/commands") else None)
    session.goto("/")
    expect(session.locator(".starting")).to_be_visible()
    assert pending_feed and not requests
    pending_feed[0].close()
    expect(session.get_by_role("button", name="Служение", exact=True)).to_be_visible()
    expected = [("screen", "audience", True), ("screen", "stage", True)]
    assert [(cmd["action"], cmd["surface"], cmd["value"]) for cmd in requests] == expected
    assert requests[1]["revision"] == requests[0]["revision"] + 1
    current = api.get("/api/state").json()
    assert current["armed"] and all(current["outputs"][target]["enabled"] for target in ("audience", "stage"))
    assert not current["outputs"]["obs"]["enabled"]

    off = send(api, "screen", surface="audience", value=False)
    session.reload()
    expect(session.get_by_role("button", name="Служение", exact=True)).to_be_visible()
    assert api.get("/api/state").json()["revision"] == off["revision"]
    assert len(requests) == 2
    session.close()

    other = page.context.new_page()
    other.on("request", lambda request: requests.append(request.post_data_json)
             if request.url.endswith("/api/commands") else None)
    other.goto("/")
    expect(other.get_by_role("button", name="Панели", exact=True)).to_be_visible()
    assert api.get("/api/state").json()["revision"] == off["revision"]
    assert len(requests) == 2
    other.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--dist", type=Path, required=True)
    parser.add_argument("--shots", type=Path)
    args = parser.parse_args()
    with preview(args.dist.resolve()) as url, sync_playwright() as pw:
        browser = pw.chromium.launch(channel="chrome")
        context = browser.new_context(base_url=url, viewport=dict(width=1920, height=1080), reduced_motion="reduce")
        page = context.new_page()
        errors = []
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.set_default_timeout(5000)
        try:
            check(page, args.shots)
            check_startup(page)
            assert not errors, errors
        finally:
            page.context.close()
            browser.close()
    print("Монитор, остановка автоперехода, снятие до логотипа и параметры запуска проверены.")
