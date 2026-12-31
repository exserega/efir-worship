"""Управление отсчётом и графика таймера на временном сервере."""

import argparse
import re
from pathlib import Path

from playwright.sync_api import expect, sync_playwright
from run_editor_browser import preview, send
from timer_seek import check_seek


def check(page, shots):
    api = page.request
    send(api, "publish", targets="program", slide_id="verse-1")
    send(api, "screen", surface="audience", value=True)
    send(api, "screen", surface="obs", value=True)
    page.add_init_script("""{
      const Socket = window.WebSocket
      window.WebSocket = class extends Socket {
        constructor(...args) {
          super(...args)
          if (new URL(args[0]).pathname === '/ws') window.feed = this
        }
      }
    }""")
    page.goto("/")
    page.locator(".dock-tabs").get_by_title("Таймеры", exact=True).click()
    panel = page.locator(".timer-panel")
    row = panel.locator(".show-timer").first

    def shot(name):
        if shots:
            panel.screenshot(path=shots / (name + ".png"))

    def button(name):
        return panel.get_by_role("button", name=name, exact=True)

    def state():
        return api.get("/api/state").json()

    def deadline():
        return state()["timers"][0]["ends_at_ms"]

    def command(name):
        with page.expect_response("**/api/commands") as result:
            button(name).click()
        assert result.value.ok, result.value.text()
        expect(row.locator(".timer-toggle")).to_be_enabled()

    for width in (390, 1920):
        page.set_viewport_size(dict(width=width, height=1080))
        expect(panel.get_by_text("Добавьте таймер", exact=False)).to_be_visible()
        shot("empty-" + str(width))
    button("Добавить таймер").click()
    panel.get_by_label("Название таймера").fill("Проповедь")
    command("Добавить таймер")
    expect(row.locator("output")).to_have_text("4:00")
    expect(button("Убавить время")).to_be_enabled()
    expect(row.get_by_label("Шаг в секундах")).to_have_value("15")
    start = button("Старт").bounding_box()
    for name in ("Зал", "Сцена", "OBS"):
        command(name)
        expect(button(name)).to_have_attribute("aria-pressed", "true")
    expect(button("Зал")).to_have_attribute("data-visible", "true")
    expect(button("Сцена")).to_have_attribute("aria-description", "Подготовлен")
    assert start == button("Старт").bounding_box()
    assert deadline() is None
    audience = page.context.new_page()
    audience.goto("/display/audience")
    overlay = page.context.new_page()
    overlay.goto("/display/obs")
    for target in [page.locator(".live-screen"), audience, overlay]:
        digits = target.locator(".output-countdown")
        expect(digits).to_have_text("4:00")
        expect(digits).to_have_attribute("data-background", "false")
        assert digits.locator("strong").evaluate("d=>getComputedStyle(d).backgroundColor") == "rgba(0, 0, 0, 0)"
    page.bring_to_front()
    if shots:
        audience.screenshot(path=shots / "digits.png")
    check_seek(page, row, overlay, state, command, shot)
    command("Старт")
    expect(row).to_have_attribute("data-status", "running")
    end = deadline()
    command("Добавить время")
    assert deadline() == end + 15000
    step = row.get_by_label("Шаг в секундах")
    step.fill("37")
    step.press("Enter")
    command("Убавить время")
    assert deadline() == end - 22000
    expect(overlay.locator(".output-countdown")).to_have_text(re.compile(r"3:[23]\d"))
    shot("running")
    button("Изменить таймер «Проповедь»").click()
    revision = state()["revision"]
    button("Снизу слева").click()
    panel.get_by_label("Фон цифр").check()
    for _ in range(10):
        panel.get_by_label("Размер", exact=True).press("ArrowRight")
    assert state()["revision"] == revision
    expect(audience.locator(".output-countdown")).to_have_attribute("data-position", "top-right")
    shot("edit")
    page.route("**/api/commands", lambda r: r.fulfill(status=400, json={"detail": "Не удалось сохранить таймер"}), times=1)
    button("Сохранить").click()
    expect(page.get_by_text("Не удалось сохранить таймер", exact=False).first).to_be_visible()
    expect(panel.get_by_label("Фон цифр")).to_be_checked()
    command("Сохранить")
    assert deadline() == end - 22000
    for target in [page.locator(".live-screen"), audience, overlay]:
        digits = target.locator(".output-countdown")
        expect(digits).to_have_attribute("data-position", "bottom-left")
        expect(digits).to_have_attribute("data-background", "true")
        assert digits.evaluate("""d=>{
          const r=d.getBoundingClientRect(), b=d.firstChild.getBoundingClientRect()
          return Math.abs(r.left-b.left)<1 && Math.abs(r.bottom-b.bottom)<1
            && d.style.fontSize==='5cqw' && !d.innerText.includes("Проповедь")
        }""")
    if shots:
        audience.screenshot(path=shots / "audience.png")
        overlay.screenshot(path=shots / "obs.png")
    command("Пауза")
    expect(row).to_have_attribute("data-status", "paused")
    command("Продолжить")
    step.fill("999")
    command("Убавить время")
    expect(row.locator("output")).to_have_text("0:00")
    expect(overlay.locator(".output-countdown")).to_have_text("0:00")
    command("Сброс")
    expect(row.locator("output")).to_have_text("4:00")
    def edit_position():
        button("Изменить таймер «Проповедь»").click()

    sample = panel.locator(".timer-sample")
    frame = sample.locator(".output-countdown")
    edit_position()
    sample.press("ArrowRight")
    expect(frame).to_have_attribute("data-position", "free")
    sample.press("Escape")
    assert "offset" not in state()["timers"][0]["style"]
    edit_position()
    expect(button("Снизу слева")).to_have_attribute("aria-pressed", "true")
    size = panel.get_by_label("Размер", exact=True)
    revision = state()["revision"]

    def resize(edge, amount):
        button("По центру").click()
        size.fill("5")
        handle = sample.locator(f"[data-edge={edge}]")
        handle.scroll_into_view_if_needed()
        initial = frame.locator("strong").bounding_box()
        corner = handle.bounding_box()
        x, y = corner["x"] + corner["width"]/2, corner["y"] + corner["height"]/2
        page.mouse.move(x, y)
        page.mouse.down()
        page.mouse.move(x + (-amount if "w" in edge else amount), y + (-amount if "n" in edge else amount), steps=4)
        updated = frame.locator("strong").bounding_box()
        assert (updated["width"] - initial["width"]) * amount > 0, edge
        for axis, dimension, reverse in [("x", "width", "w"), ("y", "height", "n")]:
            def fixed(rect):
                return rect[axis] + (rect[dimension] if reverse in edge else 0)
            assert abs(fixed(updated) - fixed(initial)) < 1, (edge, initial, updated)
        page.mouse.up()

    for edge in ("nw", "ne", "sw", "se"):
        resize(edge, 11)
        resize(edge, -7)
    resize("nw", 100)
    expect(size).to_have_value("10")
    resize("se", -100)
    expect(size).to_have_value("3")
    shot("minimum")
    assert state()["revision"] == revision
    sample.press("Escape")
    edit_position()
    expect(size).to_have_value("5")
    panel.get_by_label("Длительность, сек").fill("3600")
    command("Сохранить")
    command("Старт")
    deadline_before_drag = deadline()
    revision = state()["revision"]
    edit_position()
    resize("nw", 100)
    expect(size).to_have_value("10")
    box = sample.bounding_box()
    grab = frame.locator("strong").bounding_box()
    page.mouse.move(grab["x"] + grab["width"]/2, grab["y"] + grab["height"]/2)
    page.mouse.down()
    page.mouse.move(box["x"] + box["width"]/2, box["y"] + box["height"]/2, steps=5)
    expect(sample.locator("[data-active=true]")).to_have_count(2)
    shot("guides")
    page.mouse.move(box["x"] + box["width"] + 18, box["y"] + box["height"] + 10)
    page.mouse.up()
    expect(sample.locator(".timer-guide-x")).to_have_count(0)
    sample.press("ArrowLeft")
    sample.press("Shift+ArrowUp")
    shot("free")
    assert state()["revision"] == revision
    expect(audience.locator(".output-countdown")).to_have_attribute("data-position", "bottom-left")
    command("Сохранить")
    assert deadline() == deadline_before_drag
    assert state()["timers"][0]["style"]["size"] == 10
    assert state()["timers"][0]["style"]["offset"] == {"x": 99.5, "y": 95}
    page.set_viewport_size(dict(width=390, height=1080))
    edit_position()
    expect(frame).to_have_attribute("data-position", "free")
    shot("free-narrow")
    button("По центру").click()
    expect(frame).to_have_attribute("data-position", "middle-center")
    sample.press("Escape")
    page.set_viewport_size(dict(width=1920, height=1080))
    for target, height in ((audience, 1080), (overlay, 720)):
        target.set_viewport_size(dict(width=1920, height=height))
        view = target.locator(".output-countdown")
        expect(view).to_have_attribute("data-position", "free")
        expect(view.locator("[data-edge]")).to_have_count(0)
        target.evaluate("() => {window.realNow = performance.now}")
        for seconds, label in [(3600, "1:00:00"), (3599, "59:59")]:
            # Часы показа идут от performance.now. Запас 400 мс больше допуска сверки с сервером.
            target.evaluate("now => {performance.now = () => now - performance.timeOrigin}",
                            deadline_before_drag - seconds * 1000 + 400)
            expect(view).to_have_text(label)
            assert view.evaluate("""el => {
              const f = el.getBoundingClientRect(), b = el.firstChild.getBoundingClientRect()
              return b.left >= f.left && b.top >= f.top && b.right <= f.right && b.bottom <= f.bottom
                && Math.abs((b.left-f.left)/(f.width-b.width) - .995) < .001
                && Math.abs((b.top-f.top)/(f.height-b.height) - .95) < .001
            }""")
            if shots:
                target.screenshot(path=shots / f"edge-{height}-{seconds}.png")
        target.evaluate("() => {performance.now = window.realNow}")
    send(api, "screen", surface="stage", value=True)
    send(api, "stage_layout", mode="timer", next_slide=False)
    stage = page.context.new_page()
    stage.goto("/display/stage")
    stage_digits = stage.locator(".timer-stage .output-countdown strong")
    expect(stage_digits).to_be_visible()
    assert stage_digits.evaluate("""el => {
      const r = el.getBoundingClientRect()
      return Math.abs(r.left + r.right - innerWidth) < 2 && Math.abs(r.top + r.bottom - innerHeight) < 2
    }""")
    stage.close()
    page.bring_to_front()
    command("Сброс")
    edit_position()
    button("Сверху справа").click()
    command("Сохранить")
    assert "offset" not in state()["timers"][0]["style"]
    before = state()
    for width in [1920, 390]:
        page.set_viewport_size(dict(width=width, height=1080))
        edit = button("Изменить таймер «Проповедь»")
        edit.focus()
        edit.press("Enter")
        panel.get_by_label("Название таймера").fill("О" * 100)
        page.keyboard.press("Escape")
        expect(edit).to_be_focused()
        page.evaluate("window.feed.close()")
        expect(button("Старт")).to_be_disabled()
        expect(button("Старт")).to_be_enabled()
    assert state() == before
    for width in (280, 297, 298, 307, 340, 341, 376, 383, 384, 508):
        panel.evaluate("(p,w)=>{p.style.width=w+'px';p.parentElement.style.width=w+'px'}", width)
        assert panel.evaluate("p=>p.scrollWidth<=p.clientWidth"), width
        assert step.evaluate("b=>b.scrollWidth<=b.clientWidth"), width
        assert row.evaluate("""p=>Array.from(p.querySelectorAll('button,input')).every(b=>
          b.offsetHeight>=24 && b.offsetWidth>=24 && b.scrollWidth<=b.clientWidth+1)"""), width
    edit_position()
    panel.get_by_role("combobox", name="Режим").select_option("clock")
    panel.get_by_label("До времени суток").fill("10:00")
    command("Сохранить")
    expect(row.locator("output")).to_have_text("До 10:00")
    expect(row.get_by_role("slider", name="Остаток таймера")).to_have_count(0)
    expect(row.locator(".timer-digits")).to_have_count(0)
    expect(button("Убавить время")).to_be_disabled()
    edit_position()
    page.once("dialog", lambda dialog: dialog.accept())
    button("Удалить Проповедь").click()
    expect(row).to_have_count(0)
    expect(overlay.locator(".output-countdown")).to_have_count(0)
    assert state()["program"]["base"] == before["program"]["base"]
    for target in (audience, overlay, page):
        target.goto("about:blank")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--dist", type=Path, required=True)
    parser.add_argument("--shots", type=Path)
    args = parser.parse_args()
    with preview(args.dist.resolve()) as address, sync_playwright() as pw:
        browser = pw.chromium.launch(channel="chrome")
        context = browser.new_context(base_url=address, viewport=dict(width=1920, height=1080), reduced_motion="reduce")
        page = context.new_page()
        page.set_default_timeout(5000)
        errors = []
        context.on("weberror", lambda e: errors.append(str(e.error)))
        check(page, args.shots)
        context.close()
        assert not errors, errors
        browser.close()
    print("Таймеры и выходы проверены.")
