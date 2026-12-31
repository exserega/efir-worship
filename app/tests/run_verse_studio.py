"""Ручки масштабирования и темы Писания на временной базе."""
import argparse
from pathlib import Path

from playwright.sync_api import expect, sync_playwright
from run_editor_browser import preview, send


def run(page, shots):
    api = page.request

    def state():
        return api.get("/api/state").json()

    def shot(name, node=page):
        node.screenshot(path=shots / (name + ".png"))

    sample = dict(reference="Бытие 1:1", text="В начале сотворил Бог небо и землю.", translation="Пример")
    box = dict(x=145.5, y=161, width=1558, height=105, font="Montserrat", size=80,
               color="#ffffff", align="center", vertical="bottom")
    address = dict(box, x=752.5, y=60.4, width=279, height=85, vertical="center", size=54, text="{{адрес}}")
    layout = dict(width=1920, height=720, primary=box, additional=[address])
    theme = dict(x=5, y=10, width=90, height=80, font="Montserrat", size=80, bold=False,
                 align="center", vertical="center", color="#ffffff", background="#10151d", opacity=90,
                 background_enabled=False, reference="above", reference_size=54,
                 reference_color="#ffffff", show_translation=False, composition=layout)
    send(api, "save_verse_templates", templates={"audience": theme})
    send(api, "arm", value=True)
    send(api, "screen", surface="audience", value=True)
    page.set_viewport_size(dict(width=1280, height=480))
    page.set_content("""<style>body { margin:0; height:100vh; background:
      radial-gradient(ellipse at 28% 115%, #d69858, transparent 60%),
      linear-gradient(122deg,#193b50,#1c5063 52%,#152036) }</style>""")
    media = api.post("/api/media", params={"filename":"Образец.png","scope":"visual"}, data=page.screenshot())
    assert media.ok, media.text()
    send(api, "background", targets="program", asset_id=media.json()["id"], fit="cover")
    before = send(api, "overlay", targets="program", material=dict(title=sample["reference"],kind="scripture",**sample))
    page.set_viewport_size(dict(width=2560, height=1366))
    page.goto("/")
    page.locator("button[aria-controls=output-voice]").click()
    launch = page.get_by_role("button", name="Оформление Писания")
    launch.click()
    editor = page.locator(".verse-designer")
    canvas = editor.locator(".vs-canvas")
    chooser = editor.get_by_label("Выбранное поле")
    number = editor.get_by_label("Размер, px")
    canvas.wait_for()
    page.evaluate("document.fonts.ready")

    def button(label):
        return editor.get_by_role("button", name=label, exact=True)

    def scale(index, edge, factor):
        chooser.select_option(str(index))
        frame = canvas.locator(".canvas-object").nth(index)
        rect = frame.bounding_box()
        hv = frame.locator("[data-edge=" + edge + "]").bounding_box()
        x, y = hv["x"] + hv["width"]/2, hv["y"] + hv["height"]/2
        page.mouse.move(x, y)
        page.mouse.down()
        dx = rect["width"]*(factor-1)*(-1 if "w" in edge else 1)
        dy = rect["height"]*(factor-1)*(-1 if "n" in edge else 1)
        page.mouse.move(x+dx, y+dy, steps=10)
        page.mouse.up()

    def size(index):
        node = canvas.locator(".song-box").nth(index)
        return node.evaluate("el=>parseFloat(getComputedStyle(el).fontSize)")

    chooser.select_option("1")
    shot("initial", editor)
    expect(editor.locator(".vs-strip .vs-swatch")).to_have_count(10)
    expect(canvas.locator(".media-thumbnail img")).to_be_visible()
    background = editor.get_by_label("Фон предпросмотра")
    background.select_option("black")
    expect(canvas.locator(".media-thumbnail")).to_have_count(0)
    for index in (1, 0):
        original = size(index)
        scale(index, "se", .78)
        smaller = size(index)
        assert smaller < original*.9, (index, original, smaller)
        scale(index, "se", 1.36)
        larger = size(index)
        assert larger > original*1.02, (index, original, smaller, larger)
        print(index, original, smaller, larger)
        shot("scaled-" + str(index), editor)
        button("Отменить правку").click()
        assert abs(size(index)-smaller) < .2
        button("Отменить правку").click()
        assert abs(size(index)-original) < .2
    scale(1, "nw", 1.25)
    new_size = float(number.input_value())
    assert new_size > 54
    editor.get_by_label("Границы выделения").select_option("area")
    scale(1, "sw", .87)
    assert float(number.input_value()) < new_size
    button("Отменить правку").click()
    editor.get_by_label("Границы выделения").select_option("text")
    button("Сохранить").click()
    expect(editor).to_have_count(0)
    after = state()
    assert after["program"] == before["program"] and after["outputs"] == before["outputs"]
    stored = after["verse_templates"]["audience"]["composition"]
    assert abs(stored["additional"][0]["size"]-new_size) < .01
    assert stored["primary"] == before["verse_templates"]["audience"]["composition"]["primary"]
    launch.click()
    chooser.select_option("1")
    assert float(number.input_value()) == new_size
    def card(label):
        return editor.locator(".vs-strip").get_by_role("button", name=label, exact=True)

    background.select_option("black")
    card("Книга").hover()
    expect(editor.locator(".vs-help")).to_contain_text("Примерка")
    expect(canvas.locator(".song-box").first).to_have_css("font-style", "italic")
    editor.locator("h2").hover()
    expect(canvas.locator(".song-box").first).to_have_css("font-style", "normal")
    expect(number).to_have_value(str(new_size))
    for label in ("Книга", "Две колонки", "Нижняя треть", "Крупно", "Адрес снизу",
                  "По центру", "Рукопись", "Контур", "Глава и стих", "Адрес сверху"):
        card(label).click()
        expect(canvas.locator(".song-box").first).to_have_text(sample["text"])
        if label == "Глава и стих":
            expect(canvas.locator(".song-box").nth(1)).to_have_text("Бытие")
            expect(canvas.locator(".song-box").nth(2)).to_have_text("1:1")
        else:
            expect(canvas.locator(".song-box").nth(1)).to_contain_text(sample["reference"])
        expect(card(label)).to_have_attribute("aria-pressed", "true")
        expect(editor.get_by_role("checkbox",name="Заливка")).not_to_be_checked()
        expect(canvas.locator(".song-backdrop")).to_have_count(0)
        button("Рамки блоков").click()
        shot(label.replace(" ", "-"), canvas)
        button("Рамки блоков").click()
    button("С фоном").click()
    for label in ("Пергамент", "Сумерки"):
        card(label).click()
        expect(editor.get_by_role("checkbox",name="Заливка")).to_be_checked()
    button("Без фона").click()
    card("Адрес сверху").click()
    for edge, dx, dy in (("se",12,195),("sw",-10,124),("nw",-8,-75),("ne",8,-72)):
        handle = canvas.locator(".canvas-object").first.locator(f"[data-edge={edge}]")
        start = handle.bounding_box()
        x,y = start["x"]+start["width"]/2, start["y"]+start["height"]/2
        original = size(0)
        page.mouse.move(x,y)
        page.mouse.down()
        page.mouse.move(x+dx,y+dy,steps=12)
        assert size(0) > original*1.15, (edge,original,size(0))
        assert canvas.evaluate("""root => {
          const rect = root.getBoundingClientRect()
          const ranges = [...root.querySelectorAll(".song-box")].map(el=>{
            const r = document.createRange()
            r.selectNodeContents(el)
            return r.getBoundingClientRect()
          })
          const outlines = root.querySelectorAll('.song-box,.canvas-object[aria-pressed=false]')
          return [...outlines].every(el=>getComputedStyle(el).outlineStyle==='none') &&
            ranges.every(r=>r.left>=rect.left && r.right<=rect.right && r.bottom<=rect.bottom &&
              r.top>=rect.top) && ranges[1].bottom<=ranges[0].top
        }""")
        shot("held-"+edge,canvas)
        page.mouse.up()
        button("Отменить правку").click()
        assert abs(size(0)-original)<.3
    background.select_option("media")
    card("Книга").click()
    shot("media",editor)
    card("Адрес сверху").click()
    for width, height in ((3440,1440), (1920,1080), (1366,768), (390,844)):
        page.set_viewport_size(dict(width=width, height=height))
        assert editor.evaluate("e=>e.scrollWidth <= e.clientWidth+1")
        first = editor.locator(".vs-strip button").first
        expect(first).to_be_in_viewport(ratio=.98)
        shot("gallery-" + str(width), editor)
    button("Следующие темы").click()
    expect(editor.locator(".vs-strip button").nth(2)).to_be_in_viewport(ratio=.98)
    button("Предыдущие темы").click()
    expect(first).to_be_in_viewport(ratio=.98)
    button("Отмена").click()
    assert state()["verse_templates"] == after["verse_templates"]

    page.set_viewport_size(dict(width=1536, height=864))
    launch.click()
    card("Глава и стих").click()
    page.route("**/api/commands", lambda route: route.fulfill(
        status=422, json={"detail":"Проверка отказа сохранения"}), times=1)
    button("Сохранить").click()
    expect(editor.locator("footer [role=alert]")).to_be_visible()
    expect(canvas.locator(".song-box").nth(2)).to_have_text("1:1")
    assert state()["verse_templates"] == after["verse_templates"]
    shot("save-error", editor)
    button("Сохранить").click()
    expect(editor).to_have_count(0)
    saved = state()
    assert saved["program"] == before["program"] and saved["outputs"] == before["outputs"]
    launch.click()
    expect(canvas.locator(".song-box").nth(2)).to_have_text("1:1")
    expect(canvas.locator(".media-thumbnail img")).to_be_visible()
    button("Отмена").click()
    page.goto("about:blank")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--dist", required=True, type=Path)
    parser.add_argument("--shots", required=True, type=Path)
    args = parser.parse_args()
    args.shots.mkdir(parents=True, exist_ok=True)
    with preview(args.dist.resolve()) as url, sync_playwright() as pw:
        browser = pw.chromium.launch(channel="chrome")
        page = browser.new_context(base_url=url, viewport={"width": 1920, "height": 1080}, reduced_motion="reduce").new_page()
        page.set_default_timeout(5500)
        errors = []
        page.on("pageerror", lambda error: errors.append(str(error)))
        try:
            run(page, args.shots)
            assert not errors, errors
            print("Проверены ручки обоих полей, отмена, сохранение и двенадцать тем.")
        except Exception:
            page.screenshot(path=args.shots / "failure.png")
            print(errors)
            raise
        finally:
            browser.close()
