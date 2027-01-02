"""Работа с целой песней в редакторе. Текст, карточки, стили, проверка, прогон и клавиши."""

import argparse
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

from local_preview import preview
from run_editor_browser import send

WORDS = [
    ("Куплет 1", "Свет наполняет наш дом,\nМы поём  вместе", "Жарық үйімізге толды\nБірге ән айтамыз"),
    ("Припев", "Ты верен всегда\nТы рядом всегда", "Сен адалсың\nСен жақынсың"),
    ("Chorus", "Свет над землёй", "Жер үстінде жарық"),
    ("Куплет 2", "Раз\nДва\nТри\nЧетыре\nПять\nШесть", "Бір\nЕкі\nҮш\nТөрт\nБес\nАлты"),
]


def fill_deck(api):
    slides = []
    for i, (section, text, other) in enumerate(WORDS):
        box = dict(x=96, y=120, width=1728, height=180, size=64, font="Arial", color="#ffffff", align="center",
                   vertical="center", sizing="auto")
        lower = {**box, "y": 420, "size": 50, "color": "#ffd75e", "text": other}
        slides.append(dict(id="welcome" if not i else "song-" + str(i), kind="song", song_id="light", section=section,
                           title=text.split("\n")[0], text=text,
                           style=dict(theme="black", composition=dict(width=1920, height=1080, primary=box, additional=[lower]))))
    slides.append(dict(id="note", kind="text", section="Объявления", title="Чай", text="Чай после служения"))
    state = api.get("/api/state").json()
    send(api, "save_deck", presentation_id=state["library"]["presentation_id"], before=state["plan"], slides=slides)
    send(api, "arm", value=True)
    send(api, "screen", surface="audience", value=True)
    send(api, "publish", targets="program", slide_id="welcome")


class Desk:
    def __init__(self, page, shots):
        self.page, self.shots = page, shots
        self.editor = page.locator(".studio-editor")
        self.cards = self.editor.locator(".grid-card")
        self.words = self.editor.locator("textarea[data-part='0']")
        self.toast = self.editor.locator(".editor-toast")

    def button(self, name):
        return self.editor.get_by_role("button", name=name, exact=True)

    def rail(self, name):
        self.editor.locator(".editor-rail").get_by_role("button", name=name, exact=True).click()

    def line(self, at, block=0):
        return self.editor.locator(f'[data-card="{at}"] .grid-line[data-block="{block}"]')

    def open(self):
        self.page.goto("/")
        self.page.locator("#deck-slide-welcome").click(button="right")
        self.page.get_by_role("menuitem", name="Редактировать слайд").click()
        expect(self.cards.first).to_be_visible()

    def leave(self):
        self.button("К показу").click()
        self.button("Отбросить правки").click()
        expect(self.editor).to_have_count(0)

    def shot(self, name):
        if self.shots:
            self.page.evaluate("document.fonts.ready")
            self.page.screenshot(path=self.shots / (name + ".png"))


def check_keys(desk):
    page, count = desk.page, len(WORDS) + 1
    desk.open()
    # Основной текст стирается, рамка и слайд остаются.
    desk.line(0).click()
    page.keyboard.press("Delete")
    expect(desk.line(0)).to_have_text("")
    expect(desk.cards).to_have_count(count)
    page.keyboard.press("Delete")
    expect(desk.toast).to_contain_text("Рамка уже пустая")
    expect(desk.cards).to_have_count(count)
    page.keyboard.press("Control+z")
    expect(desk.line(0)).to_contain_text("Свет наполняет")
    # После кнопки панели клавиша по-прежнему относится к выбранному блоку.
    desk.line(0, 1).click()
    desk.button("Полужирный").click()
    page.keyboard.press("Backspace")
    expect(desk.line(0, 1)).to_have_count(0)
    desk.toast.get_by_role("button", name="Вернуть").click()
    expect(desk.line(0, 1)).to_contain_text("Жарық")
    # Esc сначала снимает выделение.
    desk.line(0).click()
    page.keyboard.press("Escape")
    expect(desk.editor.locator(".grid-line[data-chosen=true]")).to_have_count(0)
    expect(desk.editor).to_have_count(1)
    page.keyboard.press("PageDown")
    expect(desk.cards.nth(1)).to_have_attribute("data-current", "true")
    page.keyboard.press("PageUp")
    page.keyboard.press("F2")
    expect(desk.editor.locator(".canvas-entry")).to_be_focused()
    page.keyboard.press("Escape")
    # Карточка с фокусом удаляется и вырезается целиком.
    desk.editor.locator(".grid-caption").nth(1).focus()
    page.keyboard.press("Delete")
    expect(desk.cards).to_have_count(count - 1)
    page.keyboard.press("Control+z")
    expect(desk.cards).to_have_count(count)
    desk.editor.locator(".grid-caption").nth(0).click()
    page.keyboard.press("Control+a")
    expect(desk.editor.locator(".selection-bar")).to_contain_text("Выбрано 4")
    desk.shot("marked")
    page.keyboard.press("Control+d")
    expect(desk.cards).to_have_count(count + 4)
    desk.button("Отменить").click()
    expect(desk.cards).to_have_count(count)
    desk.editor.locator(".grid-caption").nth(0).click()
    desk.editor.locator(".grid-caption").nth(2).click(modifiers=["Shift"])
    desk.editor.locator(".selection-bar").get_by_role("button", name="Раздел", exact=True).click()
    desk.editor.get_by_role("textbox", name="Своё название раздела").last.fill("Мост")
    page.keyboard.press("Enter")
    expect(desk.editor.locator(".grid-foot .section-button", has_text="Мост")).to_have_count(3)
    page.keyboard.press("Escape")
    expect(desk.editor.locator(".selection-bar")).to_have_count(0)
    # Текст из другой программы становится новым блоком.
    desk.line(0).click()
    page.evaluate("""() => { const data = new DataTransfer(); data.setData('text/plain', 'Из буфера')
      document.activeElement.dispatchEvent(new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData: data })) }""")
    expect(desk.line(0, 2)).to_have_text("Из буфера")
    desk.leave()


def check_lyrics(desk):
    page, count = desk.page, len(WORDS) + 1
    desk.open()
    desk.rail("Текст")
    expect(desk.words).to_have_count(len(WORDS))
    desk.shot("lyrics")
    desk.words.nth(1).click()
    page.keyboard.press("Control+Home")
    page.keyboard.press("End")
    page.keyboard.press("Enter")
    page.keyboard.press("Enter")
    # Пустая строка начинает слайд. Перевод делится по тем же строкам.
    expect(desk.cards).to_have_count(count + 1)
    expect(desk.words.nth(2)).to_be_focused()
    expect(desk.line(1)).to_have_text("Ты верен всегда")
    expect(desk.line(2)).to_have_text("Ты рядом всегда")
    expect(desk.line(2, 1)).to_have_text("Сен жақынсың")
    page.keyboard.press("Home")
    page.keyboard.press("Backspace")
    expect(desk.cards).to_have_count(count)
    expect(desk.words.nth(1)).to_be_focused()
    expect(desk.words.nth(1)).to_have_value("Ты верен всегда\nТы рядом всегда")
    expect(desk.line(1, 1)).to_have_text("Сен адалсың\nСен жақынсың")
    page.keyboard.type("О ")
    expect(desk.line(1)).to_contain_text("О Ты рядом")
    page.keyboard.press("ArrowDown")
    expect(desk.editor.locator("textarea[data-lyrics='song-1'][data-part='1']")).to_be_focused()
    page.keyboard.press("Control+f")
    page.keyboard.type("свет")
    expect(desk.editor.get_by_label("Совпадений")).to_have_text("2")
    page.keyboard.press("Enter")
    expect(desk.words.first).to_be_focused()
    assert page.evaluate("getSelection().toString() || document.activeElement.value.slice(document.activeElement.selectionStart, document.activeElement.selectionEnd)") == "Свет"
    desk.editor.get_by_label("Заменить на").fill("мир")
    desk.button("Заменить все").click()
    expect(desk.line(0)).to_contain_text("Мир наполняет")
    expect(desk.line(2)).to_have_text("Мир над землёй")
    desk.shot("replaced")
    page.keyboard.press("Control+z")
    expect(desk.line(2)).to_have_text("Свет над землёй")
    desk.leave()


def check_cards(desk):
    page, count = desk.page, len(WORDS) + 1
    desk.open()
    desk.button("Раздел слайда 3 · Chorus").click()
    desk.shot("section")
    desk.editor.get_by_role("button", name="Припев", exact=True).last.click()
    expect(desk.button("Раздел слайда 3 · Припев")).to_be_visible()
    desk.cards.nth(3).hover()
    desk.button("Разделить слайд 4").click()
    expect(desk.cards).to_have_count(count + 1)
    expect(desk.line(3)).to_have_text("Раз\nДва\nТри")
    expect(desk.line(4, 1)).to_have_text("Төрт\nБес\nАлты")
    desk.cards.nth(3).hover()
    desk.button("Объединить слайды 4 и 5").click()
    expect(desk.cards).to_have_count(count)
    expect(desk.line(3)).to_have_text("Раз\nДва\nТри\nЧетыре\nПять\nШесть")
    desk.cards.nth(3).hover()
    desk.button("Добавить слайд после 4").click()
    expect(desk.editor.locator(".canvas-entry")).to_be_focused()
    page.keyboard.type("Новая строка")
    page.keyboard.press("Escape")
    # Название нового слайда берётся из его первой строки.
    page.keyboard.press("Control+s")
    expect(desk.editor.locator(".studio-save-status")).to_have_text("Слайды сохранены")
    saved = page.request.get("/api/state").json()["plan"]
    assert saved[4]["title"] == saved[4]["text"] == "Новая строка", saved[4]
    assert saved[4]["song_id"] == "light"
    assert saved[4]["style"]["composition"]["primary"]["font"] == "Arial"
    desk.button("К показу").click()


def check_styles(desk):
    page = desk.page
    desk.open()
    desk.rail("Стили")
    desk.shot("styles")
    before = desk.line(1).evaluate("n => getComputedStyle(n).fontFamily")
    desk.button("С засечками").hover()
    page.wait_for_function("old => getComputedStyle(document.querySelector('[data-card=\"1\"] .grid-line')).fontFamily !== old", arg=before)
    desk.shot("styles-preview")
    # Примерка не меняет черновик.
    expect(desk.button("Сохранить")).to_be_disabled()
    page.mouse.move(1000, 30)
    page.wait_for_function("old => getComputedStyle(document.querySelector('[data-card=\"1\"] .grid-line')).fontFamily === old", arg=before)
    desk.button("С засечками").click()
    expect(desk.toast).to_contain_text("С засечками")
    expect(desk.button("Сохранить")).to_be_enabled()
    desk.button("Сохранить мой стиль").click()
    desk.editor.get_by_label("Название стиля").fill("Наш образ")
    page.keyboard.press("Enter")
    expect(desk.button("Наш образ")).to_be_visible()
    desk.button("Отменить").click()
    expect(desk.button("Отменить")).to_be_disabled()
    desk.button("Наш образ").click()
    expect(desk.toast).to_contain_text("Наш образ")
    desk.line(0).click()
    desk.button("Цвет текста").click()
    expect(desk.editor.get_by_role("group", name="В песне")).to_be_visible()
    desk.shot("colors")
    desk.button("Основные #7ddc84").click()
    expect(desk.line(0)).to_have_css("color", "rgb(125, 220, 132)")
    page.keyboard.press("Escape")
    desk.leave()


def check_song(desk):
    page = desk.page
    desk.open()
    desk.button("Проверка").click()
    panel = desk.editor.get_by_role("region", name="Проверка песни")
    for title in ["Разделы названы по-разному", "Лишние пробелы", "Запятые и точки в конце строк", "Длинные слайды"]:
        expect(panel.get_by_role("heading", name=title, exact=True)).to_be_visible()
    desk.shot("check")
    desk.button("Исправить · Лишние пробелы").click()
    expect(desk.line(0)).to_contain_text("Мы поём вместе")
    desk.button("Исправить всё").click()
    expect(panel).to_contain_text("Замечаний нет")
    expect(desk.line(0)).to_have_text("Свет наполняет наш дом\nМы поём вместе")
    expect(desk.line(3)).to_have_text("Раз\nДва\nТри")
    expect(desk.line(4)).to_have_text("Четыре\nПять\nШесть")
    expect(desk.button("Раздел слайда 3 · Припев")).to_be_visible()
    desk.shot("checked")
    # Прогон не меняет ни программу, ни черновик.
    before = page.request.get("/api/state").json()
    desk.button("Как в зале").click()
    expect(desk.editor.locator(".studio-canvas.has-background").first).to_be_visible()
    desk.button("Прогон").click()
    show = page.get_by_role("dialog", name="Прогон песни")
    expect(show).to_contain_text("из 5")
    page.keyboard.press("Home")
    for _ in range(2):
        page.keyboard.press("ArrowRight")
    expect(show).to_contain_text("3 из 5")
    expect(show).to_contain_text("Свет над землёй")
    desk.shot("rehearsal")
    page.keyboard.press("Escape")
    expect(show).to_have_count(0)
    expect(desk.cards.nth(2)).to_have_attribute("data-current", "true")
    after = page.request.get("/api/state").json()
    assert after["revision"] == before["revision"] and after["program"] == before["program"]
    desk.button("Как в зале").click()
    desk.leave()


def check_other(desk):
    desk.open()
    desk.rail("Слайд")
    desk.button("Скрыть блок 2").click()
    expect(desk.button("Показать блок 2")).to_be_visible()
    desk.button("Показать блок 2").click()
    desk.shot("slide-panel")
    desk.rail("Вставка")
    desk.shot("insert")
    desk.button("Текст").last.click()
    expect(desk.editor.locator(".canvas-entry")).to_be_focused()
    desk.page.keyboard.press("Escape")
    desk.button("Пустой слайд").click()
    desk.page.locator(".studio-canvas").click(position={"x": 200, "y": 200})
    desk.leave()


CHECKS = [check_keys, check_lyrics, check_cards, check_styles, check_song, check_other]

if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--dist", type=Path, required=True)
    parser.add_argument("--shots", type=Path, help="Каталог снимков для визуальной проверки")
    parser.add_argument("--only", help="Имя одной проверки без приставки check_")
    args = parser.parse_args()
    if args.shots:
        args.shots.mkdir(parents=True, exist_ok=True)
    with preview(args.dist.resolve()) as url, sync_playwright() as pw:
        browser = pw.chromium.launch(channel="chrome")
        for check in CHECKS:
            if args.only and check.__name__ != "check_" + args.only:
                continue
            context = browser.new_context(base_url=url, viewport={"width": 2000, "height": 1064}, reduced_motion="reduce")
            page = context.new_page()
            page.set_default_timeout(8000)
            errors = []
            page.on("pageerror", lambda error: errors.append(str(error)))
            fill_deck(page.request)
            live = page.request.get("/api/live/audience").json()["material"]
            check(Desk(page, args.shots))
            assert page.request.get("/api/live/audience").json()["material"] == live
            assert not errors, errors
            context.close()
        browser.close()
    print("OK")
