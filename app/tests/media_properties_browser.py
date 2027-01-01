"""Проверка свойств и смены источника при уже открытом выходе."""

from playwright.sync_api import expect

from run_catalog_browser import capture, state
from browser_helpers import close_feeds


def mock_origins(page, missing):
    page.add_init_script(r"""{
      const host = new EventTarget()
      window.chrome.webview = host
      host.postMessageWithAdditionalObjects = () => {}
      host.postMessage = message => {
        if (typeof message !== 'string' || !message.startsWith('media-origin:')) return
        const [, action, id, mediaOrigin] = message.split(':')
        const path = 'D:\\Материалы общины\\Воскресное богослужение\\Для демонстрации на большом экране\\' + window.sampleOriginalName
        if (action === 'show') window.selectedOriginal = path
        const result = {path, available: AVAILABLE}
        queueMicrotask(() => host.dispatchEvent(new MessageEvent('message', {data:{mediaOrigin,result}})))
      }
    }""".replace("AVAILABLE", "false" if missing else "true"))


def check_properties(page, shots, width):
    dialog = page.locator("dialog.cue-inspector")
    tiles = page.locator("button.media-tile")
    for index, name in enumerate(["image", "video"]):
        page.evaluate("name => {window.sampleOriginalName = name}", "Вечер.png" if not index else "Воскресная встреча.mp4")
        tile = tiles.nth(index)
        tile.click(button="right")
        page.get_by_role("menuitem", name="Свойства…").click()
        expect(dialog.locator(".cue-info")).to_contain_text("×")
        expect(dialog.get_by_role("button", name="Заменить файл")).to_be_visible()
        expect(dialog.get_by_text("Путь к файлу")).to_be_visible()
        expect(dialog.get_by_text("Копия в «Эфире»")).to_have_count(0)
        expect(dialog.locator(".cue-info")).not_to_contain_text(".sqlite3.media")
        if width in (390, 1920):
            original = dialog.locator(".original-path")
            expect(original).to_contain_text("Материалы общины")
            show = dialog.get_by_role("button", name="Открыть расположение исходного файла")
            if width == 390:
                expect(show).to_be_disabled()
                expect(dialog.locator(".original-missing")).to_be_visible()
            else:
                show.click()
                assert page.evaluate("window.selectedOriginal") == original.inner_text()
            expect(dialog.locator(".original-link")).to_be_enabled()
            if shots:
                dialog.screenshot(path=shots / f"origin-{name}-{width}.png")
        else:
            expect(dialog.locator(".original-path")).to_contain_text("Windows")
        if index:
            expect(dialog.locator(".cue-info")).to_contain_text("25,00")
        assert dialog.evaluate("d => d.scrollWidth <= d.clientWidth")
        capture(page, shots, f"{name}-{width}")
        if index and width in (390, 1366):
            dialog.get_by_role("button", name="Переходы", exact=True).click()
            expect(dialog.get_by_text("Мягкая смена", exact=True).first).to_be_visible()
            capture(page, shots, f"gallery-{width}")
        page.keyboard.press("Escape")
        expect(dialog).to_have_count(0)


def check_replacement(page, viewer, shots):
    tile = page.locator("button.media-tile").first
    dialog = page.locator("dialog.cue-inspector")
    api = page.request
    before = state(api)
    active = before["program"]["media"]["asset"]["id"]
    original = viewer.locator(".media-backdrop > img").first
    url = original.get_attribute("src")
    replacement = api.get("/api/media").json()[-1]
    assert replacement["kind"] == "image" and replacement["id"] != active
    payload = api.get("/api/media/" + replacement["id"]).body()

    def pick():
        tile.click(button="right")
        page.get_by_role("menuitem", name="Свойства…").click()
        with page.expect_file_chooser() as fc:
            dialog.get_by_role("button", name="Заменить файл").click()
        fc.value.set_files(dict(name="Горы.png", mimeType="image/png", buffer=payload))
        expect(dialog.locator(".cue-info")).to_contain_text("640 × 300")
        expect(dialog.locator(".cue-filename")).to_contain_text("Горы.png")
        expect(original).to_have_attribute("src", url)

    pick()
    page.keyboard.press("Escape")
    dialog.get_by_role("button", name="Отбросить правки").click()
    expect(tile.locator(".media-thumb .media-backdrop > img")).to_have_attribute("src", url)
    pick()
    capture(page, shots, "replacement")
    dialog.get_by_role("button", name="Сохранить", exact=True).click()
    expect(dialog).to_have_count(0)
    expect(tile.locator(".media-thumb .media-backdrop > img")).not_to_have_attribute("src", url)
    assert state(api) == before
    close_feeds(viewer)
    viewer.reload()
    expect(original).to_have_attribute("src", url)
    new_url = tile.locator(".media-thumb .media-backdrop > img").get_attribute("src")
    assert api.get(new_url).body() == payload and api.get(url).body() != payload
    tile.click()
    expect(original).to_have_attribute("src", new_url)
    assert state(api)["program"]["media"]["asset"]["id"] == active

def check_video_replacement(page, clip):
    import subprocess

    data = subprocess.check_output([
        "ffmpeg", "-loglevel", "error", "-f", "lavfi", "-i", "testsrc2=size=320x180:rate=30",
        "-t", "1", "-c:v", "libx264", "-movflags", "frag_keyframe+empty_moov", "-f", "mp4", "pipe:1",
    ])
    api = page.request
    before = state(api)
    prior = api.get("/api/media").json()
    dialog = page.locator(".cue-inspector")
    clip.click(button="right")
    page.get_by_role("menuitem", name="Свойства…").click()
    with page.expect_file_chooser() as fc:
        dialog.get_by_role("button", name="Заменить файл").click()
    fc.value.set_files(dict(name="Ролик.mp4", mimeType="video/mp4", buffer=data))
    expect(dialog.locator(".cue-info")).to_contain_text("320 × 180")
    page.route("**/api/media/change", lambda route: route.fulfill(status=503, json={"detail": "Повторите сохранение"}), times=1)
    dialog.get_by_role("button", name="Сохранить", exact=True).click()
    expect(dialog.get_by_role("alert")).to_have_text("Повторите сохранение")
    assert prior == api.get("/api/media").json()
    dialog.get_by_role("button", name="Сохранить", exact=True).click()
    expect(dialog).to_have_count(0)
    saved = api.get("/api/media").json()
    assert len(saved) == len(prior)
    item = next(m for m in saved if m["kind"] == "video")
    assert item["options"]["poster_time"] is None
    assert api.get("/api/media/" + item["id"]).body() == data
    clip.click(button="right")
    page.get_by_role("menuitem", name="Свойства…").click()
    expect(dialog.locator(".cue-info")).to_contain_text("30,00 кадр/с")
    expect(dialog.locator(".cue-info")).to_contain_text("320 × 180")
    page.keyboard.press("Escape")
    assert state(api) == before
