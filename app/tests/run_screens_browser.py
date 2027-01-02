"""Настройка выходов и обработка потери монитора с имитацией сообщений WebView2."""

import argparse
from pathlib import Path

from playwright.sync_api import expect, sync_playwright
from run_editor_browser import preview, send

HOST = """{
    const bridge = window.chrome.webview = new EventTarget()
    window.commands = []
    const devices = [
        {device:'left', label:'Монитор 1 · 1920×1080', x:-1920,y:180,width:1920,height:1080,route:null},
        {device:'right', label:'Монитор 2 · 2560×1440 · основной', x:0,y:0,width:2560,height:1440,primary:true,route:null}
    ]
    const slots = []
    window.message = data => bridge.dispatchEvent(new MessageEvent('message',{data}))
    window.report = (status) => {
        if (window.rehearsal) {
            message({type:'stage-monitor',rehearsal:true,devices:[],slots:[],labels:{}})
            return
        }
        if (status) slots[0].status = status
        const labels = Object.fromEntries(slots.filter(s => s.status !== 'missing').map(s => [s.slot,s.label]))
        message({type:'stage-monitor',rehearsal:false,devices,slots:structuredClone(slots),labels})
    }
    bridge.postMessage = value => {
        commands.push(value)
        if (value === 'output-ready') message({type:'output-settings',settings:{zone:'left',slides:false}})
        if (value === 'stage-monitor') report()
        if (!value.startsWith('displays:')) return
        const cmd = JSON.parse(value.slice(9))
        if (cmd.action === 'assign') {
            const d=devices.find(d => d.device === cmd.device)
            if (d.route) throw Error('Busy')
            d.route=cmd.slot
            slots.push({slot:cmd.slot,route:cmd.slot,device:d.device,saved:true,status:'ready',label:d.label})
        }
        if (cmd.action === 'settings') slots[0].settings=cmd.settings
        if (cmd.action === 'detach') {
            slots.splice(0,1)
            devices[0].route=null
        }
        report()
    }
}"""


def check(page, shots):
    page.add_init_script(HOST)
    page.goto("/")
    setup = page.locator(".screen-setup")
    buttons = page.locator(".quick-outputs")
    hall = buttons.get_by_role("button", name="Экран для зала")
    api = page.request
    before = api.get("/api/state").json()["revision"]
    hall.click()
    expect(setup).to_be_visible()
    hall_switch = setup.get_by_role("switch", name="Выход «Зал»", exact=True)
    expect(hall_switch).to_be_disabled()
    setup.get_by_role("button", name="Подпись кнопки «Сцена»").click()
    setup.get_by_label("Подпись кнопки «Сцена»").fill("Сцена для музыкантов")
    setup.get_by_label("Сохранить подпись").click()
    expect(buttons.get_by_role("button", name="Сцена для музыкантов")).to_be_visible()
    expect(buttons.get_by_role("button", name="OBS")).to_have_count(0)
    assert api.get("/api/state").json()["revision"] == before
    if shots:
        setup.screenshot(path=shots / "unassigned.png")
    page.evaluate("message({type:'stage-monitor',rehearsal:false,devices:[],slots:[],labels:{}})")
    expect(setup.get_by_text("Windows не сообщает о подключённых мониторах.")).to_be_visible()
    page.evaluate("report()")
    setup.locator(".display-map button").first.click()
    expect(hall_switch).to_be_enabled()
    setup.get_by_text("Основная сцена",exact=True).click()
    expect(setup.locator(".display-map button").first).to_be_disabled()
    setup.locator(".screen-row").first.click()
    for width in (1440,760,390):
        page.set_viewport_size({"width":width,"height":860})
        assert setup.evaluate("(el) => el.scrollWidth <= el.clientWidth+1")
        if shots:
            setup.screenshot(path=shots / f"setup-{width}.png")
    page.set_viewport_size({"width":1440,"height":900})
    setup.get_by_role("button", name="Настроить ›").click()
    setup.get_by_role("radio", name="Слои", exact=True).click()
    setup.get_by_label("Слайды и стихи").uncheck()
    setup.get_by_text("Применить к экрану").click()
    assert not page.evaluate("JSON.parse(commands.filter(c=>c.includes('settings')).at(-1).slice(9)).settings.slides")
    setup.get_by_role("button", name="Назад", exact=True).click()
    page.once("dialog", lambda d: d.dismiss())
    setup.get_by_role("button", name="Сетка", exact=True).click()
    assert not page.evaluate("commands.some(c=>c.includes('grid'))")
    page.once("dialog", lambda d: d.accept())
    setup.get_by_role("button", name="Полосы", exact=True).click()
    assert page.evaluate("commands.some(c=>c.includes('bars'))")
    assert api.get("/api/state").json()["revision"] == before
    page.keyboard.press("Escape")
    page.keyboard.press("Control+,")
    preferences = page.get_by_role("dialog", name="Настройки", exact=True)
    preferences.get_by_role("button", name="Экраны", exact=True).click()
    expect(preferences.locator(".display-map")).to_be_visible()
    identify_hint = preferences.locator(".identify").get_by_role("button", name="Пояснение")
    preferences.get_by_role("button", name="Определить экраны").press("Tab")
    expect(identify_hint).to_be_focused()
    expect(preferences.get_by_role("tooltip")).to_contain_text("На всех мониторах")
    identify_hint.press("Escape")
    expect(preferences.get_by_role("tooltip")).to_have_count(0)
    expect(preferences).to_be_visible()
    page.evaluate("window.rehearsal=true; report()")
    expect(preferences.locator(".display-map")).to_have_count(0)
    expect(preferences.get_by_text("Экраны · репетиция")).to_be_visible()
    expect(preferences.locator(".pref-virtual")).to_contain_text("физические мониторы скрыты")
    if shots:
        preferences.screenshot(path=shots / "rehearsal.png")
    page.evaluate("window.rehearsal=false; report()")
    expect(preferences.locator(".display-map button")).to_have_count(2)
    setup.get_by_role("button", name="Настроить ›").click()
    setup.get_by_role("radio", name="Цвет", exact=True).click()
    setup.get_by_label("Яркость").fill("79")
    preferences.get_by_role("button", name="Аудио", exact=True).click()
    expect(preferences.get_by_role("combobox", name="Вход", exact=True)).to_be_visible()
    preferences.get_by_role("button", name="Экраны", exact=True).click()
    expect(setup.get_by_label("Яркость")).to_have_value("79")
    setup.get_by_text("Отмена", exact=True).click()
    setup.get_by_role("button", name="Назад", exact=True).click()
    setup.get_by_text("Основная сцена", exact=True).click()
    setup.get_by_role("button", name="Изменить…", exact=True).click()
    expect(page.locator(".stage-studio")).to_be_visible()
    page.keyboard.press("Escape")
    expect(page.locator(".stage-studio")).to_have_count(0)
    expect(preferences).to_be_visible()
    setup.locator(".screen-row").first.click()
    for width in (1440,760,390,320):
        page.set_viewport_size({"width":width,"height":800})
        assert preferences.evaluate("""el => [el, ...el.querySelectorAll('.pref-content')].
            every(n=>n.scrollWidth <= n.clientWidth + 1)"""), width
        if shots:
            preferences.screenshot(path=shots / f"inside-{width}.png")
    page.set_viewport_size({"width":1440,"height":900})
    assert api.get("/api/state").json()["revision"] == before
    setup.get_by_role("switch", name="Выход «Зал»", exact=True).click()
    expect(hall).to_have_attribute("aria-pressed","true")
    page.keyboard.press("Escape")
    page.evaluate("report('live')")
    expect(hall).to_have_attribute("data-warning","false")
    expect(hall).to_have_attribute("data-live", "true")
    expect(hall.locator("small")).to_have_text("В эфире")
    if shots:
        page.locator(".topbar").screenshot(path=shots / "on-air.png")
    page.emulate_media(reduced_motion="reduce")
    expect(hall.locator("svg")).to_have_css("animation-name", "none")
    page.evaluate("report('missing')")
    expect(hall).to_have_attribute("data-live", "false")
    expect(hall).to_have_attribute("data-warning","true")
    expect(hall.locator("small")).to_be_visible()
    expect(hall.locator("small")).to_have_text("Нет монитора")
    expect(hall.locator("small")).to_have_css("color", "rgb(230, 195, 136)")
    if shots:
        page.locator(".topbar").screenshot(path=shots / "missing-monitor.png")
    for width in (390,1440):
        page.set_viewport_size({"width":width,"height":900})
        page.evaluate("report('lost')")
        expect(hall).to_have_attribute("title", "Выключить Зал · Нет связи")
        page.evaluate("report('live')")
        expect(hall).to_have_attribute("data-warning","false")
    page.evaluate("report('missing')")
    page.keyboard.press("Control+1")
    expect(hall).to_have_attribute("aria-pressed","false")
    page.keyboard.press("Control+Alt+1")
    expect(setup).to_be_visible()
    setup.get_by_title("Добавить экран сцены").click()
    setup.get_by_label("Название сцены").fill("Хор")
    setup.get_by_text("Создать", exact=True).click()
    expect(setup.get_by_role("region", name="Хор · вывод", exact=True)).to_be_visible()
    setup.get_by_role("button", name="Изменить…", exact=True).click()
    expect(page.locator(".stage-studio")).to_contain_text("· Хор")
    page.get_by_text("К пульту",exact=True).click()
    expect(page.locator(".stage-studio")).to_have_count(0)
    page.evaluate("report('ready')")
    expect(hall).to_have_attribute("title", "Включить Зал · Монитор 1 · 1920×1080")
    page.keyboard.press("Control+1")
    expect(hall).to_have_attribute("aria-pressed","true")
    send(api,"publish",targets="program",slide_id="welcome")
    page.add_init_script("""{
        const Socket = window.WebSocket
        window.WebSocket = class extends Socket {
            constructor(...args) {
                super(...args)
                window.lastSocket = this
                if (window.disconnect) this.close()
            }
        }
    }""")
    page.goto("/display/audience?physical=1")
    expect(page.locator(".viewer")).to_have_css("width","720px")
    expect(page.locator(".surface-content, .fullscreen")).to_have_count(0)
    page.evaluate("message({type:'output-settings',settings:{corners:[5,0,0,0,0,0,0,0]}})")
    expect(page.locator(".surface-content")).to_be_visible()
    assert page.locator(".viewer").evaluate("el => el.style.transform.startsWith('matrix3d')")
    page.evaluate("window.disconnect=true; lastSocket.close()")
    page.wait_for_function("commands.includes('output-lost')")
    expect(page.locator(".surface-content")).to_have_count(0)
    page.evaluate("window.disconnect=false")
    expect(page.locator(".surface-content")).to_be_visible()
    send(api,"black",targets=["audience"],value=True)
    expect(page.locator(".surface-content")).to_have_count(0)
    expect(page.locator(".viewer")).to_have_css("background-color","rgb(0, 0, 0)")
    send(api,"screen",surface="audience",value=False)
    page.wait_for_function("commands.includes('output-off')")
    assert page.evaluate("commands.includes('output-on')")
    page.goto("about:blank")


def check_windows(page):
    send(page.request, "arm", value=False)
    page.goto("/")
    for surface, label in (("audience", "Экран для зала"), ("stage", "Сцена для музыкантов")):
        toggle = page.locator(".quick-outputs").get_by_role("button", name=label)
        expect(toggle).to_have_attribute("aria-pressed", "false")
        with page.expect_popup() as opened:
            toggle.click()
        popup = opened.value
        popup.wait_for_url("**/display/" + surface)
        expect(toggle).to_have_attribute("aria-pressed", "true")
        assert popup.evaluate("window.name") == "efir-" + surface
        popup.evaluate("window.kept = true")
        for reload in (False, True):
            toggle.click()
            expect(toggle).to_have_attribute("aria-pressed", "false")
            assert not popup.is_closed()
            if reload:
                page.reload()
            toggle.click()
            expect(toggle).to_have_attribute("aria-pressed", "true")
            assert popup.evaluate("window.kept")
            assert len(page.context.pages) == 2
        toggle.click()
        expect(toggle).to_have_attribute("aria-pressed", "false")
        popup.close()
    # Окно, открытое заранее из настроек, показ находит и второе не создаёт.
    page.keyboard.press("Control+,")
    preferences = page.get_by_role("dialog", name="Настройки", exact=True)
    preferences.get_by_role("button", name="Экраны", exact=True).click()
    with page.expect_popup() as opened:
        preferences.get_by_role("link", name="Открыть выход «Зал»").click()
    opened.value.wait_for_url("**/display/audience")
    page.keyboard.press("Escape")
    toggle = page.locator(".quick-outputs").get_by_role("button", name="Экран для зала")
    toggle.click()
    expect(toggle).to_have_attribute("aria-pressed", "true")
    assert len(page.context.pages) == 2
    toggle.click()
    expect(toggle).to_have_attribute("aria-pressed", "false")
    opened.value.close()
    page.evaluate("window.open = () => null")
    page.locator(".quick-outputs").get_by_role("button", name="Экран для зала").click()
    expect(page.get_by_text("Браузер заблокировал окно.", exact=False)).to_contain_text("/display/audience")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--dist",type=Path,required=True)
    parser.add_argument("--shots",type=Path)
    args = parser.parse_args()
    with preview(args.dist.resolve()) as url, sync_playwright() as pw:
        browser = pw.chromium.launch(channel="chrome")
        ctx = browser.new_context(base_url=url,viewport={"width":1440,"height":900})
        ctx.set_default_timeout(5000)
        errors = []
        ctx.on("weberror",lambda event: errors.append(str(event.error)))
        try:
            host = ctx.new_page()
            check(host,args.shots)
            host.close()
            check_windows(ctx.new_page())
            assert not errors, errors
        finally:
            ctx.close()
            browser.close()
    print("OK")
