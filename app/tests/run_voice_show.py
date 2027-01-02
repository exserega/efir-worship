"""Автоматический показ песни и названного стиха. Распознавание имитирует подменённый WebSocket."""
import argparse
import json
from pathlib import Path

from playwright.sync_api import expect, sync_playwright
from run_editor_browser import prepare, preview, send

CHORUS = "Ты достоин хвалы\nВеликий наш Господь"
SONG = [("v1", "Дивный свет сияет нам\nВ тишине ночной"), ("c1", CHORUS), ("c2", CHORUS),
        ("v2", "Каждый день с Тобой идём\nПо пути любви"), ("end", "Слава Тебе вовек аминь")]


def verse(n, translation="Первый"):
    return dict(reference=f"Иоанна 3:{n}", translation=translation, text=f"Глава 3, стих {n}. Радость и мир вам.")


class Voice:
    """Сервер распознавания с точки зрения страницы: настройки приходят, события уходят."""
    def __init__(self, page):
        self.page, self.socket, self.context, self.said = page, None, None, ""
        page.route_web_socket("**/ws/voice*", self.open)

    def open(self, socket):
        self.socket = socket
        socket.on_message(self.receive)
        self.emit(type="ready", translations=["Первый", "Второй"])

    def receive(self, message):
        if isinstance(message, bytes):
            return self.emit(type="ack")
        if message.startswith("{"):
            self.context = json.loads(message)["context"]

    def emit(self, **event):
        self.socket.send(json.dumps(event, ensure_ascii=False))

    def sing(self, text, final=False):
        self.emit(type="level", dbfs=-18)
        self.emit(type="lyrics", context=self.context, text=text, final=final)
        self.page.wait_for_timeout(120)

    def grow(self, text):
        for word in text.replace("\n", " ").split():
            self.said = (self.said + " " + word).strip()
            self.sing(self.said)

    def name(self, *matches):
        self.page.wait_for_timeout(120)
        self.emit(type="suggestions", context=self.context, matches=list(matches), notice=None)
        self.page.wait_for_timeout(250)


def match(n, evidence="exact", intent="mention", **options):
    return dict(reference=f"Иоанна 3:{n}", evidence=evidence, intent=intent,
                verses=[verse(n), verse(n, "Второй")], **options)


def populate(api):
    for name in ("Первый", "Второй"):
        verses = [{k: v for k, v in verse(n).items() if k != "translation"} for n in range(1, 25)]
        assert api.post("/api/bible/import", data=dict(translation=name, verses=verses)).ok
    prepare(api)
    state = send(api, "library", operation=dict(kind="create_presentation", title="Дивный свет", add_to_plan=True))
    slides = [dict(id=i, section="Куплет", kind="song", title="Дивный свет", text=text) for i, text in SONG]
    send(api, "save_deck", presentation_id=state["library"]["presentation_id"], before=state["plan"], slides=slides)


def check_song(page, voice, state, shots):
    def on_air(slide):
        expect(page.locator(f"#deck-slide-{slide}")).to_have_attribute("aria-current", "true")
        assert state()["program"]["base_id"] == slide

    status = page.locator(".auto-status")
    page.locator("button[aria-controls='output-songs']").click()
    expect(status).to_have_count(0)
    page.locator("#deck-slide-v1").click()
    on_air("v1")
    page.locator("#output-songs .song-power").click()
    expect(page.locator("#output-songs .song-signal")).to_contain_text("Слушает")
    # Пока режим выключен, пение ничего не меняет.
    voice.grow(SONG[0][1])
    page.wait_for_timeout(200)
    on_air("v1")
    voice.said = ""
    switch = page.get_by_role("switch", name="Песня идёт за голосом")
    switch.check()
    expect(status).to_contain_text("слушаю")
    page.wait_for_timeout(4700)                     # прежняя фраза закончилась
    voice.grow(SONG[0][1])
    on_air("c1")
    page.screenshot(path=shots / "follow.png")
    voice.grow(CHORUS)
    on_air("c2")
    voice.grow(CHORUS)
    on_air("v2")
    # Дальний слайд остаётся меткой.
    voice.said += " | "
    voice.grow("Дивный свет сияет нам")
    on_air("v2")
    # Выбор оператора ставит паузу, продолжение — кнопкой.
    page.locator("#deck-slide-c2").click()
    on_air("c2")
    expect(status).to_contain_text("ведёте сами")
    voice.grow(CHORUS)
    page.wait_for_timeout(200)
    on_air("c2")
    page.screenshot(path=shots / "paused.png")
    status.get_by_role("button", name="По голосу").click()
    expect(status).to_contain_text("слушаю")
    voice.grow(CHORUS)
    on_air("v2")
    # Ошибочный переход отменяет одна кнопка, она же возвращает ручное управление.
    page.locator(".show-restore").click()
    on_air("c2")
    expect(status).to_contain_text("ведёте сами")
    status.get_by_role("button", name="По голосу").click()
    # При удержании и затемнении показ стоит.
    send(page.request, "black", targets=["audience", "stage", "obs"], value=True)
    expect(status).to_contain_text("затемнён")
    voice.grow(CHORUS)
    page.wait_for_timeout(200)
    on_air_id = state()["program"]["base_id"]
    assert on_air_id == "c2"
    send(page.request, "black", targets=["audience", "stage", "obs"], value=False)
    page.locator("#deck-slide-end").click()
    status.get_by_role("button", name="По голосу").click()
    voice.grow(SONG[-1][1])
    page.wait_for_timeout(300)
    on_air("end")                                    # за край песни голос не ведёт
    switch.uncheck()
    expect(status).to_have_count(0)


def check_verse(page, voice, state, shots):
    def shown():
        return (state()["program"]["overlay"] or {}).get("reference", "").split(" · ")[0]

    status = page.locator(".auto-status")
    page.locator("button[aria-controls='output-voice']").click()
    heard = page.locator("#output-voice .speech-heard span")
    expect(heard).to_have_text("Назовите книгу, главу и стих")
    voice.emit(type="transcript", text="откроем иоанна третья глава пятый стих")
    expect(heard).to_have_text("откроем иоанна третья глава пятый стих")
    long = "давайте вместе откроем послание апостола павла к филиппийцам четвёртая глава тринадцатый стих"
    voice.emit(type="transcript", text=long)
    expect(heard).to_have_text(long)                 # адрес стоит в конце, он и должен быть виден
    end = heard.evaluate("""line => {
        const word = document.createRange(), box = line.getBoundingClientRect()
        let text = line; while (text.firstChild) text = text.firstChild
        word.setStart(text, text.length - 4); word.setEnd(text, text.length)
        const last = word.getBoundingClientRect()
        return [last.left - box.left, box.right - last.right, last.width, box.width] }""")
    assert end[0] >= 0 and end[1] >= -1 and end[2] > 0, end
    voice.name(match(5))
    assert shown() == ""                             # режим выключен
    page.get_by_role("switch", name="Показывать названный стих").check()
    expect(status).to_contain_text("жду названное место")
    assert shown() == ""                             # прежняя подсказка сама не выходит
    for hint in (match(6, "quote", "quote"), match(6, "context"), match(6, "exact", "correct")):
        voice.name(hint)
        assert shown() == ""
    voice.name(match(6), match(7))
    assert shown() == ""
    voice.name(match(16))
    expect(status).to_contain_text("Иоанна 3:16")
    assert shown() == "Иоанна 3:16" and state()["program"]["overlay"]["translation"] == "Первый"
    page.screenshot(path=shots / "named.png")
    page.locator(".show-restore").click()
    expect(status).to_contain_text("жду названное место")
    assert shown() == ""
    voice.name(match(16))                            # только что отменённый стих не возвращается
    assert shown() == ""
    voice.name(match(17))
    assert shown() == "Иоанна 3:17"
    # Подготовка другого стиха и смена стиха голосом друг другу не мешают.
    voice.name(match(18))
    assert shown() == "Иоанна 3:18"
    voice.name(match(17))
    assert shown() == "Иоанна 3:17"
    text = "\n".join(verse(n)["text"] for n in range(1, 9))
    long = dict(match("1–8"), verses=[dict(reference="Иоанна 3:1–8", translation="Первый", text=text)])
    voice.name(long)
    expect(status).to_contain_text("Иоанна 3:1")
    assert shown() == "Иоанна 3:1"
    send(page.request, "freeze", targets=["audience"], value=True)
    voice.name(match(20))
    assert shown() == "Иоанна 3:1"
    send(page.request, "freeze", targets=["audience"], value=False)
    page.wait_for_timeout(200)
    assert shown() == "Иоанна 3:1"


def check_sizes(page, shots):
    """Оба режима включены, полоса и строки статуса целы в любом окне."""
    page.locator("button[aria-controls='output-songs']").click()
    page.get_by_role("switch", name="Песня идёт за голосом").check()
    page.get_by_role("separator", name="Высота монитора выхода").press("Home")
    status = page.locator(".auto-status")
    for width, height in ((2560, 1440), (1366, 768), (390, 844)):
        page.set_viewport_size(dict(width=width, height=height))
        page.locator(".output-dock").scroll_into_view_if_needed()
        expect(status.locator("> div")).to_have_count(2)
        monitor = page.locator(".live-monitor")
        assert monitor.evaluate("e => e.scrollHeight <= e.parentElement.clientHeight + 1"), width
        assert page.locator(".layer-clears").evaluate("e => e.scrollHeight <= e.clientHeight + 1"), width
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), width
        page.screenshot(path=shots / f"size-{width}.png")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--dist", type=Path, required=True)
    parser.add_argument("--shots", type=Path, required=True)
    args = parser.parse_args()
    args.shots.mkdir(parents=True, exist_ok=True)
    with preview(args.dist.resolve()) as url, sync_playwright() as pw:
        browser = pw.chromium.launch(channel="chrome", args=[
            "--mute-audio", "--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"])
        page = browser.new_page(base_url=url, viewport=dict(width=1920, height=1080), reduced_motion="reduce")
        page.set_default_timeout(5000)
        errors = []
        page.on("pageerror", lambda error: errors.append(str(error)))
        try:
            populate(page.request)
            voice = Voice(page)
            page.goto("/")

            def state():
                return page.request.get("/api/state").json()

            check_song(page, voice, state, args.shots)
            check_verse(page, voice, state, args.shots)
            check_sizes(page, args.shots)
        finally:
            page.screenshot(path=args.shots / "last.png")
            browser.close()
        assert not errors, errors
        print("Песня и названный стих по голосу проверены.")
