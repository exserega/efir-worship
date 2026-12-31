"""Список мест в центральном поиске. Только временный сервер и тестовые переводы."""
import argparse
from pathlib import Path

from playwright.sync_api import expect, sync_playwright
from run_editor_browser import prepare, preview


MESSAGE = ("Места на воскресенье:\n1. Ин 3:16\n2) Рим 8:28-30\n3. Незн 1:2\n"
           + "Пояснение к проповеди. " * 7 + "\n4. Пс 22\n5. Ин 3:17")


def paste(field, text):
    field.focus()
    field.evaluate("""(el, text) => {
        const data = new DataTransfer()
        data.setData('text/plain', text)
        el.dispatchEvent(new ClipboardEvent('paste', {clipboardData:data, bubbles:true, cancelable:true}))
    }""", text)


def open_search(page):
    page.goto("/")
    page.get_by_title("Открыть Библию (Ctrl+K)").click()
    return page.locator(".bible-workspace")


def close_desk(page):
    page.wait_for_load_state("networkidle")
    page.goto("about:blank")
    page.close()


def load(api):
    for name in ("Первый", "Второй"):
        verses = [dict(reference=ref, text=name + " " + ref + " · " + "Радость и мир. " * 9)
                  for ref in ("Иоанна 3:16", "Псалом 22:1", "Римлянам 8:28", "Римлянам 8:29", "Римлянам 8:30")]
        if name == "Первый":
            verses.append(dict(reference="Иоанна 3:17", text="Без пары"))
        assert api.post("/api/bible/import", data=dict(translation=name, verses=verses)).ok
    prepare(api)


def check(page, shots, width, baseline):
    api = page.request
    before = api.get("/api/state").json()
    original = before["library"]["items"]
    desk = open_search(page)
    field = desk.locator(".search-form input")
    desk.get_by_label("Перевод главы").select_option("Первый")
    desk.get_by_label("Второй перевод", exact=True).select_option("Второй")
    panel = desk.locator(".bw-results")
    calls = []
    page.on("request", lambda req: calls.append(req) if req.url.endswith("/api/bible/references") else None)
    field.fill("Ин 3:16")
    expect(panel.locator(".verse-result")).to_have_count(1)
    field.fill("радость")
    expect(panel.locator(".verse-result").first).to_be_visible()
    assert not calls
    field.fill("Ин 3:16; Рим 8:28-30")
    if baseline:
        expect(panel).to_contain_text("Отрывок доступен")
        page.screenshot(path=shots / f"before-{width}.png")
        return
    expect(panel.locator(".verse-list-row")).to_have_count(2)
    page.screenshot(path=shots / f"typed-{width}.png")
    panel.locator(".verse-list-place").first.click()
    expect(desk.locator(".bw-actions")).to_contain_text("Иоанна 3:16")
    assert api.get("/api/state").json()["program"] == before["program"]

    page.route("**/api/bible/references", lambda route: route.abort(), times=1)
    paste(field, MESSAGE)
    expect(panel).to_contain_text("Нет связи")
    field.press("Enter")
    expect(panel.locator(".verse-list-row")).to_have_count(5)
    assert calls[-1].post_data_json["text"] == MESSAGE
    assert len(field.input_value()) <= 180
    expect(panel).to_contain_text("Не распознано")
    expect(panel).to_contain_text("Нет пары во втором переводе")
    expect(panel).to_contain_text("Не найдено: 2")
    expect(panel).to_contain_text("Добавить в план · 3")
    expect(panel.locator(".verse-list-actions button")).to_be_in_viewport(ratio=1)
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    assert panel.evaluate("el => el.scrollWidth <= el.clientWidth + 1")
    page.screenshot(path=shots / f"list-{width}.png")
    panel.get_by_label("Убрать из списка").nth(3).click()
    expect(panel).to_contain_text("Добавить в план · 2")
    expect(field).to_be_focused()
    page.route("**/api/commands", lambda route: route.abort(), times=1)
    field.press("Enter")
    expect(panel.get_by_role("alert")).to_be_visible()
    expect(panel.locator(".verse-list-actions button")).to_be_in_viewport(ratio=1)
    expect(panel.locator(".verse-list-row")).to_have_count(4)
    page.screenshot(path=shots / f"retry-{width}.png")
    field.press("Enter")
    expect(panel).to_be_hidden()
    expect(field).to_have_value("")
    expect(desk).to_contain_text("Добавлено в план: 2")
    after = api.get("/api/state").json()
    items = after["library"]["items"]
    assert items[:-2] == original
    titles = {p["id"]: p["title"] for p in after["library"]["presentations"]}
    assert [titles[i["presentation_id"]] for i in items[-2:]] == ["Иоанна 3:16", "Римлянам 8:28–30"]
    for key in ("program", "outputs", "plan"):
        assert after[key] == before[key]
    page.screenshot(path=shots / f"added-{width}.png")
    with page.expect_response("**/api/commands") as undo:
        page.keyboard.press("Control+z")
    assert undo.value.ok
    state = api.get("/api/state").json()
    assert state["library"]["items"] == original
    assert state["program"] == before["program"]


def check_service(page):
    page.add_init_script("if (location.protocol === 'http:') sessionStorage.setItem('efir-service-mode','on')")
    desk = open_search(page)
    desk.get_by_label("Перевод главы").select_option("Первый")
    field = desk.locator(".search-form input")
    field.fill("Ин 3:16,17")
    desk.get_by_role("button", name="Добавить в план · 2").click()
    expect(desk).to_contain_text("Добавлено в план: 2")
    assert len(page.request.get("/api/state").json()["library"]["items"]) == 3


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--dist", type=Path, required=True)
    parser.add_argument("--shots", type=Path, required=True)
    parser.add_argument("--baseline", action="store_true")
    args = parser.parse_args()
    args.shots.mkdir(parents=True, exist_ok=True)
    with preview(args.dist.resolve()) as url, sync_playwright() as pw:
        browser = pw.chromium.launch(channel="chrome", args=["--mute-audio"])
        errors = []
        for width, height in ((1920, 1080), (390, 844)):
            page = browser.new_page(base_url=url, viewport=dict(width=width, height=height), reduced_motion="reduce")
            page.set_default_timeout(5000)
            page.on("pageerror", lambda error: errors.append(str(error)))
            expect(open_search(page)).to_contain_text("Нет переводов")
            close_desk(page)
        api = pw.request.new_context(base_url=url)
        load(api)
        api.dispose()
        for width, height in ((1920, 1080), (390, 844), (1366, 768), (2560, 1440), (3440, 1440)):
            page = browser.new_page(base_url=url, viewport=dict(width=width, height=height), reduced_motion="reduce")
            page.set_default_timeout(5000)
            page.on("pageerror", lambda error: errors.append(str(error)))
            try:
                check(page, args.shots, width, args.baseline)
            finally:
                page.screenshot(path=args.shots / f"last-{width}.png")
                close_desk(page)
        if not args.baseline:
            page = browser.new_page(base_url=url, viewport=dict(width=1920, height=1080))
            page.set_default_timeout(5000)
            page.on("pageerror", lambda error: errors.append(str(error)))
            check_service(page)
            close_desk(page)
        browser.close()
        assert not errors, errors
        print("Проверка списка мест завершена.")
