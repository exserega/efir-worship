"""Показ с клавиатуры: «Дальше» по плану, стих двумя Enter и «Вернуть как было»."""
import argparse
from pathlib import Path

from playwright.sync_api import expect, sync_playwright
from run_editor_browser import prepare, preview, send

SECOND = ["Велик Господь и достоин хвалы", "Пою Тебе от всего сердца", "Аллилуйя"]


def populate(api):
    verses = [dict(reference=f"Иоанна {c}:{n}", text=f"Глава {c}, стих {n}. Радость и мир вам.")
              for c in (3, 4) for n in range(1, 13)]
    assert api.post("/api/bible/import", data=dict(translation="Первый", verses=verses)).ok
    prepare(api)
    first = api.get("/api/state").json()["library"]
    state = send(api, "library", operation=dict(kind="create_presentation", title="Велик Господь", add_to_plan=True))
    slides = [dict(id=f"great-{i}", section="Куплет", kind="song", title="Велик Господь", text=text)
              for i, text in enumerate(SECOND)]
    send(api, "save_deck", presentation_id=state["library"]["presentation_id"], before=state["plan"], slides=slides)
    send(api, "library", operation=dict(kind="open_presentation", item_id=first["item_id"],
                                       presentation_id=first["presentation_id"]))


class Desk:
    def __init__(self, page, shots):
        self.page, self.shots = page, shots
        bar = page.get_by_role("group", name="Ход показа")
        self.next, self.previous, self.restore = (bar.locator(".show-" + n) for n in ("next", "previous", "restore"))

    @property
    def state(self):
        return self.page.request.get("/api/state").json()

    def on_air(self, slide):
        expect(self.page.locator(f'.slide-tile[data-slide="{slide}"][aria-current=true]')).to_have_count(1)
        assert self.state["program"]["base_id"] == slide

    def verse(self):
        return (self.state["program"]["overlay"] or {}).get("reference", "").split(" · ")[0]

    def shot(self, name):
        self.page.screenshot(path=self.shots / (name + ".png"))


def check_slides(desk):
    page, press = desk.page, desk.page.keyboard.press
    plan = [s["id"] for s in desk.state["plan"]]
    page.locator("#deck-slide-" + plan[0]).click()          # был показан, щелчок снимает
    # Снятый слайд остаётся точкой отсчёта, «Дальше» продолжает песню.
    expect(desk.next).to_contain_text("Не заменять")
    page.locator("#deck-slide-" + plan[0]).click()
    desk.on_air(plan[0])
    expect(desk.next).to_contain_text("Не заменять")
    for key, slide in (("Space", plan[1]), ("ArrowRight", plan[2]), ("PageDown", plan[3]), ("ArrowLeft", plan[2]),
                       ("PageUp", plan[1]), ("ArrowRight", plan[2])):
        press(key)
        desk.on_air(slide)
        expect(page.locator("#deck-slide-" + slide)).to_be_focused()
    # Два быстрых нажатия кликера — два слайда, даже если ответ на первое задержался.
    def slow(route):
        page.wait_for_timeout(300)
        route.continue_()
    page.route("**/api/commands", slow)
    press("PageUp")
    press("PageUp")
    desk.on_air(plan[0])
    press("PageDown")
    press("PageDown")
    desk.on_air(plan[2])
    page.unroute("**/api/commands")
    expect(page.locator("#deck-slide-" + plan[2])).to_be_focused()
    # Рамка без показа.
    press("Shift+ArrowRight")
    expect(page.locator("#deck-slide-" + plan[3])).to_be_focused()
    assert desk.state["program"]["base_id"] == plan[2]
    press("Enter")
    desk.on_air(plan[3])
    # Подготовленный слайд важнее порядка.
    page.get_by_role("button", name="Подготовить предыдущий слайд").click()
    page.get_by_role("button", name="Подготовить предыдущий слайд").click()
    expect(desk.next).to_contain_text("Не заменять")
    desk.shot("draft")
    press("PageDown")
    desk.on_air(plan[1])
    for slide in plan[2:]:
        press("Space")
        desk.on_air(slide)
    expect(desk.next).to_contain_text("Велик Господь")
    expect(desk.next.locator("small")).to_have_text("Велик Господь")
    press("Space")
    desk.on_air("great-0")
    expect(page.locator("#deck-slide-great-0")).to_be_in_viewport()
    desk.shot("next-song")
    press("PageUp")
    desk.on_air(plan[-1])
    press("Space")
    press_all = ["great-1", "great-2"]
    desk.on_air("great-0")
    for slide in press_all:
        press("PageDown")
        desk.on_air(slide)
    expect(desk.next).to_be_disabled()
    expect(desk.next).to_contain_text("Конец плана")
    before = desk.state["revision"]
    press("Space")
    page.wait_for_timeout(150)
    assert desk.state["revision"] == before
    desk.shot("end")


def check_guards(desk):
    """В полях, меню и окнах клавиши не ведут показ. Пробел на кнопке с клавиатуры нажимает её."""
    page, press = desk.page, desk.page.keyboard.press
    before = desk.state["program"]
    search = page.locator("#find-slide")
    page.keyboard.press("/")
    if search.is_visible():
        search.focus()
        for key in ("Space", "ArrowLeft", "PageUp"):
            press(key)
        search.fill("")
        press("Escape")
    page.get_by_label("Просматриваемый выход").focus()
    press("PageUp")
    page.locator("#deck-slide-great-2").click(button="right")
    press("PageUp")
    press("Escape")
    page.keyboard.press("Control+f")
    page.locator("dialog[open]").wait_for()
    press("PageUp")
    press("Escape")
    expect(page.locator("dialog[open]")).to_have_count(0)
    text = page.get_by_role("button", name="Текст слайдов")
    text.focus()
    press("Space")
    expect(text).to_have_attribute("aria-pressed", "true")
    grid = page.get_by_role("button", name="Сетка слайдов")
    grid.focus()
    press("Space")
    expect(grid).to_have_attribute("aria-pressed", "true")
    assert desk.state["program"] == before
    # После щелчка мышью та же кнопка пробел не перехватывает.
    page.locator("#deck-slide-great-0").click()
    desk.on_air("great-0")
    grid.click()
    press("Space")
    desk.on_air("great-1")


def check_system_keys(desk):
    """Клавиши от окна Windows. Само окно и настоящие нажатия проверяет run_system_keys.py."""
    page, press = desk.page, desk.page.keyboard.press
    asked = lambda: page.evaluate("systemKeys")
    tell = lambda data: page.evaluate("data => chrome.webview.dispatchEvent(new MessageEvent('message', { data }))", data)
    labels = page.locator(".show-key kbd")
    assert asked()[-1] == "show-keys:on:F9,F8"
    expect(labels).to_have_count(0)
    tell(dict(type="show-keys", busy=[]))
    expect(labels).to_have_text(["F8", "F9"])
    page.locator("#deck-slide-great-0").click()
    desk.on_air("great-0")
    tell("show-key:next")
    desk.on_air("great-1")
    # Открытое окно и поле ввода не мешают ни окну Windows, ни клавише в самом пульте.
    page.keyboard.press("Control+f")
    page.locator("dialog[open] input").first.focus()
    tell("show-key:previous")
    desk.on_air("great-0")
    press("F9")
    desk.on_air("great-1")
    press("F8")
    desk.on_air("great-0")
    expect(page.locator("dialog[open]")).to_have_count(1)
    press("Escape")
    expect(page.locator("dialog[open]")).to_have_count(0)
    desk.shot("system-keys")
    # Редактор и выключенные экраны возвращают клавиши другим программам.
    page.locator("#deck-slide-great-1").click(button="right")
    page.get_by_role("menuitem", name="Редактировать слайд").click()
    page.locator(".studio-canvas").first.wait_for()
    assert asked()[-1] == "show-keys:off"
    tell("show-key:next")
    page.wait_for_timeout(150)
    assert desk.state["program"]["base_id"] == "great-0"
    page.get_by_role("button", name="К показу").click()
    page.wait_for_function("systemKeys.at(-1) === 'show-keys:on:F9,F8'")
    tell(dict(type="show-keys", busy=["F9"]))
    expect(page.get_by_text("Другая программа заняла F9")).to_be_visible()
    expect(labels.last).to_have_attribute("data-busy", "true")
    desk.shot("system-keys-busy")
    tell(dict(type="show-keys", busy=[]))
    expect(page.locator(".show-key kbd[data-busy]")).to_have_count(0)
    send(page.request, "arm", value=False)
    expect(labels).to_have_count(0)
    assert asked()[-1] == "show-keys:off"
    send(page.request, "arm", value=True)
    page.wait_for_function("systemKeys.at(-1) === 'show-keys:on:F9,F8'")
    tell(dict(type="show-keys", busy=[]))
    page.locator("#deck-slide-great-1").click()
    desk.on_air("great-1")


def check_restore(desk):
    page, press = desk.page, desk.page.keyboard.press
    page.locator("#deck-slide-great-2").click()
    desk.on_air("great-2")
    expect(desk.restore).to_have_attribute("title", "Вернуть на экран · Пою Тебе от всего сердца · Ctrl+Backspace")
    desk.restore.click()
    desk.on_air("great-1")
    press("Control+Backspace")
    desk.on_air("great-2")
    # Ошибочно открыта другая песня.
    page.locator('.slide-tile[data-slide="welcome"]').click()
    desk.on_air("welcome")
    desk.restore.click()
    desk.on_air("great-2")
    assert desk.state["title"] == "Велик Господь"
    press("Space")


def check_bible(desk):
    page, press = desk.page, desk.page.keyboard.press
    page.get_by_title("Открыть Библию (Ctrl+K)").click()
    bible = page.locator(".bible-workspace")
    field, live = bible.locator(".search-form input"), bible.locator(".bw-tile[data-live=true]")
    field.fill("Ин 3:4")
    press("Enter")
    expect(bible.locator(".bw-actions strong")).to_have_text("Иоанна 3:4")
    expect(bible.locator(".search-again")).to_be_visible()
    assert desk.verse() == ""
    desk.shot("verse-found")
    press("Enter")
    expect(live).to_have_attribute("aria-label", "Иоанна 3:4")
    assert desk.verse() == "Иоанна 3:4"
    expect(bible.locator(".search-again")).to_have_count(0)
    press("Enter")                                           # третий Enter не снимает стих
    page.wait_for_timeout(200)
    assert desk.verse() == "Иоанна 3:4"
    # Два быстрых Enter, стих в другой главе.
    field.fill("Ин 4:7")
    press("Enter")
    press("Enter")
    expect(live).to_have_attribute("aria-label", "Иоанна 4:7")
    assert desk.verse() == "Иоанна 4:7"
    expect(desk.next).to_contain_text("Иоанна 4:8")
    live.focus()
    for key, name in (("Space", "4:8"), ("ArrowRight", "4:9"), ("PageDown", "4:10"), ("ArrowLeft", "4:9")):
        press(key)
        expect(live).to_have_attribute("aria-label", "Иоанна " + name)
        expect(live).to_be_focused()
        expect(desk.next).to_be_enabled()
    desk.shot("verse-next")
    desk.restore.click()
    expect(live).to_have_attribute("aria-label", "Иоанна 4:10")
    # Подготовка другого стиха не меняет показ до пробела.
    bible.locator(".bw-tile").nth(1).click(button="right")
    expect(desk.next).to_contain_text("Иоанна 4:2")
    assert desk.verse() == "Иоанна 4:10"
    press("Space")
    expect(live).to_have_attribute("aria-label", "Иоанна 4:2")
    # Неудачный поиск не показывает прежний стих.
    field.fill("Ин 99:1")
    press("Enter")
    press("Enter")
    page.wait_for_timeout(300)
    assert desk.verse() == "Иоанна 4:2"
    press("Escape")
    press("Control+k")
    # Подсказки речи: тот же порядок в узком поиске справа.
    page.locator("button[aria-controls='output-voice']").click()
    field = page.locator("#output-voice .search-form input")
    field.fill("Ин 3:9")
    press("Enter")
    expect(page.locator("#output-voice .search-again")).to_be_visible()
    desk.shot("voice-found")
    press("Enter")
    expect(page.locator(".verse-location strong")).to_have_text("Иоанна 3:9")
    assert desk.verse() == "Иоанна 3:9"


def check_key_choice(desk):
    """Назначение клавиш в настройках. Нажатия с клавиатуры и ответы окна Windows."""
    page, press = desk.page, desk.page.keyboard.press
    asked = lambda: page.evaluate("systemKeys.at(-1)")
    tell = lambda data: page.evaluate("data => chrome.webview.dispatchEvent(new MessageEvent('message', { data }))", data)
    page.locator("#deck-slide-great-0").click()
    desk.on_air("great-0")
    press("Control+,")
    dialog = page.get_by_role("dialog", name="Настройки", exact=True)
    row = lambda name: dialog.locator(f'[data-setting="keys.{name}"]')
    assign = lambda name: row(name).get_by_role("button", name="Назначить клавишу")
    reset = dialog.get_by_role("button", name="Вернуть F9 и F8")
    expect(reset).to_have_count(0)
    # Обычные клавиши остаются прежними, показ во время назначения не меняется.
    assign("next").focus()
    press("Enter")
    expect(row("next")).to_contain_text("Жду нажатия")
    assert asked() == "show-keys:pick"
    desk.shot("key-waiting")
    press("5")
    expect(row("next")).to_contain_text("нужна для текста")
    desk.shot("key-refused")
    for key, text in (("ArrowRight", "нужна для текста"), ("Control+F9", "Это сочетание"), ("F2", "открывает правку"), ("F12", "оставлена для Windows")):
        press(key)
        expect(row("next")).to_contain_text(text)
    press("Escape")
    expect(dialog).to_be_visible()
    expect(row("next")).to_contain_text("F9")
    expect(assign("next")).to_be_focused()
    page.wait_for_function("systemKeys.at(-1) === 'show-keys:on:F9,F8'")
    assert desk.state["program"]["base_id"] == "great-0"
    # Переход в другую программу и долгое ожидание возвращают клавиши.
    assign("next").click()
    page.evaluate("window.dispatchEvent(new Event('blur'))")
    expect(row("next")).to_contain_text("F9")
    assign("next").click()
    expect(row("next")).to_contain_text("Нажатие не пришло", timeout=12_000)
    page.wait_for_function("systemKeys.at(-1) === 'show-keys:on:F9,F8'")
    # Значок верхнего ряда передаёт окно Windows. Незнакомое имя не принимается.
    assign("next").click()
    tell(dict(type="show-keys-pick", key="Delete"))
    expect(row("next")).to_contain_text("Жду нажатия")
    tell(dict(type="show-keys-pick", key="MediaTrackNext"))
    expect(row("next")).to_contain_text("Назначена клавиша Следующий трек")
    page.wait_for_function("systemKeys.at(-1) === 'show-keys:on:MediaTrackNext,F8'")
    tell(dict(type="show-keys", busy=[]))
    # Та же клавиша для второй команды меняет их местами.
    assign("previous").click()
    page.evaluate("window.dispatchEvent(new KeyboardEvent('keydown', { key:'MediaTrackNext', cancelable:true }))")
    expect(row("previous")).to_contain_text("поменялись местами")
    page.wait_for_function("systemKeys.at(-1) === 'show-keys:on:F8,MediaTrackNext'")
    tell(dict(type="show-keys", busy=["MediaTrackNext"]))
    desk.shot("key-icon")
    assign("previous").click()
    press("Pause")
    expect(row("previous")).to_contain_text("Назначена клавиша Pause")
    desk.shot("key-chosen")
    assert desk.state["program"]["base_id"] == "great-0"
    press("Escape")
    expect(dialog).to_have_count(0)
    # Выбор переживает перезагрузку, F9 освобождена.
    page.reload()
    page.wait_for_function("systemKeys.at(-1) === 'show-keys:on:F8,Pause'")
    tell(dict(type="show-keys", busy=["Pause"]))
    expect(page.get_by_text("Другая программа заняла Pause")).to_be_visible()
    tell(dict(type="show-keys", busy=[]))
    desk.shot("key-bar")
    page.locator("body").press("F9")
    page.wait_for_timeout(200)
    assert desk.state["program"]["base_id"] == "great-0"
    page.locator("body").press("F8")
    desk.on_air("great-1")
    page.locator("body").press("Pause")
    desk.on_air("great-0")
    # Незаконченное назначение отменяется вместе с окном настроек.
    press("Control+,")
    assign("next").click()
    dialog.get_by_role("button", name="Закрыть настройки").click()
    page.wait_for_function("systemKeys.at(-1) === 'show-keys:on:F8,Pause'")
    press("Control+,")
    reset.click()
    expect(row("next")).to_contain_text("Возвращены F9 и F8")
    press("Escape")
    page.wait_for_function("systemKeys.at(-1) === 'show-keys:on:F9,F8'")
    page.locator("#deck-slide-great-1").click()
    desk.on_air("great-1")


def check_offline(desk):
    page = desk.page
    before = desk.state["program"]
    page.context.set_offline(True)
    page.evaluate("dispatchEvent(new Event('offline'))")
    page.route("**/api/commands", lambda route: route.abort())
    page.locator("body").press("PageDown")
    page.wait_for_timeout(200)
    page.context.set_offline(False)
    page.unroute("**/api/commands")
    assert desk.state["program"] == before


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
            populate(page.request)
            page.add_init_script("""
                window.systemKeys = []
                chrome.webview = Object.assign(new EventTarget(), { postMessage(message) {
                    if (typeof message === 'string' && message.startsWith('show-keys:')) systemKeys.push(message)
                } })""")
            page.goto("/")
            desk = Desk(page, args.shots)
            check_slides(desk)
            check_guards(desk)
            check_system_keys(desk)
            check_key_choice(desk)
            check_restore(desk)
            check_bible(desk)
            check_offline(desk)
            for width, height in ((2560, 1440), (1366, 768), (390, 844)):
                page.set_viewport_size(dict(width=width, height=height))
                page.wait_for_timeout(300)
                desk.next.scroll_into_view_if_needed()
                desk.shot(f"size-{width}")
        finally:
            page.screenshot(path=args.shots / "last.png")
            browser.close()
        assert not errors, errors
        print("Показ с клавиатуры, второй Enter и возврат кадра проверены.")
