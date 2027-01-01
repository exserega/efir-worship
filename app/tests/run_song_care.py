"""Проверка библиотеки песен в Chrome на изолированной базе."""
import argparse
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

from run_catalog_browser import capture, state
from run_editor_browser import preview, send
from run_media_menu import track_feeds
from browser_helpers import close_feeds


def slide(n, text="Строка песни", *, size=76, font="Arial", x=100, second=None, **extra):
    box = dict(x=x, y=100, width=1720, height=115, size=size, font=font, color="#ffffff", sizing="wrap")
    other = [] if second is None else [dict(box, text=second, y=420)]
    frame = dict(width=1920, height=720, primary=box, additional=other)
    return dict(id=f"s{n}", section="Куплет", kind="song", title=f"Часть {n}", text=text,
                style=dict(theme="black", composition=frame), **extra)


def fixture(api):
    def create(title, slides):
        send(api, "library", operation=dict(kind="create_presentation", title=title, add_to_plan=True))
        pid = state(api)["library"]["presentation_id"]
        send(api, "save_deck", presentation_id=pid, before=[], slides=slides)
        return pid

    marked = slide(1, "Бoг ведёт дoмой")
    marked["style"]["composition"]["primary"]["runs"] = [dict(start=4, end=9, bold=True)]
    pid = create("Маяк", [marked, slide(2, "Два  слова"), slide(3, "Бog, мир ABC!")])
    create("Единый размер", [slide(1), slide(2), slide(3, size=64)])
    create("Песня с переводом и очень длинным названием для проверки узкого окна пульта",
           [slide(i, second="Аударма" if i < 4 else "") for i in range(1, 5)])
    create("Оформление", [slide(1), slide(2), slide(3, font="Georgia"), slide(4, x=-1800)])
    linked = slide(1, "Фраза  Agape")
    linked["languages"] = dict(
        phrase=dict(id="v1", sectionId="a", section="Куплет", original="ru", texts={"ru": linked["text"]}),
        sourceHash="a" * 64, revision=1, pair="ru",
        variants={"ru": dict(text=linked["text"], composition=linked["style"]["composition"])})
    create("Связанная песня", [linked])
    create("Сборник", [slide(1, song_id="a"), slide(2, "Свет  в окне", size=54, song_id="b"),
                       slide(3, "Второй  куплет", song_id="a")])
    send(api, "library", operation=dict(kind="open_presentation", presentation_id=pid))
    send(api, "arm", value=True)
    for surface in ("audience", "stage"):
        send(api, "screen", surface=surface, value=True)
    send(api, "publish", targets="program", slide_id="s1")
    return state(api)


def restore(page, before, shots):
    page.locator(".song-result").filter(has_text="Маяк").first.press("Shift+F10")
    page.get_by_role("menuitem", name="История изменений", exact=True).click()
    history = page.locator(".version-dialog")
    expect(history.locator("nav button")).to_have_count(2)
    history.locator("nav button").last.click()
    history.get_by_role("button", name="Восстановить…").click()
    history.get_by_role("button", name="Да, восстановить").click()
    expect(history.locator("nav")).to_contain_text("Возврат к № 1")
    result = state(page.request)
    for key in ("program", "outputs", "plan"):
        assert result[key] == before[key]
    capture(page, shots, "restored")
    page.keyboard.press("Escape")
    expect(history).to_have_count(0)


def check(page, shots):
    api = page.request
    before = fixture(api)
    reads = []
    page.on("request", lambda req: reads.append(req.url) if req.url.endswith("/api/songs/care") else None)
    page.goto("/")

    def service(value):
        page.locator(".desk-menu-button").click()
        page.get_by_role("checkbox", name="Режим служения").set_checked(value)
        page.keyboard.press("Escape")

    service(True)
    catalog = page.locator(".catalog-source")
    catalog.get_by_role("button", name="Песни", exact=True).click()
    trigger = catalog.get_by_role("button", name="Проверить песни…")
    dialog = page.locator(".song-care")
    listing = dialog.get_by_role("listbox")
    save = dialog.locator("footer .primary")
    option = lambda title: listing.get_by_role("option").filter(has_text=title)
    box = lambda kind: dialog.locator(f'[data-kind="{kind}"] input')
    assert not reads
    capture(page, shots, "entry")
    trigger.click()
    expect(listing).to_be_focused()
    expect(save).to_be_enabled()
    expect(dialog).to_contain_text("Проверено 8 из 8")
    expect(option("Маяк")).to_contain_text("Пробелы 1 · Буквы 1")
    expect(option("Единый")).to_contain_text("Размер 1")
    expect(option("переводом")).to_contain_text("Перевод: нет на 4")
    expect(option("Сборник")).to_have_count(2)
    assert "Размер" not in listing.inner_text().split("Сборник", 1)[1]
    for kind in ("spaces", "letters"):
        expect(box(kind)).to_be_checked()
    expect(dialog.locator(".care-words").first).to_contain_text("Два··слова")
    expect(dialog.locator(".care-words").first).to_contain_text("Два·слова")
    expect(dialog.locator(".care-words").last).to_contain_text("Бог·ведёт·домой")
    expect(dialog.locator(".care-words mark").first).to_be_visible()
    expect(save).to_contain_text("3 песни")
    for w, h in [(1920, 1080), (2560, 1440), (3440, 1440), (1366, 768), (390, 844)]:
        page.set_viewport_size(dict(width=w, height=h))
        option("Маяк").click()
        assert dialog.evaluate("e => e.scrollWidth <= e.clientWidth")
        capture(page, shots, f"words-{w}")
        page.keyboard.press("ArrowDown")
        expect(box("sizes")).not_to_be_checked()
        expect(dialog).to_contain_text("Слайд 3: 64 → 76 px")
        expect(dialog.locator(".song-sample")).to_have_count(2)
        capture(page, shots, f"size-{w}")
        page.keyboard.press("ArrowUp")
        expect(box("letters")).to_be_checked()
        if w in (1920, 390):
            page.evaluate("window.feed.close()")
            expect(save).to_be_disabled()
            capture(page, shots, f"offline-{w}")
            expect(save).to_be_enabled()
    page.set_viewport_size(dict(width=1366, height=768))
    option("Оформление").click()
    for kind in ("fonts", "overflow"):
        expect(box(kind)).not_to_be_checked()
    option("Связанная").click()
    expect(dialog).to_contain_text("Слова ведутся в Agape")
    expect(dialog.get_by_role("checkbox")).to_have_count(0)
    option("Единый").click()
    box("sizes").check()
    expect(save).to_contain_text("4 песни")
    page.route("**/api/commands", lambda route: route.abort(), times=1)
    save.click()
    expect(dialog.get_by_role("alert")).to_be_visible()
    expect(box("sizes")).to_be_checked()
    assert state(api)["plan"] == before["plan"]
    capture(page, shots, "failed")
    save.click()
    expect(dialog).to_contain_text("Исправлено песен: 4")
    expect(option("Маяк")).to_have_count(0)
    expect(option("Сборник")).to_have_count(0)
    expect(option("переводом")).to_be_visible()
    changed = state(api)
    assert changed["program"] == before["program"] and changed["outputs"] == before["outputs"]
    assert [s["text"] for s in changed["plan"]] == ["Бог ведёт домой", "Два слова", "Бog, мир ABC!"]
    assert changed["plan"][0]["style"]["composition"]["primary"]["runs"] == [dict(start=4, end=9, bold=True)]
    assert len(reads) == 1
    capture(page, shots, "saved")
    page.keyboard.press("Escape")
    expect(dialog).to_have_count(0)
    service(False)
    restore(page, before, shots)
    trigger.click()
    option("переводом").click()
    dialog.get_by_role("button", name="Открыть в сетке").click()
    expect(dialog).to_have_count(0)
    assert "переводом" in state(api)["title"]
    assert state(api)["program"] == before["program"]
    catalog.get_by_role("button", name="Материалы", exact=True).click()
    page.evaluate("""() => {
      localStorage.setItem('efir-show-library','true')
      window.dispatchEvent(new Event('storage'))
    }""")
    catalog.get_by_role("button", name="Библиотека · Просмотр и корзина").click()
    catalog.get_by_role("button", name="Проверить песни…").click()
    expect(listing).to_be_focused()
    page.keyboard.press("Escape")
    expect(dialog).to_have_count(0)
    catalog.get_by_role("button", name="Песни", exact=True).click()
    for width in (1920, 390):
        page.set_viewport_size(dict(width=width, height=844))
        page.route("**/api/songs/care", lambda route: route.fulfill(
            json=dict(library_id=before["library_id"], catalog_version=0, songs=[])), times=1)
        trigger.click()
        expect(dialog).to_contain_text("Замечаний нет")
        expect(save).to_be_disabled()
        capture(page, shots, f"empty-{width}")
        page.mouse.click(2, 2)
        expect(dialog).to_have_count(0)
    close_feeds(page)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--dist", type=Path, required=True)
    parser.add_argument("--shots", type=Path)
    args = parser.parse_args()
    if args.shots:
        args.shots.mkdir(exist_ok=True, parents=True)
    with preview(args.dist.resolve()) as url, sync_playwright() as pw:
        browser = pw.chromium.launch(channel="chrome")
        page = browser.new_page(base_url=url, viewport=dict(width=1920, height=1080), reduced_motion="reduce")
        page.set_default_timeout(6000)
        track_feeds(page)
        errors = []
        page.on("pageerror", lambda error: errors.append(str(error)))
        try:
            check(page, args.shots)
            assert not errors, errors
        except Exception:
            capture(page, args.shots, "failure")
            raise
        finally:
            page.context.close()
            browser.close()
    print("Проверены замечания, группы, отказ сети, программа и возврат версии.")
