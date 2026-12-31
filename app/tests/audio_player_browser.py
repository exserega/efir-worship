"""Звук в свойствах, эффекты и состояние плеера на временной базе."""

from playwright.sync_api import expect


def check_effect(page, row, player):
    menu = page.locator(".media-menu").first
    row.click(button="right")
    menu.get_by_text("Поведение при воспроизведении").click()
    page.get_by_role("menuitemradio", name="Следующая дорожка").click()
    expect(row.get_by_label("Следующая дорожка")).to_have_count(1)
    row.click(button="right")
    menu.get_by_text("Задать тип «звуковой эффект»").click()
    expect(row.locator('[aria-label="Звуковой эффект"]')).to_have_count(1)
    original = player.get_attribute("src")
    row.click()
    fx = page.locator("audio.audio-effect")
    expect(fx).to_have_js_property("paused", False)
    fx.evaluate("a => a.currentTime = a.duration - .12")
    expect(fx).to_have_count(0)
    expect(player).to_have_attribute("src", original)
    expect(player).to_have_js_property("paused", False)
    expect(row.get_by_label("Следующая дорожка")).to_have_count(0)
    row.click()
    page.get_by_role("button", name="Остановить эффекты").click()
    expect(fx).to_have_count(0)
    expect(player).to_have_js_property("paused", False)


def check_preview(page, dialog, player):
    preview = dialog.locator("audio")
    play = dialog.get_by_role("button", name="Прослушать")
    play.click()
    expect(preview).to_have_js_property("paused", True)
    dialog.get_by_role("button", name="Включить на общем выходе").click()
    expect(preview).to_have_js_property("paused", False)
    dialog.get_by_label("Громкость, %").fill("55")
    page.keyboard.press("Escape")
    expect(dialog).to_contain_text("Сохранить правки?")
    expect(preview).to_have_js_property("paused", True)
    expect(player).to_have_js_property("paused", False)
    dialog.get_by_role("button", name="Продолжить правку").click()
    page.evaluate("""() => {
        window.testOutputs = [
          {deviceId:'default', kind:'audiooutput', groupId:'live', label:'Основной'},
          {deviceId:'speakers', kind:'audiooutput', groupId:'live', label:'Колонки'},
          {deviceId:'phones', kind:'audiooutput', groupId:'phones', label:'Наушники'}
        ]
        navigator.mediaDevices.enumerateDevices = async () => window.testOutputs
        AudioContext.prototype.setSinkId = async function(id) { window.lastPreviewSink = id }
        navigator.mediaDevices.dispatchEvent(new Event('devicechange'))
    }""")
    picker = dialog.get_by_label("Выход прослушивания")
    picker.select_option("phones")
    expect(picker.locator("option[value=speakers]")).to_have_count(0)
    play.click()
    expect(preview).to_have_js_property("paused", False)
    page.wait_for_function("window.lastPreviewSink === 'phones'")
    page.evaluate("testOutputs = []; navigator.mediaDevices.dispatchEvent(new Event('devicechange'))")
    expect(preview).to_have_js_property("paused", True)
    expect(preview).to_have_js_property("muted", True)
    expect(player).to_have_js_property("paused", False)
    expect(dialog).to_contain_text("Выход недоступен")
    picker.select_option("music")
    play.click()
    expect(preview).to_have_js_property("paused", True)
    dialog.get_by_role("button", name="Включить на общем выходе").click()
    expect(preview).to_have_js_property("paused", False)


def check_player(page, player, shots):
    panel = page.locator(".audio-player")
    expect(panel).to_contain_text("Играет")
    tabs = page.locator(".dock-tabs")
    skip = panel.get_by_role("button", name="Последние 10 секунд")
    expect(skip).to_have_count(0)
    assert panel.bounding_box()["height"] <= 86
    original = player.element_handle()
    for placement in ("сверху", "слева"):
        tabs.get_by_role("button", name="Ещё инструменты").click()
        tabs.get_by_text("Вид · вкладки " + placement).click()
        expect(player).to_have_js_property("paused", False)
        assert player.evaluate("(current, previous) => current === previous", original)
        if placement == "сверху":
            expect(skip).to_be_visible()
            assert panel.bounding_box()["height"] <= 68
        else:
            expect(skip).to_have_count(0)
    panel.get_by_role("button", name="Пауза").click()
    expect(panel).to_contain_text("Пауза")
    panel.get_by_role("button", name="Играть").click()
    expect(player).to_have_js_property("paused", False)
    panel.get_by_role("button", name="Выключить звук музыки").click()
    expect(player).to_have_js_property("muted", True)
    panel.get_by_role("button", name="Включить звук музыки").click()
    expect(player).to_have_js_property("muted", False)
    search = page.get_by_label("Найти дорожку")
    search.fill("Нет такой записи")
    expect(page.locator("#output-audio")).to_contain_text("Ничего не найдено")
    page.get_by_role("button", name="Сбросить фильтр", exact=True).click()
    expect(search).to_have_value("")
    panel.screenshot(path=shots / "compact.png")
