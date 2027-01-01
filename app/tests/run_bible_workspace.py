"""Оглавление, ручной поиск, сохранение и показ в изолированном пульте."""
import argparse
from pathlib import Path

from playwright.sync_api import expect, sync_playwright
from run_editor_browser import prepare, preview, send


def check(page, shots):
    api = page.request

    def state():
        return api.get("/api/state").json()

    page.add_init_script("""{
      const Native = WebSocket
      window.WebSocket = class extends Native {
        constructor(...args) {
          super(...args)
          if (new URL(args[0]).pathname === "/ws") window.feed = this
        }
      }
    }""")
    page.goto("/")
    desk = page.locator(".bible-workspace")
    page.get_by_title("Открыть Библию (Ctrl+K)").click()
    expect(desk).to_contain_text("Нет переводов")
    for name in ["Первый", "Второй"]:
        verses = [dict(reference=f"Иоанна 3:{n}", text=name + " " + ("Длинный текст для проверки. " * 24 if n == 18
                  else f"Радость, и мир! Стих {n}")) for n in range(14, 20 if name == "Первый" else 19)]
        verses.append(dict(reference="Бытие 1:1", text="Начало"))
        assert api.post("/api/bible/import", data=dict(translation=name, verses=verses)).ok
    english = [dict(reference=ref, text="English sample " + ref) for ref in ("John 3:1", "Romans 8:28")]
    assert api.post("/api/bible/import", data=dict(translation="English", verses=english)).ok
    prepare(api)
    before = state()
    page.reload()
    page.get_by_title("Открыть Библию (Ctrl+K)").click()
    expect(page.locator(".catalog-rail")).to_be_visible()
    expect(desk.locator(".search-form input")).to_be_focused()

    def click(text):
        desk.get_by_text(text, exact=True).first.click()

    version = desk.get_by_label("Перевод главы")
    version.select_option("Первый")
    expect(desk.locator(".bw-tile").first).to_contain_text("Начало")
    desk.locator(".bw-tile").first.click(button="right")
    expect(desk.locator(".bw-tile[aria-pressed=true]")).to_have_count(1)
    version.select_option("English")
    expect(desk.locator(".bw-tile").first).to_contain_text("English sample")
    expect(desk.locator(".bw-tile[aria-pressed=true]")).to_have_count(0)
    field = desk.locator(".search-form input")
    field.fill("Jn 3:1 and Rom 8:28")
    expect(desk.locator(".verse-list-place strong")).to_have_text(["John 3:1", "Romans 8:28"])
    field.press("Escape")
    version.select_option("Первый")
    expect(desk.locator(".bw-tile").first).to_contain_text("Начало")
    assert state()["program"] == before["program"]

    page.route("**/api/bible/search?*", lambda route: route.abort(), times=1)
    field.fill("мир")
    expect(desk).to_contain_text("Нет связи с сервером")
    field.press("Escape")
    desk.get_by_label("Перевод главы").select_option("Первый")
    picker = desk.get_by_label("Выбрать книгу")
    popup = desk.locator(".bw-pop")
    expect(popup).to_be_hidden()
    expect(desk.locator(".bw-tile")).to_have_count(1)
    picker.click()
    expect(popup).to_be_visible()
    assert popup.bounding_box()["width"] <= 380
    click("Список")
    expect(desk.locator(".bw-contents")).to_contain_text("Иоанна")
    click("Сетка")
    click("Ин")
    click("3")
    click("16")
    expect(desk.locator(".bw-tile")).to_have_count(6)
    expect(popup).to_be_hidden()
    expect(desk.locator(".bw-actions")).to_contain_text("3:16")
    picker.click()
    click("Быт")
    page.keyboard.press("Escape")
    expect(popup).to_be_hidden()
    expect(desk.locator(".bw-actions")).to_contain_text("3:16")
    desk.get_by_label("Поиск по книгам").fill("Бы")
    expect(popup.locator(".bw-contents button")).to_have_count(1)
    field.click()
    expect(popup).to_be_hidden()
    expect(desk.locator(".bw-actions")).to_contain_text("3:16")
    assert state()["program"] == before["program"]
    expect(desk.get_by_label("Размер слайдов стихов")).to_have_value("420")
    initial = desk.locator(".bw-tile").first.bounding_box()["width"]
    desk.get_by_label("Уменьшить слайды").click()
    assert desk.locator(".bw-tile").first.bounding_box()["width"] < initial
    desk.get_by_label("Увеличить слайды").click()
    assert desk.locator(".bw-tile").first.bounding_box()["width"] >= initial - 1
    controls = [(desk.get_by_label("Размер слайдов стихов"), "160", "800"),
                (page.get_by_label("Размер миниатюр медиа"), "100", "260")]
    for slider, low, high in controls:
        if not slider.is_visible():
            page.get_by_role("button", name="Развернуть медиатеку", exact=True).click()
        assert slider.evaluate("el => getComputedStyle(el).padding") == "0px"
        rect = slider.bounding_box()
        for offset, expected in [(1, low), (rect["width"] - 1, high)]:
            rect = slider.bounding_box()
            page.mouse.click(rect["x"] + offset, rect["y"] + rect["height"]/2)
            expect(slider).to_have_value(expected)
    click("Чтение")
    expect(desk.locator(".bw-tile").first).to_contain_text("Радость")
    parallel = desk.get_by_label("Второй перевод", exact=True)
    remove = desk.get_by_role("button", name="Убрать второй перевод")
    expect(remove).to_have_count(0)
    expect(parallel.locator("option:checked")).to_have_text("+ Второй перевод")
    parallel.select_option("Второй")
    expect(desk.locator(".bw-tile").first).to_contain_text("Второй")
    desk.locator(".bw-versions").screenshot(path=shots / "versions.png")
    expect(remove).to_be_enabled()
    expect(parallel.locator("option").first).to_have_text("Без второго перевода")
    click("Иоанна 3:19")
    expect(desk.locator(".bw-show")).to_be_disabled()
    parallel.select_option(label="Без второго перевода")
    expect(desk.locator(".bw-actions")).to_contain_text("Иоанна 3:19")
    expect(desk.locator(".bw-show")).to_be_enabled()
    expect(remove).to_have_count(0)
    parallel.select_option("Второй")
    expect(desk.locator(".bw-tile").first).to_contain_text("Второй")
    desk.get_by_text("Иоанна 3:16", exact=True).first.click(button="right")
    assert state()["program"] == before["program"]
    desk.locator(".bw-tile").nth(3).click(modifiers=["Shift"])
    expect(desk).to_contain_text("Иоанна 3:16–17")
    click("+ В план")
    expect(desk).to_contain_text("Добавлено в план")
    after = state()
    assert after["program"] == before["program"] and after["plan"] == before["plan"]
    assert len(after["library"]["items"]) == len(before["library"]["items"]) + 1
    click("Показать")
    expect(desk.locator(".bw-show")).to_be_enabled()
    page.wait_for_timeout(250)
    published = state()["program"]["overlay"]
    assert "Второй" in published["parallel_text"] and "17" in published["text"]
    remove.click()
    expect(parallel).to_be_focused()
    expect(parallel).to_have_value("")
    expect(desk.locator(".bw-actions")).to_contain_text("Иоанна 3:16–17")
    expect(desk.locator(".bw-tile[aria-pressed=true]")).to_have_count(2)
    expect(desk.locator(".bw-tile").first).not_to_contain_text("Второй")
    assert state()["program"]["overlay"] == published
    parallel.select_option("Второй")
    expect(desk.locator(".bw-actions")).to_contain_text("Иоанна 3:16–17")
    click("Слайды")
    desk.locator(".verse-design-button").click()
    editor = page.locator(".verse-designer")
    expect(editor.locator(".verse-studio")).to_be_visible()
    editor.get_by_label("Добавить поле").select_option("глава")
    editor.get_by_role("button", name="Отменить правку").click()
    editor.get_by_text("Отмена", exact=True).click()
    assert state()["verse_templates"] == before["verse_templates"]
    desk.locator(".verse-design-button").click()
    expect(editor.locator(".verse-studio")).to_be_visible()
    editor.get_by_label("Добавить поле").select_option("книга")
    editor.get_by_role("button", name="Полужирный", exact=True).click()
    editor.get_by_text("Эффекты", exact=True).click()
    editor.get_by_label("Закрыть панель").click()
    editor.get_by_label("Строк", exact=True).fill("2")
    editor.get_by_placeholder("Название шаблона").fill("Макет")
    editor.get_by_text("Сохранить на ПК").click()
    editor.screenshot(path=shots / "editor.png")
    page.route("**/api/commands", lambda route: route.fulfill(status=422, json={"detail":"Ошибка сохранения"}), times=1)
    save = editor.get_by_role("button", name="Сохранить", exact=True)
    save.click()
    expect(editor.get_by_role("alert")).to_be_visible()
    assert state()["verse_templates"] == before["verse_templates"]
    save.click()
    expect(editor).to_have_count(0)
    assert state()["program"]["overlay"] == published
    theme = desk.get_by_label("Тема зала", exact=True)
    theme.select_option(label="Книга")
    expect(desk).to_contain_text("Следующий показ в зале · Книга")
    assert state()["program"]["overlay"] == published
    assert state()["verse_templates"]["audience"]["composition"]["primary"]["font"] == "Lora"
    theme.select_option("Макет")
    expect(desk).to_contain_text("Следующий показ в зале · Макет")
    assert state()["program"]["overlay"] == published
    parallel.press("Tab")
    expect(remove).to_be_focused()
    remove.press("Enter")
    expect(parallel).to_be_focused()
    expect(desk.locator(".bw-tile[aria-label^='Иоанна 3:18']")).not_to_have_count(1)
    expect(desk.locator(".bw-tile[aria-label^='Иоанна 3:18']").first).to_be_visible()
    desk.locator(".bw-tile").first.dblclick()
    page.wait_for_timeout(400)
    updated = state()["program"]["overlay"]
    assert updated["verse_templates"]["audience"]["composition"]["additional"][-1]["text"] == "{{книга}}"
    assert updated["reference"].startswith("Иоанна 3:14")
    expect(desk.locator(".bw-tile").first).to_have_attribute("data-live", "true")
    parallel.select_option("Второй")
    expect(desk.locator(".bw-tile").first).to_have_attribute("data-live", "false")
    remove.click()
    expect(desk.locator(".bw-tile").first).to_have_attribute("data-live", "true")
    assert state()["program"]["overlay"] == updated
    field.fill("радость и мир")
    expect(desk.locator(".verse-result").first).to_be_visible()
    desk.locator(".verse-result").first.click()
    page.locator("button[aria-controls='output-voice']").click()
    right = page.locator("#output-voice")
    expect(right.locator(".search-form input")).to_have_value("радость и мир")
    page.keyboard.press("Control+k")
    expect(desk).to_have_count(0)
    right.locator(".search-form input").fill("Ин 3:17")
    right.locator(".verse-result").first.click()
    right.get_by_label("Открыть главу в центре").first.click()
    expect(desk.locator(".bw-actions")).to_contain_text("3:17")
    parallel.select_option("Второй")
    expect(desk.locator(".bw-actions")).to_contain_text("3:17")
    for width, height in [(1920,1080), (1280,720), (1366,768), (2560,1440), (3440,1440)]:
        page.set_viewport_size(dict(width=width,height=height))
        page.wait_for_timeout(250)
        assert desk.evaluate("el => el.scrollWidth <= el.clientWidth+1")
        expect(remove).to_be_visible()
        assert desk.locator(".bw-versions").evaluate("el => el.scrollWidth <= el.clientWidth+1")
        page.screenshot(path=shots / f"desk-{width}.png")
    for width in [461, 460, 390]:
        desk.evaluate("(el, size) => el.style.maxWidth = size + 'px'", width)
        assert desk.locator(".bw-versions").evaluate("el => el.scrollWidth <= el.clientWidth+1")
        desk.locator(".bw-versions").screenshot(path=shots / f"versions-{width}.png")
    desk.evaluate("el => el.style.removeProperty('max-width')")
    right.get_by_label("Оглавление Библии").click()
    expect(desk.locator(".bw-contents")).to_be_visible()
    assert state()["program"]["overlay"] == updated
    item = after["library"]["items"][-1]
    send(api, "library", operation=dict(kind="open_presentation", item_id=item["id"],
                                        presentation_id=item["presentation_id"]))
    slides = state()["plan"]
    assert len(slides) == 2 and slides[0]["parallel_translation"] == "Второй"
    send(api, "publish", slide_id=slides[0]["id"], targets="program")
    assert state()["program"]["base"]["verse_templates"]["audience"]["composition"]
    page.context.set_offline(True)
    page.evaluate("window.feed.close()")
    expect(desk).to_contain_text("Показ недоступен")
    expect(remove).to_be_disabled()
    expect(desk.locator(".bw-contents")).to_be_visible()
    for width, height in [(1280, 720), (1920, 1080)]:
        page.set_viewport_size(dict(width=width, height=height))
        page.screenshot(path=shots / f"offline-{width}.png")
    page.context.set_offline(False)
    expect(remove).to_be_enabled(timeout=12000)
    expect(parallel).to_have_value("Второй")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--dist", type=Path, required=True)
    parser.add_argument("--shots", type=Path, required=True)
    args = parser.parse_args()
    args.shots.mkdir(parents=True, exist_ok=True)
    with preview(args.dist.resolve()) as url, sync_playwright() as pw:
        browser = pw.chromium.launch(channel="chrome", args=["--mute-audio"])
        page = browser.new_page(base_url=url, viewport=dict(width=1920, height=1080), reduced_motion="reduce")
        page.set_default_timeout(5000)
        errors = []
        page.on("pageerror", lambda error: errors.append(str(error)))
        try:
            check(page, args.shots)
        finally:
            page.screenshot(path=args.shots / "last.png")
            browser.close()
        assert not errors, errors
        print("Оглавление, редактор и сохранность кадра проверены.")
