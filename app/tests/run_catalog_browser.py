"""Пульт на мониторах оператора и команды плейлиста без изменения эфира."""

import argparse
import os
from collections import Counter
from pathlib import Path

from playwright.sync_api import expect, sync_playwright
from run_editor_browser import prepare, preview, send


def state(api):
    return api.get("/api/state").json()


def populate(api):
    def command(kind, **args):
        send(api, "library", operation=dict(kind=kind, **args))

    original = state(api)["library"]
    for name in ["Основная", "Песни"]:
        command("create_folder", title=name)
    folders = state(api)["library"]["folders"]
    for name in ["Молодёжное собрание", "Репетиция команды", "Вечер хвалы и молитвы",
                 "Воскресенье 13 декабря · первое служение", "Воскресенье 13 декабря · второе служение",
                 "Рождественский вечер"]:
        command("create_plan", title=name)
    command("select_plan", plan_id=original["plan_id"])
    for index, name in enumerate(["Свет наполняет наш дом", "Ты ведёшь нас", "Общая молитва", "Благодарность",
                                  "Проповедь · Нагорная проповедь", "Пожертвования", "Вместе",
                                  "Объявления", "Следующая неделя", "Благословение"]):
        command("create_presentation", title=name, folder_id=folders[index % 2]["id"], add_to_plan=True)
    command("open_presentation", presentation_id=original["presentation_id"], item_id=original["item_id"])


def capture(page, shots, name):
    page.evaluate("document.fonts.ready")
    if shots:
        page.screenshot(path=shots / f"{name}.png", animations="disabled")


def check_create_menu(page, shots, width):
    rail = page.locator(".catalog-rail")
    create = rail.get_by_role("button", name="Создать в библиотеке или плане")
    create.click()
    menu = rail.get_by_role("group", name="Создать в библиотеке или плане")
    expect(menu.get_by_role("button").first).to_be_focused()
    capture(page, shots, f"create-{width}")
    expect(menu.locator("svg")).to_have_count(0)
    for key, label in [("ArrowRight", "Новый плейлист"), ("ArrowDown", "Из сет-листа…"),
                       ("ArrowDown", "Папка плейлистов"), ("ArrowLeft", "Папка библиотеки"),
                       ("ArrowDown", "Презентация")]:
        page.keyboard.press(key)
        expect(menu.get_by_role("button", name=label, exact=True)).to_be_focused()
    box = menu.bounding_box()
    assert 0 <= box["x"] and box["x"] + box["width"] <= width, box
    if width > 600:
        edge = rail.bounding_box()
        assert box["x"] >= edge["x"] + edge["width"] - 1, (box, edge)
    else:
        nav = rail.locator(".service-navigation").bounding_box()
        assert box["y"] >= nav["y"] + nav["height"], (box, nav)
    page.keyboard.press("Escape")
    expect(create).to_be_focused()


def check_actions(page, shots):
    rail = page.locator(".catalog-rail")
    rows = rail.locator(".catalog-plan-items .catalog-row")
    before = state(page.request)

    def button(name):
        return rail.get_by_role("button", name=name, exact=True)

    divider = rail.locator(".divider-service-navigation")
    original = divider.get_attribute("aria-valuenow")
    divider.press("ArrowDown")
    changed = str(int(original) + 12)
    expect(divider).to_have_attribute("aria-valuenow", changed)
    page.reload()
    expect(divider).to_have_attribute("aria-valuenow", changed)
    divider.press("Enter")
    expect(divider).to_have_attribute("aria-valuenow", original)

    add = button("Добавить материал")
    options = button("Действия с плейлистом")
    add.press("Enter")
    expect(button("Создать презентацию")).to_be_focused()
    page.keyboard.press("ArrowDown")
    expect(button("Из библиотеки")).to_be_focused()
    page.keyboard.press("Escape")
    expect(add).to_be_focused()
    add.click()
    button("Создать презентацию").click()
    expect(rail.get_by_label("Название презентации")).to_be_focused()
    button("Отменить ввод").click()
    options.click()
    button("Переименовать плейлист").click()
    expect(rail.get_by_label("Название плейлиста")).to_be_focused()
    button("Отменить ввод").click()

    search = rail.get_by_label("Фильтр материалов плана")
    expect(search).to_have_count(0)
    options.click()
    button("Найти в плане").click()
    expect(search).to_be_focused()
    search.fill("молитва")
    expect(rows).to_have_count(1)
    expect(rail.locator(".catalog-plan-items h2")).to_contain_text("1 из 11")
    rows.first.click()
    expect(rows.first).to_have_attribute("aria-pressed", "true")
    search.press("Escape")
    expect(search).to_have_count(0)
    options.click()
    expect(button("Переименовать плейлист")).to_be_focused()
    capture(page, shots, "actions")
    button("Поднять материал").click()
    expect(rows.nth(2)).to_contain_text("Общая молитва")
    options.click()
    button("Опустить материал").click()
    expect(rows.nth(3)).to_contain_text("Общая молитва")
    options.click()
    button("Убрать из плейлиста").click()
    expect(rows).to_have_count(10)
    add.click()
    button("Из библиотеки").click()
    expect(rail.get_by_label("Поиск в библиотеке")).to_have_count(0)
    button("Найти в папке").click()
    rail.get_by_label("Поиск в библиотеке").fill("молитва")
    button("Добавить в план «Общая молитва»").click()
    expect(rows).to_have_count(11)
    expect(rail.get_by_label("Поиск в библиотеке")).to_have_value("молитва")
    capture(page, shots, "folder")
    assert before["library"]["presentations"] == state(page.request)["library"]["presentations"]
    files = rail.locator(".catalog-file .catalog-row")
    files.first.drag_to(rows.nth(1))
    button("Отмена").click()
    expect(rows.nth(1)).to_contain_text("Свет наполняет наш дом")
    files.first.drag_to(rows.nth(1))
    button("Заменить").click()
    expect(rows.nth(1)).to_contain_text("Общая молитва")
    expect(rows).to_have_count(11)
    rail.get_by_label("Поиск в библиотеке").fill("")
    rail.get_by_label("Поиск в библиотеке").press("Escape")
    expect(button("Найти в папке")).to_be_focused()
    scroll = rail.locator(".rail-files .catalog-entries")
    assert scroll.evaluate("""el => {
        const bar = getComputedStyle(el, '::-webkit-scrollbar')
        const grip = getComputedStyle(el, '::-webkit-scrollbar-thumb')
        const track = getComputedStyle(el, '::-webkit-scrollbar-track')
        const arrow = getComputedStyle(el, '::-webkit-scrollbar-button')
        return bar.width === '12px' && grip.borderLeftWidth === '2px' &&
            grip.borderRightWidth === '2px' && grip.backgroundClip === 'padding-box' &&
            track.backgroundColor === 'rgba(0, 0, 0, 0)' && arrow.display === 'none'
    }""")
    action = rail.locator(".catalog-presentation").nth(1).locator(".icon-button").first
    expect(action).to_have_css("opacity", "0")
    left = files.nth(1).bounding_box()
    files.nth(1).hover()
    expect(action).to_have_css("opacity", "1")
    assert files.nth(1).bounding_box() == left
    if shots:
        rail.screenshot(path=shots / "rail.png")
    files.first.click(modifiers=["Control"])
    files.nth(1).click(modifiers=["Shift"])
    expect(rail.locator('.catalog-file [data-multi="true"]')).to_have_count(2)
    files.first.drag_to(rows.nth(1), target_position={"x": 20, "y": 2})
    expect(rows).to_have_count(13)
    expect(rows.nth(3)).to_contain_text("Общая молитва")
    button("Закрыть папку").click()
    create = button("Создать в библиотеке или плане")
    for choice in ["Все презентации", "Без папки"]:
        button("Библиотека · Просмотр и корзина").click()
        button(choice).click()
        expect(rail.locator(".rail-files h2")).to_have_text(choice)
        button("Закрыть папку").click()
    divider.press("Home")
    rail.locator("#service-navigation-first").evaluate("el => el.scrollTop = el.scrollHeight")
    expect(create).to_be_in_viewport(ratio=0.99)
    capture(page, shots, "scrolled")
    divider.press("Enter")
    rail.locator("#service-navigation-first").evaluate("el => el.scrollTop = 0")
    create.click()
    capture(page, shots, "new-menu")
    button("Папка плейлистов").click()
    name = rail.get_by_label("Название папки плейлистов")
    name.fill("Декабрь")
    name.press("Enter")
    folder = rail.locator(".plan-folder").filter(has_text="Декабрь")
    expect(folder).to_be_visible()
    second = rail.locator(".plan-node").nth(1)
    second.drag_to(folder)
    child = rail.locator('.plan-node[data-nested=true]')
    expect(child).to_have_count(1)
    folder.click()
    expect(child).to_have_count(0)
    folder.click()
    expect(child).to_have_count(1)
    folder.press("F2")
    rail.get_by_label("Название папки", exact=True).press("Escape")
    expect(folder).to_be_visible()
    button("Свернуть библиотеку").click()
    expect(divider).to_be_hidden()
    expect(rows.last).to_be_visible()
    button("Развернуть библиотеку").click()
    expect(divider).to_be_visible()
    for action, label, title in [
            ("Раздел", "Название раздела", "Прославление"),
            ("Заметка оператора", "Заметка оператора", "После песни снять текст")]:
        add.click()
        button(action).click()
        field = rail.get_by_role("textbox", name=label)
        field.fill(title)
        field.press("Enter")
        expect(rows.last).to_contain_text(title)
    rows.last.drag_to(rows.first, target_position={"x": 40, "y": 2})
    expect(rows.first).to_contain_text("После песни снять текст")
    capture(page, shots, "mixed")
    after = state(page.request)
    uses = Counter(row["presentation_id"] for row in after["library"]["items"])
    expected = [dict(p, uses=uses[p["id"]]) for p in before["library"]["presentations"]]
    assert expected == after["library"]["presentations"]
    assert before["program"] == after["program"] and before["outputs"] == after["outputs"]


def check_empty_shelf(page, shots):
    before = state(page.request)
    shelf = page.locator("#media-shelf")
    panel = page.locator(".deck-panel")
    expand = page.get_by_role("button", name="Развернуть медиатеку")
    divider = page.get_by_role("separator", name="Высота медиатеки")
    add = shelf.get_by_role("button", name="Добавить файлы")
    expect(add).to_be_enabled()
    expect(expand).to_be_visible()
    expect(page.locator(".audio-scrub")).to_be_hidden()
    expect(page.locator(".audio-volume")).to_be_visible()
    height = panel.bounding_box()["height"]
    assert shelf.bounding_box()["height"] <= 48
    expand.press("Enter")
    expect(divider).to_be_visible()
    expect(shelf.locator(".media-search")).to_be_visible()
    assert height - panel.bounding_box()["height"] >= 150
    page.get_by_role("button", name="Свернуть до строки").click()
    for width, size, compact in [(1366, 900, False), (1366, 899, True), (920, 768, False), (921, 768, True)]:
        page.set_viewport_size(dict(width=width, height=size))
        expect(expand).to_be_visible(visible=compact)
        expect(add).to_be_visible()
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    page.set_viewport_size(dict(width=1366, height=768))
    expand.click()
    divider.press("ArrowUp")
    requested = divider.get_attribute("aria-valuenow")
    page.reload()
    expect(add).to_be_enabled()
    expect(divider).to_be_visible()
    expect(divider).to_have_attribute("aria-valuenow", requested)
    divider.press("Enter")
    expect(expand).to_be_visible()
    data = page.evaluate_handle("""async () => {
        const files = new DataTransfer()
        const blob = await new Promise(done => document.createElement('canvas').toBlob(done))
        files.items.add(new File([blob], 'Фон.png', { type: blob.type }))
        return files
    }""")
    shelf.dispatch_event("dragover", {"dataTransfer": data})
    expect(shelf).to_have_attribute("data-file-drop", "true")
    shelf.dispatch_event("drop", {"dataTransfer": data})
    expect(shelf.locator(".media-tile")).to_be_visible()
    expect(divider).to_be_visible()
    capture(page, shots, "import")
    after = state(page.request)
    assert before["program"] == after["program"] and before["outputs"] == after["outputs"]


def check(browser, address, shots):
    errors = []

    def open_console(width, height, scale=1):
        context = browser.new_context(base_url=address, viewport=dict(width=width, height=height),
                                      device_scale_factor=scale, reduced_motion="reduce")
        page = context.new_page()
        page.add_init_script("localStorage.setItem('efir-catalog-view','catalog-classic')")
        page.add_init_script("localStorage.setItem('efir-show-library','true')")
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.goto("/")
        page.locator("#deck-slide-welcome").wait_for()
        return page

    api = browser.new_context(base_url=address).request
    prepare(api)
    short = open_console(1920, 1080)
    capture(short, shots, "short")
    assert short.locator("#service-navigation-first").bounding_box()["height"] < 150
    short.context.close()
    populate(api)
    for width, height in [(1920, 1080), (2560, 1440), (3440, 1440), (1366, 768), (390, 844)]:
        page = open_console(width, height)
        capture(page, shots, f"{width}x{height}")
        if width == 390 and not page.locator(".service-navigation").is_visible():
            page.locator(".catalog-fold").click()
        check_create_menu(page, shots, width)
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        if width >= 1920:
            rows = page.locator(".catalog-plan-items .catalog-row")
            expect(rows).to_have_count(11)
            expect(rows.last).to_be_in_viewport(ratio=0.99)
            expect(page.get_by_role("button", name="Добавить файлы", exact=True)).to_be_visible()
            tiles = page.locator(".deck-grid .slide-tile")
            count = tiles.evaluate_all("els => els.filter(el => el.offsetTop === els[0].offsetTop).length")
            assert count >= {1920: 4, 2560: 5, 3440: 6}[width], count
            bar = page.locator(".deck-grid .tile-label").first
            expect(bar).to_have_css("background-image", "none")
            expect(bar).to_have_css("box-shadow", "none")
            assert 24 <= bar.bounding_box()["height"] <= 32
            expect(tiles.first).to_have_attribute("aria-pressed", "true")
            expect(tiles.first.locator(".on-output")).to_be_visible()
            assert tiles.first.locator(".tile-visual").evaluate(
                "el => getComputedStyle(el, '::after').content === 'none'")
            labels = page.locator(".deck-grid .tile-label").evaluate_all(
                "els => els.slice(0,4).map(el => el.getBoundingClientRect().bottom)")
            assert len(labels) == 4 and max(labels) - min(labels) < 1, labels
        if width == 1920:
            desktop = page
        else:
            page.context.close()
    scaled = open_console(1536, 864, scale=1.25)
    capture(scaled, shots, "1920x1080-125")
    expect(scaled.locator(".catalog-plan-items .catalog-row").last).to_be_in_viewport(ratio=0.99)
    scaled.context.close()
    laptop = open_console(1366, 768)
    check_empty_shelf(laptop, shots)
    laptop.context.close()
    check_actions(desktop, shots)
    desktop.context.close()
    assert not errors, errors


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--dist", type=Path, required=True)
    parser.add_argument("--shots", type=Path)
    args = parser.parse_args()
    os.environ.update(EFIR_AGAPE_FILE=str(Path(__file__).parent / "fixtures" / "agape.json"),
                      EFIR_AGAPE_PROJECT="example", EFIR_AGAPE_BRANCH="test")
    with preview(args.dist.resolve()) as address, sync_playwright() as pw:
        browser = pw.chromium.launch(channel="chrome", ignore_default_args=["--hide-scrollbars"])
        check(browser, address, args.shots)
        browser.close()
    print("Размеры пульта, навигация и сохранность кадра проверены.")
