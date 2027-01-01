"""Применение тем, отмена и сохранность текстов и опубликованных снимков."""
import argparse
import subprocess
from tempfile import TemporaryDirectory
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

from run_editor_browser import drag, prepare, preview, send
from run_media_menu import track_feeds
from browser_helpers import close_feeds


def check(page, shots):
    api = page.request
    state = lambda: api.get("/api/state").json()
    prepare(api)
    with TemporaryDirectory() as temp:
        clip = Path(temp) / "sample.mp4"
        subprocess.run(["ffmpeg", "-loglevel", "error", "-f", "lavfi", "-i",
                        "gradients=s=640x360:c0=0x142443:c1=0x6d396f:x0=0:y0=0:x1=550:y1=260",
                        "-t", "2", "-pix_fmt", "yuv420p", "-c:v", "libx264", str(clip)], check=True)
        upload = api.post("/api/media", params={"filename": clip.name}, data=clip.read_bytes())
        assert upload.ok, upload.text()
    send(api, "screen", surface="obs", value=True)
    before = state()
    track_feeds(page)
    response = page.goto("/?capture=manual")
    assert response.headers.get("cache-control") == "no-store"
    dialog = page.get_by_role("dialog", name="Темы", exact=True)
    button = lambda name: dialog.get_by_role("button", name=name, exact=True).first
    editor = page.locator(".theme-studio")
    tool = lambda name: editor.get_by_role("button", name=name, exact=True).first
    rail = lambda name: editor.locator(".editor-rail").get_by_role("button", name=name, exact=True)
    presets = lambda: page.evaluate("JSON.parse(localStorage.getItem('efir-slide-presets-v1')).theme")
    open_themes = page.locator(".operator-bar").get_by_role("button", name="Темы", exact=True)
    scope = dialog.get_by_role("combobox", name="Применить к", exact=True)
    target = dialog.get_by_role("combobox", name="Оформление", exact=True)

    def apply(name):
        with page.expect_response("**/api/commands") as response:
            button(name).click()
        assert response.value.ok, response.value.text()
        expect(dialog).to_have_count(0)
        return state()

    def unchanged(snapshot):
        for key in ("program", "outputs", "stages"):
            assert snapshot.get(key) == before.get(key), key

    open_themes.click()
    button("Сверху").hover()
    for width, height in [(1920, 1080), (2560, 1440), (3440, 1440), (1366, 768), (390, 810)]:
        page.set_viewport_size(dict(width=width, height=height))
        assert dialog.evaluate("el => el.scrollWidth <= el.clientWidth + 1 && el.offsetHeight <= innerHeight")
        if shots:
            page.screenshot(path=shots / f"gallery-{width}.png")
    page.keyboard.press("Escape")
    assert state()["revision"] == before["revision"]
    page.set_viewport_size(dict(width=1366, height=768))
    open_themes.click()
    page.context.set_offline(True)
    close_feeds(page)
    expect(button("Сверху")).to_be_disabled()
    page.context.set_offline(False)
    expect(button("Сверху")).to_be_enabled(timeout=10000)
    assert state()["revision"] == before["revision"]
    button("Изменить Мараната").click()
    expect(editor.locator(".theme-layout")).to_have_count(2)
    # Esc сначала снимает выбор на холсте, затем закрывает нетронутую копию без вопроса.
    page.keyboard.press("Escape")
    expect(editor).to_be_visible()
    page.keyboard.press("Escape")
    expect(editor).to_have_count(0)
    button("Создать тему").click()
    expect(editor.get_by_label("Название")).to_have_value("Новая тема")
    editor.get_by_label("Название").fill("Сверху")
    expect(editor.get_by_role("alert")).to_contain_text("уже занято")
    tool("Темы").click()
    tool("Отбросить правки").click()
    expect(editor).to_have_count(0)
    button("Создать тему").click()
    editor.get_by_label("Название").fill("Основная LED")
    editor.get_by_label("Папка").fill("Воскресенье")
    for width, height in [(1920, 1080), (820, 710), (390, 810), (1366, 768)]:
        page.set_viewport_size(dict(width=width, height=height))
        assert editor.evaluate("el => el.scrollWidth <= el.clientWidth + 1 && el.offsetHeight <= innerHeight")
        if shots:
            editor.screenshot(path=shots / f"create-{width}.png")
    rail("Фон").click()
    editor.get_by_label("Футаж для примерки").select_option(index=1)
    tool("Смотреть футаж").click()
    page.wait_for_function("document.querySelector('.theme-studio .studio-canvas video')?.currentTime > .1")
    assert editor.locator(".studio-canvas video").first.evaluate("v => v.muted")
    tool("Пауза футажа").click()
    rail("Стили").click()
    editor.locator(".look-grid button").nth(1).click()
    tool("Расположение").click()
    expect(editor.get_by_label("Акцент в тексте", exact=True)).to_have_value("word")
    rail("Вставка").click()
    editor.locator(".insert-list").get_by_role("button", name="Надпись").click()
    page.keyboard.type("Пример")
    page.keyboard.press("Escape")
    layer = editor.locator(".studio-canvas [data-frame]").last
    left = layer.evaluate("el => el.style.left")
    drag(page, layer, 32, 30)
    assert layer.evaluate("el => el.style.left") != left
    page.keyboard.press("Control+z")
    assert layer.evaluate("el => el.style.left") == left
    page.keyboard.press("Control+y")
    tool("Эффекты").click()
    tool("Тень").click()
    if shots:
        editor.screenshot(path=shots / "effects.png")
    # Фигуры копируются, скрываются и удаляются из слоёв.
    rail("Слои").click()
    layers = editor.locator(".layer-list .object-list > div")
    count = layers.count()
    page.keyboard.press("Control+d")
    expect(layers).to_have_count(count + 1)
    page.keyboard.press("Delete")
    expect(layers).to_have_count(count)
    page.evaluate("window.storeTheme = Storage.prototype.setItem; Storage.prototype.setItem = () => {throw Error()}; void 0")
    tool("Сохранить").click()
    expect(editor.get_by_role("alert")).to_contain_text("Черновик")
    page.evaluate("Storage.prototype.setItem = window.storeTheme; void 0")
    page.keyboard.press("Control+s")
    expect(editor.locator(".studio-save-status")).to_have_text("Тема сохранена")
    tool("Темы").click()
    expect(button("Основная LED")).to_be_focused()
    preset = page.evaluate("JSON.parse(localStorage.getItem('efir-slide-presets-v1')).theme[0]")
    assert preset["style"]["composition"]["additional"][0]["text"] == ""
    assert "media" not in preset and "sample.mp4" not in str(preset)
    assert preset["style"]["scene"]["objects"][0]["caption"] == "Пример"
    assert preset["style"]["composition"]["primary"]["line_accent"]["target"] == "word"
    assert state()["revision"] == before["revision"]
    # Копия, название с папкой и удаление с подтверждением. Исходная тема не меняется.
    button("Действия · Основная LED").click()
    button("Создать копию").click()
    button("Действия · Основная LED · копия").click()
    button("Название и папка…").click()
    rename = page.locator(".theme-rename")
    rename.get_by_label("Название").fill("Основная LED")
    expect(rename.get_by_role("button", name="Сохранить")).to_be_disabled()
    rename.get_by_label("Название").fill("Вечер")
    rename.get_by_label("Папка").fill("Молодёжь")
    rename.get_by_role("button", name="Сохранить").click()
    expect(dialog.get_by_role("heading", name="Молодёжь")).to_be_visible()
    dialog.get_by_label("Найти тему").fill("вечер")
    expect(dialog.locator(".theme-tile-wrap")).to_have_count(1)
    button("Действия · Вечер").click()
    button("Удалить…").click()
    page.get_by_role("button", name="Оставить", exact=True).click()
    assert len(presets()) == 2
    button("Действия · Вечер").click()
    button("Удалить…").click()
    page.get_by_role("button", name="Удалить тему", exact=True).click()
    dialog.get_by_label("Найти тему").fill("")
    assert presets() == [preset]
    scope.select_option("some")
    changed = apply("Хвоя")
    unchanged(changed)
    assert changed["plan"][0]["style"]["theme"] == "pine"
    assert changed["plan"][1:] == before["plan"][1:]
    with page.expect_response("**/api/commands"):
        page.keyboard.press("Control+z")
    assert state()["plan"] == before["plan"]
    open_themes.click()
    target.select_option("obs")
    scope.select_option("one")
    changed = apply("Снизу")
    unchanged(changed)
    style = changed["plan"][0]["style"]
    assert style["outputs"]["obs"]["composition"]["additional"][0]["text"] == ""
    assert style["composition"] == before["plan"][0]["style"]["composition"]
    close_feeds(page)
    page.reload()
    open_themes.click()
    expect(dialog.get_by_text("Недавние", exact=True)).to_be_visible()
    target.select_option("obs")
    cleared = apply("Снять тему выхода")
    unchanged(cleared)
    assert "outputs" not in cleared["plan"][0]["style"]
    open_themes.click()
    scope.select_option("one")
    target.select_option("obs")
    apply("Чернила")
    open_themes.click()
    scope.select_option("one")
    target.select_option("stage")
    apply("Хвоя")
    open_themes.click()
    scope.select_option("one")
    target.select_option("audience")
    changed = apply("Уголь")
    unchanged(changed)
    send(api, "screen", surface="stage", value=True)
    send(api, "publish", targets="program", slide_id="welcome")
    for surface, theme in (("obs", "ink"), ("audience", "charcoal"), ("stage", "pine")):
        output = page.context.new_page()
        track_feeds(output)
        response = output.goto("/display/" + surface)
        assert response.headers.get("cache-control") == "no-store"
        frame = output.locator(f'.free-frame[data-theme="{theme}"]').first
        expect(frame).to_contain_text("Первая строка")
        expect(frame).to_contain_text("Вторая строка")
        close_feeds(output)
        output.close()
    open_themes.click()
    scope.select_option("one")
    apply("Основная LED")
    assert state()["plan"][0]["style"]["outputs"] == changed["plan"][0]["style"]["outputs"]
    before = state()
    open_themes.click()
    button("Основная LED").click()
    expect(dialog.locator(".theme-confirm")).to_be_visible()
    button("Назад").click()
    button("Изменить Основная LED").click()
    expect(editor.locator(".studio-canvas .scene-art").first).to_contain_text("Пример")
    editor.locator("[data-missing=true] button").first.click()
    tool("Добавить макет из слайда").click()
    expect(editor.locator(".theme-layout")).to_have_count(2)
    tool("Сохранить").click()
    tool("Темы").click()
    button("Основная LED").click()
    if dialog.locator(".theme-confirm").count():
        dialog.locator(".theme-confirm .primary").click()
    expect(dialog).to_have_count(0)
    unchanged(state())
    assert [s["text"] for s in state()["plan"]] == [s["text"] for s in before["plan"]]
    open_themes.click()
    scope.select_option("one")
    page.route("**/api/commands", lambda route: route.fulfill(status=503, json={"detail": "Сбой записи"}), times=1)
    button("Хвоя").click()
    expect(dialog.get_by_role("alert")).to_be_visible()
    expect(scope).to_have_value("one")
    unchanged(apply("Хвоя"))
    close_feeds(page)
    words = "Пример первой длинной строки\nВторая строка текста"
    send(api, "edit", slide_id="welcome", section="Куплет",
         material=dict(title="Образец", kind="song", text=words))
    before = state()
    page.reload()
    open_themes.click()
    button("Изменить Мараната").click()
    rail("Фон").click()
    editor.get_by_label("Футаж для примерки").select_option(index=1)
    tool("Смотреть футаж").click()
    page.wait_for_function("document.querySelector('.theme-studio .studio-canvas video')?.currentTime > .1")
    expect(editor.locator(".studio-canvas .canvas-copy span").last).to_have_css("font-style", "italic")
    if shots:
        editor.screenshot(path=shots / "worship.png")
    tool("Сохранить").click()
    tool("Темы").click()
    scope.select_option("one")
    result = apply("Мараната · копия")
    unchanged(result)
    active = result["plan"][0]
    assert active["text"] == words and not active.get("actions", {}).get("media")
    assert active["style"]["theme"] == "original"
    assert active["style"]["composition"]["primary"]["line_accent"]["target"] == "even"
    for name in ("Свет", "Дыхание", "Импульс", "Села", "Пульс", "Горизонт", "Голос", "В эфире",
                 "Начало", "Письмо", "Вестник", "Ритм", "Бегущая строка", "Перспектива"):
        open_themes.click()
        scope.select_option("one")
        result = apply(name)
        unchanged(result)
        assert result["plan"][0]["text"] == words
    close_feeds(page)
    samples = {"welcome": "Мы собрались вместе, чтобы каждый увидел красоту\nВ этот день нас ждут важные встречи и открытия",
               "prayer": "Короткая фраза", "chorus": "Строка один\nСтрока два"}
    for key, words in samples.items():
        send(api,"edit",slide_id=key,section="Проверка полей",material=dict(title="Пример",kind="song",text=words))
    before = state()
    page.reload()
    for name in ("Сверху","По центру","Снизу"):
        open_themes.click()
        expect(dialog.locator(".theme-options-list section").first).to_contain_text("Стандартные")
        scope.select_option("section")
        button(name).hover()
        page.evaluate("document.fonts.ready")
        if name == "Сверху":
            preview_box = dialog.locator("aside .song-box").first
            assert preview_box.text_content() == samples["welcome"]
            counts = preview_box.evaluate(r"""box => {
              const lines = {}
              const nodes = document.createTreeWalker(box,NodeFilter.SHOW_TEXT)
              while (nodes.nextNode()) {
                const node = nodes.currentNode
                for (const match of node.textContent.matchAll(/\S+/g)) {
                  const word = document.createRange()
                  word.setStart(node, match.index)
                  word.setEnd(node, match.index + match[0].length)
                  const y = word.getBoundingClientRect().top
                  lines[y] = (lines[y] || 0) + 1
                }
              }
              return Object.values(lines)
            }""")
            assert len(counts) == 4 and min(counts) >= 2, counts
            if shots:
                dialog.screenshot(path=shots / "balanced.png")
        result = apply(name)
        unchanged(result)
        for key, words in samples.items():
            item = next(s for s in result["plan"] if s["id"] == key)
            assert item["text"] == words
            layout = item["style"]["composition"]
            box = layout["primary"]
            assert box["balanced"]
            edge = layout["height"] * .075
            expected = {"Сверху":edge, "По центру":(layout["height"]-box["height"])/2,
                        "Снизу":layout["height"]-edge-box["height"]}[name]
            assert abs(box["y"]-expected) < .01
    close_feeds(page)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--dist", type=Path, required=True)
    parser.add_argument("--shots", type=Path)
    args = parser.parse_args()
    with preview(args.dist.resolve()) as address, sync_playwright() as pw:
        browser = pw.chromium.launch(channel="chrome")
        page = browser.new_context(base_url=address, reduced_motion="reduce").new_page()
        page.set_default_timeout(5000)
        issues = []
        page.on("pageerror", lambda error: issues.append(str(error)))
        check(page, args.shots)
        page.context.close()
        browser.close()
        assert not issues, issues
    print("Темы, отдельные выходы, отмена и неизменность кадра проверены.")
