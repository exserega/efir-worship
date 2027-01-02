"""Общий поиск без изменения текущего кадра и сцены. Только временная база."""
import argparse
import os
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

from local_preview import preview
from run_catalog_browser import capture, populate, state
from run_media_menu import track_feeds
from run_player import fixture
from browser_helpers import close_feeds


def resize(page, dialog):
    def drag(handle, dx, dy, cancel=False):
        box = handle.bounding_box()
        x, y = box["x"] + box["width"] / 2, box["y"] + box["height"] / 2
        page.mouse.move(x, y)
        page.mouse.down()
        page.mouse.move(x + dx, y + dy, steps=3)
        if cancel:
            page.keyboard.press("Escape")
        page.mouse.up()

    def dimensions():
        box = dialog.bounding_box()
        return box["width"], box["height"]

    assert dimensions() == (1000, 650)
    corner = dialog.locator('[data-edge="se"]')
    drag(corner, 110, 45, cancel=True)
    assert dimensions() == (1000, 650)
    drag(corner, 110, 45)
    assert dimensions() == (1110, 695)
    drag(dialog.locator('[data-edge="w"]'), -100, 0)
    assert dimensions() == (1210, 695)
    divider = dialog.get_by_role("separator")
    assert divider.evaluate("el => getComputedStyle(el, '::before').opacity === '1'")
    original = int(divider.get_attribute("aria-valuenow"))
    drag(divider, -70, 0)
    expect(divider).to_have_attribute("aria-valuenow", str(original - 70))
    divider.press("ArrowLeft")
    expect(divider).to_have_attribute("aria-valuenow", str(original - 82))
    dialog.get_by_role("button", name="Развернуть поиск").click()
    assert dimensions() == (1900, 1060)
    dialog.get_by_role("button", name="Восстановить размер поиска").click()
    assert dimensions() == (1210, 695)
    page.keyboard.press("Escape")
    page.reload()
    page.locator("#deck-slide-welcome").wait_for()
    page.keyboard.press("Control+f")
    expect(divider).to_have_attribute("aria-valuenow", str(original - 82))
    assert dimensions() == (1210, 695)
    for width in [740, 739, 390, 1920]:
        page.set_viewport_size({"width": width, "height": 768})
        expect(divider).to_have_count(int(width >= 740))
        expect(dialog.get_by_role("button", name="Открыть ↵")).to_be_in_viewport()
        assert dimensions()[0] <= width - 20
    page.set_viewport_size({"width": 1920, "height": 1080})
    assert dimensions() == (1210, 695)
    divider.press("Enter")
    expect(divider).to_have_attribute("aria-valuenow", str(original))
    dialog.get_by_role("button", name="Развернуть поиск").press("Home")
    assert dimensions() == (1000, 650)
    dialog.get_by_role("combobox").focus()


def create_song(page, shots, live):
    search = page.get_by_role("dialog", name="Общий поиск")
    field = search.get_by_role("combobox")
    new = search.get_by_role("button", name="Новая песня")
    form = page.get_by_role("dialog", name="Новая песня")
    words = form.locator("textarea")
    title = "Утренняя встреча у реки"
    text = "[Куплет 1]\nНад рекой поднимается солнце\nОтражается в тихой воде\nСветлеет берег\n\n[Припев]\nНачинается день"
    editor = page.locator(".studio-editor")
    before = state(page.request)["library"]

    def button(name):
        return form.get_by_role("button", name=name, exact=True)

    page.keyboard.press("Control+f")
    field.fill(title)
    expect(search.get_by_role("option")).to_have_count(0)
    capture(page, shots, "missing")
    new.press("Enter")
    expect(words).to_be_focused()
    expect(form.get_by_label("Название", exact=True)).to_have_value(title)
    page.keyboard.press("Escape")
    expect(field).to_be_focused()
    expect(field).to_have_value(title)
    new.click()
    words.fill(text)
    frames = form.locator(".reader-frames section")
    expect(frames).to_have_count(3)
    expect(frames.first.locator(".song-box")).to_have_text("Над рекой поднимается солнце\nОтражается в тихой воде")
    form.get_by_label("Разбивка").select_option("3")
    expect(frames).to_have_count(2)
    for width, height in [(390, 844), (1366, 768), (1920, 1080)]:
        page.set_viewport_size({"width":width, "height":height})
        expect(button("Сохранить и добавить в план")).to_be_in_viewport()
        assert form.locator(".song-reader-body").evaluate("el => el.scrollWidth <= el.clientWidth")
        capture(page, shots, f"create-{width}")
    page.keyboard.press("Escape")
    button("Продолжить правку").click()
    page.route("**/api/commands", lambda r: r.fulfill(status=503, json={"detail":"Отказ записи"}), times=1)
    button("Сохранить и добавить в план").click()
    expect(form.get_by_role("alert")).to_have_text("Отказ записи")
    expect(words).to_have_value(text)
    live()
    button("Сохранить и добавить в план").click()
    expect(field).to_be_focused()
    expect(search.get_by_role("status")).to_contain_text("Добавлено")
    expect(search.get_by_role("option")).to_have_count(1)
    added = state(page.request)["library"]
    assert len(added["items"]) == len(before["items"]) + 1
    assert added["presentation_id"] == before["presentation_id"]
    search.get_by_role("button", name="Редактировать").click()
    expect(editor).to_be_visible()
    assert state(page.request)["library"]["presentation_id"] == added["items"][-1]["presentation_id"]
    assert [s["section"] for s in state(page.request)["plan"]] == ["Куплет 1", "Припев"]
    live()
    editor.get_by_role("button", name="К показу").click()
    page.keyboard.press("Control+f")
    new.click()
    name = form.get_by_label("Название", exact=True)
    expect(name).to_be_focused()
    name.fill("Вечер у реки")
    words.fill("[Припев]")
    expect(button("Сохранить и редактировать")).to_be_disabled()
    words.fill("Солнце уходит за лес")
    button("Сохранить и редактировать").click()
    expect(editor).to_be_visible()
    expect(search).to_have_count(0)
    result = state(page.request)
    assert result["title"] == "Вечер у реки" and result["library"]["items"] == added["items"]
    line = editor.locator(".grid-line").first
    expect(line).to_have_text("Солнце уходит за лес")
    line.dblclick()
    editor.locator(".grid-track .canvas-entry").fill("Новая строка")
    editor.get_by_role("button", name="Отменить", exact=True).click()
    expect(line).to_have_text("Солнце уходит за лес")
    line.dblclick()
    editor.locator(".grid-track .canvas-entry").fill("Вечером у реки")
    editor.get_by_role("button", name="К показу").click()
    page.route("**/api/commands", lambda r: r.fulfill(status=503, json={"detail":"Отказ записи"}), times=1)
    editor.get_by_role("button", name="Сохранить и выйти").click()
    expect(page.locator(".editor-leave")).to_contain_text("Отказ записи")
    editor.get_by_role("button", name="Сохранить и выйти").click()
    expect(editor).to_have_count(0)
    assert state(page.request)["plan"][0]["text"] == "Вечером у реки"
    live()

    page.keyboard.press("Control+f")
    field.fill("Длинный запрос по словам " * 6)
    new.click()
    expect(name).to_have_value("")
    name.fill("Над городом зажигаются первые огни долгожданного праздника")
    words.fill("Свет в окне")
    page.context.set_offline(True)
    close_feeds(page)
    expect(form.get_by_role("alert")).to_have_text("Нет связи с пультом")
    expect(button("Только сохранить")).to_be_disabled()
    page.context.set_offline(False)
    expect(button("Только сохранить")).to_be_enabled(timeout=10000)
    expect(words).to_have_value("Свет в окне")
    button("Только сохранить").click()
    expect(search.get_by_role("status")).to_contain_text("Песня сохранена")
    expect(search.get_by_role("option")).to_have_count(1)
    saved = state(page.request)["library"]
    assert saved["items"] == added["items"] and saved["presentation_id"] == result["library"]["presentation_id"]
    live()

    # Найденная строка открывает песню на своём слайде, название — с начала.
    chosen = page.locator('.slide-tile[aria-pressed="true"]')
    for query, line in [("начинается день", "Начинается день"), (title, "Над рекой поднимается солнце")]:
        field.fill(query)
        expect(search.get_by_role("option")).to_have_count(1)
        field.press("Enter")
        expect(search).to_have_count(0)
        expect(chosen).to_have_count(1)
        expect(chosen).to_contain_text(line)
        page.keyboard.press("Control+f")
    field.fill("начинается день")
    expect(search.get_by_role("option")).to_have_count(1)
    search.get_by_role("button", name="Редактировать").click()
    expect(editor).to_be_visible()
    expect(editor.locator('.grid-caption[aria-current="true"]')).to_contain_text("Припев")
    editor.get_by_role("button", name="К показу").click()
    expect(editor).to_have_count(0)
    live()


def check(page, shots):
    api = page.request
    clip = fixture(api)
    populate(api)
    group = api.post("/api/media/collections", data={"name": "Семейный праздник"}).json()
    assert api.post(f"/api/media/collections/{group['id']}/membership",
                    data={"asset_id": clip, "included": True}).ok
    before = state(api)
    current = before["library"]["plan_id"]
    position = before["library"]["item_id"]
    track_feeds(page)
    page.goto("/")
    page.locator("#deck-slide-welcome").wait_for()
    dialog = page.get_by_role("dialog", name="Общий поиск")
    field = dialog.get_by_role("combobox")
    options = dialog.get_by_role("option")
    toolbar = page.locator(".topbar").get_by_role("button", name="Поиск", exact=True)

    def button(name):
        return dialog.get_by_role("button", name=name, exact=True)

    def live():
        after = state(api)
        for key in ["program", "outputs", "stages"]:
            assert after[key] == before[key], key

    def open_find():
        page.keyboard.press("Control+f")
        expect(field).to_be_focused()
        expect(button("Тексты песен")).to_have_attribute("aria-pressed", "true")

    toolbar.click()
    expect(field).to_be_focused()
    page.mouse.click(15, 90)
    expect(dialog).to_have_count(0)
    live()
    toolbar.click()
    expect(options).to_have_count(3)
    resize(page, dialog)
    live()
    field.press("ArrowDown")
    expect(options.nth(1)).to_have_attribute("aria-selected", "true")
    if shots:
        dialog.screenshot(path=shots / "search-panel.png")
    field.fill("у порога")
    expect(options).to_have_count(1)
    expect(options.first).to_contain_text("Свет дня")
    for w, h in [(1920, 1080), (2560, 1440), (3440, 1440), (1366, 768), (390, 844), (1920, 1080)]:
        page.set_viewport_size({"width":w,"height":h})
        capture(page, shots, f"songs-{w}")
        assert dialog.evaluate("d => d.scrollWidth <= d.clientWidth && d.scrollHeight <= d.clientHeight")
        expect(button("Открыть ↵")).to_be_in_viewport()
    live()
    button("Добавить следующим").click()
    expect(dialog.get_by_role("status")).to_contain_text("Добавлено")
    items = state(api)["library"]["items"]
    assert items[0]["id"] == position and items[2] == before["library"]["items"][1]
    live()
    field.press("Enter")
    expect(dialog).to_have_count(0)
    assert state(api)["title"] == "Свет дня"
    live()
    open_find()
    field.fill("первая строка")
    expect(options).to_have_count(1)
    button("Плейлисты").click()
    expect(button("Новая песня")).to_have_count(0)
    expect(field).to_have_value("первая строка")
    field.fill("14.12")
    expect(options).to_have_count(0)
    field.fill("13.12")
    expect(options).to_have_count(2)
    field.fill("свет дня")
    expect(options).to_have_count(1)
    expect(dialog.locator(".find-preview")).to_contain_text("Свет дня")
    capture(page, shots, "plans")
    button("Презентации").click()
    field.fill("вторая строка")
    expect(options).to_have_count(1)
    expect(dialog.locator(".find-body mark").first).to_be_visible()
    button("Медиа").click()
    field.fill("семейный")
    expect(options).to_have_count(1)
    movie = dialog.locator("video")
    expect(movie).to_be_visible()
    assert movie.evaluate("v => v.paused && v.muted")
    field.press("Enter")
    expect(button("К списку ↵")).to_be_visible()
    page.keyboard.press("Escape")
    expect(field).to_be_focused()
    button("В конец плана").click()
    expect(dialog.get_by_role("status")).to_contain_text("Добавлено")
    assert state(api)["library"]["items"][-1]["extra"]["asset_id"] == clip
    capture(page, shots, "media")
    button("Аудио").click()
    field.fill("инструментальная")
    expect(options).to_have_count(1)
    assert dialog.locator("audio").evaluate("a => a.paused")
    button("В конец плана").click()
    expect(dialog.get_by_role("status")).to_contain_text("Добавлено")
    assert state(api)["library"]["items"][-1]["extra"]["kind"] == "audio"
    live()
    button("Плейлисты").click()
    field.fill("Репетиция")
    expect(options).to_have_count(1)
    field.press("Enter")
    expect(dialog).to_have_count(0)
    assert state(api)["library"]["plan_id"] != current
    expect(toolbar).to_be_enabled()
    open_find()
    button("Презентации").click()
    field.fill("вторая строка")
    expect(options).to_have_count(1)
    field.press("Enter")
    expect(dialog).to_have_count(0)
    expect(page.locator("#find-slide")).to_be_enabled()
    page.keyboard.press("/")
    expect(page.locator("#find-slide")).to_be_focused()
    open_find()
    field.fill("неттакогословавпеснях")
    expect(dialog.get_by_text("Совпадений нет.", exact=False)).to_be_visible()
    field.press("Escape")
    expect(page.locator("#find-slide")).to_be_focused()
    live()
    open_find()
    expect(options.first).to_be_visible()
    page.context.set_offline(True)
    close_feeds(page)
    expect(dialog.get_by_role("status")).to_have_text("Нет связи с пультом")
    expect(button("Открыть ↵")).to_be_disabled()
    expect(button("Новая песня")).to_be_disabled()
    for width in (1920, 390):
        page.set_viewport_size({"width":width, "height":844})
        capture(page, shots, f"offline-{width}")
    page.context.set_offline(False)
    expect(button("Открыть ↵")).to_be_enabled(timeout=10000)
    field.press("Escape")
    live()
    create_song(page, shots, live)
    close_feeds(page)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--dist", type=Path, required=True)
    parser.add_argument("--shots", type=Path)
    args = parser.parse_args()
    os.environ.update(EFIR_AGAPE_FILE=str(Path(__file__).parent / "fixtures/agape.json"),
                      EFIR_AGAPE_PROJECT="example", EFIR_AGAPE_BRANCH="test")
    with preview(args.dist.resolve()) as url, sync_playwright() as pw:
        browser = pw.chromium.launch(channel="chrome", args=["--mute-audio"])
        page = browser.new_page(base_url=url, viewport={"width":1920,"height":1080}, reduced_motion="reduce")
        page.set_default_timeout(6000)
        errors = []
        page.on("pageerror", lambda error: errors.append(str(error)))
        try:
            check(page, args.shots)
            assert not errors, errors
        except Exception:
            capture(page, args.shots, "failure")
            raise
        finally:
            browser.close()
    print("Общий поиск, размещение и сохранность выходов проверены.")
