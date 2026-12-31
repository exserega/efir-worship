"""Сбои во время службы: ошибка отрисовки, удалённый материал, снятый слайд, новое окно пульта, вставка из Word."""
import argparse
import json
from pathlib import Path
import re
from uuid import uuid4

from playwright.sync_api import expect, sync_playwright
from run_editor_browser import open_editor, prepare, preview, send


def broken_socket(page, path, spoil):
    """Один испорченный кадр вместо сервера. Возвращает функцию, которая его отправляет."""
    held = {}

    def connect(socket):
        server = socket.connect_to_server()

        def back(message):
            held.update(socket=socket, last=json.loads(message))
            socket.send(message)
        server.on_message(back)

    page.route_web_socket(re.compile(re.escape(path) + "$"), connect)

    def send_broken():
        value = held["last"]
        value["revision"] += 1
        spoil(value)
        held["socket"].send(json.dumps(value))
    return send_broken


def both_sizes(page, shots, name):
    size = page.viewport_size
    page.screenshot(path=shots / (name + ".png"))
    page.set_viewport_size(dict(width=1100, height=720))
    page.screenshot(path=shots / (name + "-narrow.png"))
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth + 1")
    page.set_viewport_size(size)


def open_macros(page):
    page.get_by_role("button", name="Ещё инструменты").click()
    page.get_by_role("button", name="Макросы", exact=True).click()


def check_hall(context, shots):
    page = context.new_page()
    # Объект вместо текста React отрисовать не может.
    spoil = broken_socket(page, "/ws/audience", lambda frame: frame["material"].update(text={"broken": True}, style=None))
    page.goto("/display/audience")
    text = page.locator(".viewer")
    expect(text).to_contain_text("Первая строка")
    spoil()
    expect(text).not_to_contain_text("Первая строка")
    assert "ошиб" not in page.locator("body").inner_text().lower()
    page.screenshot(path=shots / "hall-broken.png")
    # Нового кадра нет: страница сама открывается заново и возвращает картинку.
    expect(text).to_contain_text("Первая строка", timeout=6000)
    spoil()
    expect(text).not_to_contain_text("Первая строка")
    send(context.request, "publish", targets="program", slide_id="prayer")
    send(context.request, "publish", targets="program", slide_id="welcome")
    expect(text).to_contain_text("Первая строка", timeout=1500)
    page.close()


def check_panel(context, shots):
    page = context.new_page()
    spoil = broken_socket(page, "/ws", lambda state: state.update(macros=[{"id": "1", "name": {"broken": True}, "layers": []}]))
    page.goto("/")
    expect(page.locator("#deck-slide-welcome")).to_be_visible()
    open_macros(page)
    expect(page.get_by_role("heading", name="Макросы службы")).to_be_visible()
    spoil()
    failure = page.locator(".panel-failure")
    expect(failure).to_have_count(1)
    expect(failure).to_contain_text("Показ продолжается")
    expect(page.locator("#deck-slide-welcome")).to_be_visible()
    expect(page.locator(".show-next")).to_be_visible()
    both_sizes(page, shots, "panel-broken")
    send(context.request, "publish", targets="program", slide_id="prayer")
    send(context.request, "publish", targets="program", slide_id="welcome")
    expect(failure).to_have_count(0)
    page.close()


def check_missing(context, shots):
    page, api = context.new_page(), context.request
    macro = str(uuid4())
    send(api, "save_macro", macro=dict(id=macro, name="Чистка", layers=["message"]))
    state = api.get("/api/state").json()
    slides = [{**s, "actions": dict(macro=macro)} if s["id"] in ("prayer", "verse-1") else s for s in state["plan"]]
    send(api, "save_deck", presentation_id=state["library"]["presentation_id"], before=state["plan"], slides=slides)
    page.goto("/")
    open_macros(page)
    questions = []
    page.once("dialog", lambda d: (questions.append(d.message), d.accept()))
    page.get_by_role("button", name="Удалить Чистка").click()
    tile = page.locator("#deck-slide-prayer")
    expect(tile).to_contain_text("Макрос")
    expect(tile.get_by_label("Макрос удалён")).to_be_visible()
    assert re.search(r"» 2, 3\. Слайды останутся", questions[0]), questions
    tile.click()
    expect(page.locator(".deck-panel")).to_contain_text("не найдено: макрос")
    assert api.get("/api/state").json()["program"]["base_id"] == "prayer"
    both_sizes(page, shots, "missing-action")
    page.close()


def check_cleared(context, shots):
    page, api = context.new_page(), context.request
    send(api, "publish", targets="program", slide_id="welcome")
    page.goto("/")
    page.locator("#deck-slide-welcome").click()
    expect(page.locator(".show-next")).to_contain_text("Не заменять")
    expect(page.locator(".show-next")).to_be_enabled()
    page.screenshot(path=shots / "cleared.png")
    page.keyboard.press("Space")
    expect(page.locator("#deck-slide-prayer")).to_have_attribute("aria-current", "true")
    page.close()


def check_settings(browser, host, shots):
    first = browser.new_context(base_url=host, viewport=dict(width=1440, height=900))
    page = first.new_page()
    page.goto("/")
    expect(page.locator("#deck-slide-welcome")).to_be_visible()
    page.evaluate("localStorage.setItem('efir-slide-layout','lines');"
                  "localStorage.setItem('efir.phrases.v1.x','черновик')")

    def saved():
        return first.request.get("/api/desk-settings").json()["values"]
    for _ in range(40):
        if saved().get("efir-slide-layout") == "lines":
            break
        page.wait_for_timeout(200)
    assert saved().get("efir-slide-layout") == "lines" and "efir.phrases.v1.x" not in saved(), saved()
    first.close()
    # Новый профиль окна получает прежний вид сетки.
    second = browser.new_context(base_url=host, viewport=dict(width=1440, height=900))
    page = second.new_page()
    page.goto("/")
    expect(page.locator(".slide-deck.deck-lines").first).to_be_visible()
    page.get_by_role("button", name="Эфир", exact=True).click()
    page.get_by_role("menuitem", name="Настройки…").click()
    row = page.locator("[data-setting='data.desk']")
    row.scroll_into_view_if_needed()
    expect(row.get_by_role("button", name="Вернуть")).to_be_enabled()
    page.screenshot(path=shots / "settings.png")
    second.close()


def check_paste(context, shots):
    page = context.new_page()
    page.goto("/")
    open_editor(page)
    page.locator(".editor-rail").get_by_role("button", name="Текст", exact=True).click()
    field = page.locator("textarea[data-lyrics='welcome'][data-part='0']")
    field.click()
    field.press("Control+a")
    page.evaluate("navigator.clipboard.writeText('Раз\\u000bдва\\u200b')")
    field.press("Control+v")
    expect(field).to_have_value("Раз\nдва")
    page.screenshot(path=shots / "paste.png")
    page.close()


def check_kazakh(context, shots):
    page, api = context.new_page(), context.request
    slide = next(s for s in api.get("/api/state").json()["plan"] if s["id"] == "prayer")
    composition = slide["style"]["composition"]
    composition["primary"]["font"] = "Russo One"
    material = dict(title=slide["title"], kind="song", text="Сен жақынсың", style=dict(composition=composition))
    send(api, "edit", slide_id="prayer", section="Припев", material=material)
    page.goto("/")
    open_editor(page)
    editor = page.locator(".studio-editor")
    editor.get_by_role("button", name="Проверка", exact=True).click()
    panel = editor.get_by_role("region", name="Проверка песни")
    expect(panel).to_contain_text("В шрифте нет казахских букв")
    page.screenshot(path=shots / "kazakh.png")
    page.close()


def main():
    options = argparse.ArgumentParser()
    options.add_argument("--dist", type=Path, required=True)
    options.add_argument("--shots", type=Path, required=True)
    given = options.parse_args()
    given.shots.mkdir(parents=True, exist_ok=True)
    with preview(given.dist.resolve()) as host, sync_playwright() as playwright:
        browser = playwright.chromium.launch(channel="chrome")
        context = browser.new_context(base_url=host, viewport=dict(width=1600, height=900),
                                      permissions=["clipboard-read", "clipboard-write"])
        context.set_default_timeout(8000)
        prepare(context.request)
        for check in (check_hall, check_panel, check_missing, check_cleared, check_kazakh, check_paste):
            check(context, given.shots)
            print(check.__name__, "ok", flush=True)
        check_settings(browser, host, given.shots)
        print("check_settings ok")
        browser.close()


if __name__ == "__main__":
    main()
