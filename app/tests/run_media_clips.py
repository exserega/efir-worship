"""Выставление точек по позиции, сохранение и запуск на временном пульте."""
import argparse
import subprocess
from pathlib import Path
from tempfile import TemporaryDirectory

from playwright.sync_api import expect, sync_playwright
from run_media_menu import populate_media, preview, track_feeds, close_feeds


def check_pattern(page, shelf, shots):
    toggle = shelf.get_by_role("button", name="Полосы под миниатюрами медиа")
    thumbs = shelf.locator("button.media-tile .media-thumb")

    def verify(striped):
        expect(toggle).to_have_attribute("aria-pressed", str(striped).lower())
        expect(thumbs).to_have_count(3)
        images = thumbs.evaluate_all("els => els.map(el => getComputedStyle(el).backgroundImage)")
        pattern = "repeating-linear-gradient" if striped else "conic-gradient"
        assert all(pattern in image for image in images), images

    before = page.request.get("/api/state").json()
    verify(False)
    toggle.click()
    verify(True)
    shelf.screenshot(path=shots / "stripes.png")
    shelf.get_by_label("Список медиа").click()
    expect(toggle).to_have_count(0)
    shelf.get_by_label("Плитки медиа").click()
    verify(True)
    page.reload()
    verify(True)
    toggle.press("Space")
    verify(False)
    after = page.request.get("/api/state").json()
    assert all(before[key] == after[key] for key in ("program", "outputs", "revision"))


def exercise(page, shots):
    api = page.request
    populate_media(api)
    with TemporaryDirectory() as folder:
        source = Path(folder) / "Проверка.wav"
        subprocess.run(["ffmpeg", "-loglevel", "error", "-f", "lavfi", "-i", "sine=frequency=240",
                        "-t", "6", str(source)], check=True)
        response = api.post("/api/media", params=dict(scope="audio", filename=source.name, audio_duration=6),
                            data=source.read_bytes())
        assert response.ok, response.text()
    before = api.get("/api/state").json()
    track_feeds(page)
    page.goto("/")
    shelf = page.locator("#media-shelf")
    dialog = page.locator(".cue-inspector")
    video = page.locator('button.media-tile[title$=".mp4"]')
    audio = page.locator(".audio-tracks button.catalog-row").first
    button = lambda name: dialog.get_by_role("button", name=name, exact=True)
    page.set_default_timeout(5000)

    def open_file(row):
        row.click(button="right")
        page.get_by_role("menuitem", name="Свойства…").click()
        expect(button("Задать точку выхода")).to_be_enabled()

    def save():
        button("Сохранить").click()
        expect(dialog).to_have_count(0)

    def position(seconds):
        dialog.locator(".cue-scrub input").evaluate("""(input,seconds) => {
            Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,String(seconds))
            input.dispatchEvent(new Event('input',{bubbles:true}))
        }""", seconds)

    expect(video).to_be_visible()
    search = shelf.get_by_label("Найти медиафайл")
    frame = shelf.bounding_box()
    rect = search.bounding_box()
    assert abs(rect["x"]+rect["width"]/2-frame["x"]-frame["width"]/2)<3
    assert rect["y"] > frame["y"]+frame["height"]-44
    search.fill("Қош")
    expect(page.locator("button.media-tile")).to_have_count(1)
    search.fill("")
    check_pattern(page, shelf, shots)
    shelf.get_by_label("Список медиа").click()
    expect(shelf.locator(".media-list")).to_be_visible()
    shelf.get_by_label("Плитки медиа").click()
    shelf.screenshot(path=shots/"shelf.png")
    divider = page.get_by_role("separator", name="Высота медиатеки")
    box = divider.bounding_box()
    x, y = box["x"] + box["width"] / 2, box["y"] + box["height"] / 2
    page.mouse.move(x, y)
    page.mouse.down()
    page.mouse.move(x, 60, steps=8)
    page.mouse.up()
    assert shelf.bounding_box()["height"] > 800
    page.screenshot(path=shots/"tall.png")
    divider.press("Enter")
    assert shelf.bounding_box()["height"] < 550

    def drag(handle, dx, dy):
        rect = dialog.locator(".crop-source").bounding_box()
        edge = dialog.locator(f'[data-edge="{handle}"]').bounding_box()
        x, y = edge["x"] + edge["width"]/2, edge["y"] + edge["height"]/2
        page.mouse.move(x, y)
        page.mouse.down()
        page.mouse.move(x+dx*rect["width"], y+dy*rect["height"], steps=8)
        page.mouse.up()

    photo = page.locator("button.media-tile").first
    photo.click(button="right")
    page.get_by_role("menuitem", name="Свойства…").click()
    button("Обрезать").click()
    drag("nw", .16, .1)
    drag("se", -.23, -.22)
    drag("move", .07, .05)
    dialog.screenshot(path=shots/"crop-photo.png")
    page.keyboard.press("Escape")
    expect(dialog.locator(".crop-window")).to_have_count(0)
    expect(button("Сохранить")).to_be_disabled()
    button("Обрезать").click()
    drag("n", 0, .5)
    button("Готово").click()
    button("Показ").click()
    dialog.get_by_label("Масштаб", exact=True).select_option("contain")
    dialog.screenshot(path=shots/"result-photo.png")
    expect(dialog.locator(".cue-preview [data-crop=true]")).to_have_count(1)
    rendered = dialog.locator(".cue-preview img").last.bounding_box()
    full = dialog.locator(".cue-sample").bounding_box()
    assert abs(rendered["width"] - full["width"]) < 1
    assert abs(rendered["height"] / rendered["width"] - 320/360) < .01
    save()
    thumbnail = photo.locator(".media-thumb [data-crop=true][data-fit=contain] > img")
    expect(thumbnail).to_be_visible()
    assert thumbnail.evaluate("img => getComputedStyle(img).clipPath.startsWith('inset(')")
    photo.screenshot(path=shots/"cropped-tile.png")

    for row, name, start, end in [(video,"video",.4,1.6),(audio,"audio",1,3)]:
        open_file(row)
        end_label = dialog.get_by_label("Точка выхода", exact=True)
        expect(end_label).to_have_value("00:02,000" if name=="video" else "00:06,000")
        rail = dialog.locator(".cue-scrub input")
        bounds = rail.bounding_box()
        page.mouse.click(bounds["x"]+bounds["width"]*.25,bounds["y"]+bounds["height"]/2)
        button("Задать точку входа").click()
        expect(dialog.get_by_label("Точка входа", exact=True)).to_have_value(dialog.locator(".cue-transport output").first.inner_text())
        slider = dialog.get_by_role("slider", name="Начало фрагмента")
        handle = slider.bounding_box()
        page.mouse.move(handle["x"]+4,handle["y"]+6)
        page.mouse.down()
        page.mouse.move(bounds["x"]+bounds["width"]*.12,handle["y"]+6,steps=6)
        page.mouse.up()
        assert .10 < float(slider.get_attribute("aria-valuenow"))/float(rail.get_attribute("max")) < .14
        button("Сбросить границы").click()
        if name=="video":
            button("Смотреть").click()
            page.wait_for_function("document.querySelector('.cue-preview video').currentTime > .5")
            button("Задать точку выхода").click()
            expect(end_label).to_have_value(dialog.locator(".cue-transport output").first.inner_text())
            button("Сбросить границы").click()
        button("К концу").click()
        button("Задать точку выхода").click()
        expect(end_label).to_have_value("00:02,000" if name=="video" else "00:06,000")
        position(start)
        button("Задать точку входа").click()
        position(end)
        button("Задать точку выхода").click()
        position(start+.2)
        button("Добавить метку").click()
        button("Метки").click()
        dialog.get_by_label("Название метки 1").fill("Начало куплета")
        dialog.get_by_label("Цвет метки 1").select_option("gold")
        dialog.screenshot(path=shots/(name+"-markers.png"))
        button("Воспроизведение").click()
        expect(dialog.get_by_label("Точка входа", exact=True)).to_have_value("00:00,400" if name=="video" else "00:01,000")
        expect(end_label).to_have_value("00:01,600" if name=="video" else "00:03,000")
        dialog.get_by_label("Скорость, ×").fill("2")
        dialog.screenshot(path=shots/(name+"-timing.png"))
        if name=="video":
            button("Показ").click()
            button("Обрезать").click()
            drag("n", 0, .12)
            drag("e", -.27, 0)
            dialog.screenshot(path=shots/"crop-video.png")
            button("Готово").click()
            dialog.get_by_label("Поворот").select_option("90")
            dialog.screenshot(path=shots/"transform.png")
            button("Коррекция").click()
            dialog.get_by_role("combobox", name="Предустановка", exact=True).select_option(label="Мягкий фон")
            dialog.get_by_label("Размытие, пкс", exact=True).fill("3")
            dialog.get_by_placeholder("Название предустановки").fill("Мягче")
            button("Добавить").click()
            dialog.screenshot(path=shots/"looks.png")
        save()
        open_file(row)
        button("Метки").click()
        expect(dialog.get_by_label("Название метки 1")).to_have_value("Начало куплета")
        if name=="video":
            button("Коррекция").click()
            look = dialog.get_by_role("combobox", name="Предустановка", exact=True)
            expect(look.locator("option:checked")).to_have_text("Мягче")
        button("Закрыть").click()
        expect(dialog).to_have_count(0)
    after = api.get("/api/state").json()
    assert before["program"] == after["program"] and before["outputs"] == after["outputs"]
    audio.click()
    player = page.locator(".audio-player audio")
    expect(player).to_have_js_property("playbackRate",2)
    expect(player).to_have_js_property("paused",False)
    assert player.evaluate("a=>a.currentTime") >= .99
    expect(player).to_have_js_property("paused",True)
    assert 2.99 <= player.evaluate("a=>a.currentTime") < 3.2
    open_file(audio)
    button("Воспроизведение").click()
    dialog.get_by_label("По окончании").select_option("loop")
    dialog.get_by_label("Задержка, с").fill("0.8")
    save()
    audio.click()
    page.locator("#output-audio .effect-status button").click()
    page.wait_for_timeout(1000)
    expect(player).to_have_js_property("paused", True)
    audio.click()
    expect(player).to_have_js_property("paused", False)
    page.wait_for_timeout(1300)
    assert player.evaluate("a=>!a.paused && a.currentTime>=1 && a.currentTime<3")
    shelf.get_by_label("Полосы под миниатюрами медиа").click()
    expect(player).to_have_js_property("paused", False)
    video.click()
    page.wait_for_function("""async () => (await (await fetch('/api/state')).json()).program.media?.asset.options?.rate===2""")
    options = api.get("/api/state").json()["program"]["media"]["asset"]["options"]
    assert (options["start"], options["stop"], options["blur"]) == (.4, 1.6, 3)
    assert abs(options["crop"][0]-12)<.3 and abs(options["crop"][1]-27)<.3
    video.click(button="right")
    page.get_by_role("menuitem", name="Упорядочить по").click()
    page.get_by_role("menuitemradio", name="Длительности фрагмента").click()
    expect(page.locator("button.media-tile").first).to_have_attribute("title", video.get_attribute("title"))
    close_feeds(page)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--dist", type=Path, required=True)
    parser.add_argument("--shots", type=Path, required=True)
    args = parser.parse_args()
    args.shots.mkdir(parents=True, exist_ok=True)
    with preview(args.dist.resolve()) as address, sync_playwright() as pw:
        browser = pw.chromium.launch(channel="chrome", args=["--mute-audio"])
        page = browser.new_page(base_url=address, viewport=dict(width=1920, height=1080))
        exercise(page, args.shots)
        browser.close()
    print("Проверены фрагменты, метки, коррекция, сортировка и сохранение кадра.")
