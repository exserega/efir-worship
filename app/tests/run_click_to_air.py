"""Показ одним нажатием, снятие повторным и отметки «в эфире» у стихов, файлов и слайдов."""
import argparse
from pathlib import Path

from playwright.sync_api import expect, sync_playwright
from run_editor_browser import prepare, preview, send
from run_media_menu import populate_media


def double_click(page, tile):
    """Двойной щелчок с паузой человека: команда первого нажатия успевает завершиться."""
    box = tile.bounding_box()
    page.mouse.move(box["x"] + box["width"] / 2, box["y"] + box["height"] / 3)
    for count in (1, 2):
        page.mouse.down(click_count=count)
        page.mouse.up(click_count=count)
        page.wait_for_timeout(180)


def check_slides(page, program):
    slide = page.locator("#deck-slide-prayer")
    double_click(page, slide)
    expect(slide.locator(".on-output")).to_be_visible()
    assert program()["base_id"] == "prayer"
    slide.click()
    expect(slide.locator(".on-output")).to_have_count(0)
    assert program()["base_id"] is None
    slide.click()
    expect(slide.locator(".on-output")).to_be_visible()


def check_media(page, program, shots):
    api = page.request
    shelf = page.locator("#media-shelf")
    tiles = shelf.locator("button.media-tile")
    photo = shelf.locator('button.media-tile[title$=".png"], button.media-tile[title$=".jpg"]').first
    clip = shelf.locator('button.media-tile[title$=".mp4"]').first
    badge = photo.locator(".media-live")
    double_click(page, photo)
    # В OBS фон закрыл бы камеру, поэтому туда он выходит только по выбору оператора.
    expect(badge).to_have_text("Зал · Сцена")
    chosen = api.get("/api/state").json()["preferences"]
    send(api, "save_preferences", preferences={**chosen, "obs_background": True})
    expect(badge).to_have_text("Зал · Сцена · OBS")
    send(api, "save_preferences", preferences=chosen)
    expect(badge).to_have_text("Зал · Сцена")
    assert photo.get_attribute("title").startswith("Снять с экрана")
    shelf.screenshot(path=shots / "media-live.png")
    # Другой масштаб применяется щелчком, следующий щелчок снимает файл.
    shelf.get_by_label("Масштаб фона").select_option("cover")
    photo.click()
    expect(photo).to_have_attribute("aria-pressed", "true")
    expect(photo).to_be_enabled()
    assert program()["media"]["fit"] == "cover"
    photo.click()
    expect(badge).to_have_count(0)
    assert program()["media"] is None
    # Удержанный выход показывает прежний файл, программа уже другой.
    photo.click()
    expect(badge).to_be_visible()
    send(api, "freeze", targets=["audience"], value=True)
    clip.click()
    expect(clip.locator(".media-live")).to_have_text("Сцена")
    expect(badge).to_have_text("Зал")
    send(api, "freeze", targets=["audience"], value=False)
    expect(badge).to_have_count(0)
    send(api, "black", targets=["audience", "stage", "obs"], value=True)
    expect(clip.locator(".media-live")).to_have_text("В программе")
    send(api, "black", targets=["audience", "stage", "obs"], value=False)
    shelf.get_by_label("Список медиа").click()
    expect(clip.locator(".media-live")).to_be_visible()
    shelf.get_by_label("Плитки медиа").click()
    tiles.first.focus()
    before = program()
    page.keyboard.press("ArrowRight")
    expect(tiles.nth(1)).to_be_focused()
    page.keyboard.press("Home")
    expect(tiles.first).to_be_focused()
    assert program() == before


def check_bible(page, program, shots):
    page.get_by_title("Открыть Библию (Ctrl+K)").click()
    desk = page.locator(".bible-workspace")
    tiles, live = desk.locator(".bw-tile"), desk.locator(".bw-tile[data-live=true]")
    take = desk.locator(".bw-show")

    def verse():
        return (program()["overlay"] or {}).get("reference", "").split(" · ")[0]

    height = tiles.nth(1).bounding_box()["height"]
    tiles.nth(1).click()
    expect(tiles.nth(1).locator(".bw-live")).to_have_text("Зал · Сцена · OBS")
    assert verse() == "Иоанна 3:2" and tiles.nth(1).bounding_box()["height"] == height
    expect(take).to_have_text("Снять с экрана")
    tiles.nth(1).click()
    expect(live).to_have_count(0)
    assert program()["overlay"] is None and program()["base_id"] == "prayer"
    double_click(page, tiles.nth(0))
    expect(live).to_have_count(1)
    assert verse() == "Иоанна 3:1"
    tiles.nth(2).click(button="right")
    expect(desk.locator(".bw-actions strong")).to_have_text("Иоанна 3:3")
    assert verse() == "Иоанна 3:1"
    page.keyboard.press("ArrowRight")
    page.keyboard.press("Enter")
    expect(tiles.nth(3)).to_have_attribute("data-live", "true")
    # «Дальше» справа ведёт за собой центр, в том числе через границу главы.
    page.locator("button[aria-controls='output-voice']").click()
    for number in range(5, 13):
        page.get_by_role("button", name="Следующий стих").click()
        expect(live).to_have_attribute("aria-label", f"Иоанна 3:{number}")
    expect(live).to_be_in_viewport()
    page.get_by_role("button", name="Следующий стих").click()
    expect(live).to_have_attribute("aria-label", "Иоанна 4:1")
    expect(live).to_have_attribute("aria-pressed", "true")
    tiles.nth(1).click(button="right")
    tiles.nth(3).click(modifiers=["Shift"])
    assert verse() == "Иоанна 4:1"
    take.click()
    expect(live).to_have_count(3)
    page.screenshot(path=shots / "bible-range.png")
    page.keyboard.press("Control+k")
    expect(page.locator("#deck-slide-prayer .under-verse")).to_be_visible()
    page.keyboard.press("Control+k")
    expect(live).to_have_count(3)
    expect(desk.locator(".bw-actions strong")).to_have_text("Иоанна 4:2–4")
    take.click()
    expect(live).to_have_count(0)
    assert program()["overlay"] is None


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
            verses = [dict(reference=f"Иоанна {c}:{n}", text=f"Глава {c}, стих {n}. Радость и мир вам.")
                      for c in (3, 4) for n in range(1, 13)]
            assert page.request.post("/api/bible/import", data=dict(translation="Первый", verses=verses)).ok
            prepare(page.request)
            populate_media(page.request)
            page.goto("/")

            def program():
                return page.request.get("/api/state").json()["program"]

            check_slides(page, program)
            check_media(page, program, args.shots)
            check_bible(page, program, args.shots)
        finally:
            page.screenshot(path=args.shots / "last.png")
            browser.close()
        assert not errors, errors
        print("Показ, снятие и отметки эфира проверены.")
