"""Локальный черновик. Окно закрывается без сохранения на сервере и без подтверждения выхода."""

import argparse
from pathlib import Path
from tempfile import TemporaryDirectory

from playwright.sync_api import expect, sync_playwright

from run_editor_browser import open_editor, prepare, preview, send
from run_media_menu import track_feeds
from browser_helpers import close_feeds


def button(page, name):
    return page.get_by_role("button", name=name, exact=True)


def state(page):
    return page.request.get("/api/state").json()


def enter(page):
    page.locator("#deck-slide-welcome").click(button="right")
    page.get_by_role("menuitem", name="Редактировать слайд").click()


def desk(context):
    page = context.new_page()
    track_feeds(page)
    page.goto("/")
    page.locator("#deck-slide-welcome").wait_for()
    return page


def interrupt(page):
    # Имитируем закрытие вкладки без beforeunload. Ждём только завершения записи IndexedDB.
    expect(page.locator(".studio-save-status[data-backup]")).to_have_count(1)
    close_feeds(page)
    page.close(run_before_unload=False)


def change(page, text, index=1):
    button(page, f"Текст {index} на холсте").dblclick()
    field = page.locator(".studio-canvas .canvas-entry")
    field.fill(text)
    field.press("Escape")


def shot(page, shots, name):
    if shots:
        page.screenshot(path=shots / (name + ".png"))


def review(page, shots):
    enter(page)
    dialog = page.locator(".draft-dialog")
    expect(dialog).to_be_visible()
    expect(button(page, "Восстановить")).to_be_focused()
    for width, height in [(1920, 1080), (1366, 768), (390, 844)]:
        page.set_viewport_size(dict(width=width, height=height))
        assert dialog.evaluate("d => d.scrollWidth <= d.clientWidth + 1")
        expect(button(page, "Восстановить")).to_be_in_viewport()
        shot(page, shots, f"restore-{width}")
    page.set_viewport_size(dict(width=1920, height=1080))
    page.keyboard.press("Escape")
    expect(dialog).to_have_count(0)
    enter(page)
    expect(dialog).to_contain_text("Жаңа жол")
    expect(dialog).to_contain_text("Новый перевод")
    button(page, "Восстановить").press("Enter")
    button(page, "Кадры").click()


def workflow(context, shots):
    page = desk(context)
    before = state(page)
    open_editor(page)
    change(page, "Жаңа жол")
    change(page, "Новый перевод", 2)
    button(page, "Текст 1 на холсте").click()
    page.locator(".canvas-toolbar").get_by_role("button", name="Увеличить шрифт").click()
    tiles = page.locator(".studio-slide-entry button")
    tiles.nth(1).drag_to(tiles.first, target_position={"x": 30, "y": 8})
    expect(tiles.nth(1)).to_have_attribute("aria-current", "true")
    shot(page, shots, "editing")
    interrupt(page)
    page = desk(context)
    review(page, shots)
    expect(page.locator(".studio-slide-entry button").nth(1)).to_have_attribute("aria-current", "true")
    expect(page.locator(".studio-canvas")).to_contain_text("Новый перевод")
    page.keyboard.press("Control+z")
    expect(page.locator(".studio-canvas")).to_contain_text("Первая строка")
    page.keyboard.press("Control+y")
    expect(page.locator(".studio-canvas")).to_contain_text("Жаңа жол")
    assert state(page)["revision"] == before["revision"]
    page.route("**/api/commands", lambda route: route.fulfill(status=503, json={"detail":"Запись недоступна"}), times=1)
    page.keyboard.press("Control+s")
    expect(page.locator(".studio-notice")).to_contain_text("Запись недоступна")
    interrupt(page)
    page = desk(context)
    enter(page)
    button(page, "Восстановить").click()
    button(page, "К показу").click()
    button(page, "Сохранить и выйти").click()
    expect(page.locator(".studio-editor")).to_have_count(0)
    after = state(page)
    assert after["program"] == before["program"] and after["outputs"] == before["outputs"]
    item = after["plan"][1]
    assert item["id"] == "welcome" and item["text"] == "Жаңа жол"
    layout = item["style"]["composition"]
    assert layout["primary"]["size"] == 61 and layout["additional"][0]["text"] == "Новый перевод"

    open_editor(page)
    change(page, "Черновик до сбоя")
    # В активном соседнем окне свой сеанс, оно не забирает наш черновик.
    other = desk(context)
    open_editor(other)
    change(other, "Новая версия в библиотеке")
    button(other, "Сохранить").click()
    expect(other.locator(".studio-save-status")).to_contain_text("сохранён")
    close_feeds(other)
    other.close()
    interrupt(page)
    page = desk(context)
    enter(page)
    dialog = page.locator(".draft-dialog")
    expect(dialog).to_contain_text("Новая версия в библиотеке")
    expect(dialog).to_contain_text("Черновик до сбоя")
    shot(page, shots, "conflict")
    button(page, "Восстановить").click()
    expect(button(page, "Сохранить копию…")).to_be_enabled()
    page.keyboard.press("Control+s")
    expect(dialog).to_contain_text("Сохранить отдельную копию")
    dialog.get_by_label("Название копии").fill("Запасной вариант")
    shot(page, shots, "copy")
    button(dialog, "Сохранить копию").click()
    button(page, "Вернуться к пульту").click()
    result = state(page)
    assert result["plan"][1]["text"] == "Новая версия в библиотеке"
    assert result["library"]["items"] == before["library"]["items"]
    assert result["outputs"] == before["outputs"] and result["program"] == before["program"]
    copy = next(p for p in result["library"]["presentations"] if p["title"] == "Запасной вариант")
    original = result["library"]
    open_editor(page)
    button(page.locator(".studio-editor"), "Вставка").click()
    button(page.locator(".studio-editor"), "Песня").click()
    page.get_by_label("Текст песни", exact=True).fill("Бір\nЕкі")
    button(page.locator(".song-dialog"), "Перевод").click()
    page.get_by_label("Перевод песни", exact=True).fill("Раз\nДва")
    interrupt(page)
    page = desk(context)
    send(page.request, "library", operation=dict(kind="open_presentation", presentation_id=copy["id"]))
    expect(page.locator("#deck-slide-welcome")).to_have_count(0)
    assert state(page)["plan"][1]["text"] == "Черновик до сбоя"
    button(page, "Редактор").click()
    expect(page.locator(".studio-editor")).to_be_visible()
    button(page, "К показу").click()
    send(page.request, "library", operation=dict(kind="open_presentation",
        presentation_id=original["presentation_id"], item_id=original["item_id"]))
    enter(page)
    button(page, "Восстановить").click()
    expect(page.get_by_label("Текст песни", exact=True)).to_have_value("Бір\nЕкі")
    expect(page.get_by_label("Перевод песни", exact=True)).to_have_value("Раз\nДва")
    interrupt(page)
    page = desk(context)
    enter(page)
    button(page, "Отбросить…").click()
    button(page, "Удалить черновик").click()
    button(page, "К показу").click()
    open_editor(page)
    button(page, "К показу").click()
    close_feeds(page)
    page.close()


def shutdown_with_quick_edit(context):
    page = desk(context)
    page.locator("#deck-slide-welcome").click(button="right")
    page.get_by_role("menuitem", name="Быстрое редактирование").click()
    quick = page.locator(".quick-slide")
    quick.locator(".canvas-entry").fill("После полного перезапуска")
    expect(page.locator(".quick-slide[data-backup]")).to_have_count(1)
    close_feeds(page)


def reopen(context):
    page = desk(context)
    enter(page)
    expect(page.locator(".draft-dialog")).to_contain_text("После полного перезапуска")
    button(page, "Открыть оригинал").click()
    button(page, "К показу").click()
    enter(page)
    button(page, "Восстановить").click()
    button(page, "Кадры").click()
    expect(page.locator(".studio-canvas")).to_contain_text("После полного перезапуска")
    button(page, "К показу").click()
    button(page, "Отбросить правки").click()
    open_editor(page)
    button(page, "К показу").click()
    close_feeds(page)
    page.close()


def unavailable(context):
    page = desk(context)
    page.evaluate("Object.defineProperty(window, 'indexedDB', {get(){throw Error('disabled')}})")
    open_editor(page)
    change(page, "Локальное хранилище недоступно")
    expect(page.locator(".studio-notice").first).to_contain_text("Не удалось записать черновик")
    button(page, "Сохранить").click()
    expect(page.locator(".studio-save-status")).to_contain_text("сохранён")
    close_feeds(page)
    page.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--dist", type=Path, required=True)
    parser.add_argument("--shots", type=Path)
    args = parser.parse_args()
    if args.shots:
        args.shots.mkdir(exist_ok=True, parents=True)
    with preview(args.dist.resolve()) as url, sync_playwright() as pw, TemporaryDirectory() as profile:
        errors = []

        def start():
            browser = pw.chromium.launch_persistent_context(profile, channel="chrome", headless=True, base_url=url,
                viewport=dict(width=1920, height=1080), reduced_motion="reduce")
            browser.set_default_timeout(6000)
            browser.on("weberror", lambda event: errors.append(str(event.error)))
            return browser

        ctx = start()
        try:
            prepare(ctx.request)
            workflow(ctx, args.shots)
            shutdown_with_quick_edit(ctx)
            ctx.close()
            ctx = start()
            reopen(ctx)
            unavailable(ctx)
            assert not errors, errors
        except Exception:
            for i, tab in enumerate(ctx.pages):
                shot(tab, args.shots, "failure-" + str(i))
            raise
        finally:
            ctx.close()
    print("Черновики, конфликт двух пультов, копия, отказ хранилища и неизменность кадра проверены.")
