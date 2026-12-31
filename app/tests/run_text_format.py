"""Плейлист, декор шаблона и четыре строки с эффектами на временной базе."""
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

    first = state()["library"]
    second = send(api, "library", operation=dict(kind="create_presentation", title="Заставка", add_to_plan=True))
    other = second["library"]
    send(api, "add", section="Вступление", material=dict(kind="title", title="Приветствие",
         text="Добро пожаловать", style=dict(theme="original")))
    send(api, "library", operation=dict(kind="insert_presentation",
         plan_id=first["plan_id"], presentation_id=first["presentation_id"]))
    box = dict(font="Lora", size=76, color="#ffffff", bold=True, x=120, y=80, width=1680, height=260)
    text = "Ты дал жизнь, Ты любовь,\nв темноте свет приносишь\nТы надежду даёшь,\nподнимаешь тех кто сломлен"
    send(api, "edit", slide_id="welcome", section="Куплет", material=dict(
        title="Песня", kind="song", text=text, style=dict(composition=dict(width=1920, height=1080, primary=box))))
    send(api, "arm", value=True)
    send(api, "screen", surface="audience", value=True)
    before = send(api, "publish", targets="program", slide_id="welcome")
    page.goto("/")
    trigger = page.locator(".text-quick")
    panel = page.locator(".quick-format")
    trigger.click()
    preview = panel.locator(".format-preview")
    panel.locator("summary").filter(has_text="Эффекты").click()
    for label, metric, prop in (("Контур", "Толщина", "webkitTextStrokeWidth"),
                                 ("Тень", "Размер", "textShadow"),
                                 ("Подложка", "Непрозрачность", "backgroundColor")):
        panel.get_by_role("button", name=label, exact=True).click()
        slider = panel.get_by_label(metric + " · " + label)
        detail = panel.locator(".effect-sample span")
        actual = preview.locator(".song-backdrop" if label == "Подложка" else ".song-box")
        def values():
            return [node.evaluate("(el, prop) => getComputedStyle(el)[prop]", prop) for node in [actual, detail]]
        slider.fill("1")
        low = values()
        slider.fill("100")
        assert all(a != b for a, b in zip(low, values()))
        shot(prop, panel)
    panel.get_by_role("button", name="Плейлист · 2").click()
    expect(panel.locator("[role=status]")).to_have_count(0)

    def covered(node):
        expect(node).to_have_text(text)
        assert node.evaluate("""el => {
          const fill = el.getBoundingClientRect(), range = document.createRange()
          range.selectNodeContents(el)
          const lines = [...range.getClientRects()].filter(rect => rect.width > 1)
          return lines.length === 4 && lines.every(line => line.bottom <= fill.bottom + 2 && line.top >= fill.top - 2)
        }""")

    covered(preview.locator(".song-backdrop"))
    for width, height in ((3440, 1440), (2560, 1440), (1366, 768), (390, 844), (1920, 1080)):
        page.set_viewport_size({"width": width, "height": height})
        assert panel.evaluate("el => el.scrollWidth <= el.clientWidth")
        shot("panel-" + str(width), panel)
    panel.get_by_role("button", name="К плейлисту").click()
    expect(panel).to_have_count(0)
    after = state()
    assert after["program"] == before["program"] and after["outputs"] == before["outputs"]
    assert after["plan"][0]["style"]["composition"]["primary"]["height"] == 260
    send(api, "publish", targets="program", slide_id="welcome")
    output = page.context.new_page()
    output.goto("/display/audience")
    output.evaluate("document.fonts.ready")
    shot("output", output)
    covered(output.locator(".song-backdrop").first)
    output.close()
    current = send(api, "library", operation=dict(kind="open_presentation",
                   presentation_id=other["presentation_id"], item_id=other["item_id"]))
    assert "composition" not in current["plan"][0]["style"]
    assert current["plan"][0]["style"]["effects"]["outline"]["amount"] == 100
    page.reload()
    trigger.click()
    expect(preview.locator(".title-marker")).to_be_visible()
    expect(preview.locator("h2")).to_have_text("Приветствие")
    preview.locator("h2").click()
    panel.get_by_label("Размер, px").fill("126")
    shot("decor", panel)
    panel.get_by_role("button", name="Слайд", exact=True).click()
    panel.get_by_role("button", name="К слайду").click()
    expect(panel).to_have_count(0)
    style = state()["plan"][0]["style"]
    assert style.pop("label_format") == {"size": 126}
    assert style == current["plan"][0]["style"]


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
            print("Проверены эффекты, плейлист и оформление заставки.")
        except Exception:
            page.screenshot(path=args.shots / "failure.png")
            print(errors)
            raise
        finally:
            browser.close()
