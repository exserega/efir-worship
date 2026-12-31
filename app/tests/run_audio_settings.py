"""Проверка настроек звука. Вся работа на временной базе с имитацией устройств."""

import argparse
from io import BytesIO
from pathlib import Path
import sys
from unittest.mock import patch
import wave

from playwright.sync_api import expect, sync_playwright

from run_editor_browser import preview, send

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from test_translation import synthetic


DEVICES = """if (navigator.mediaDevices) {
  const media = navigator.mediaDevices
  window.devices = [
    {kind:'audiooutput', deviceId:'via', label:'Dante Via Transmit'},
    {kind:'audiooutput', deviceId:'dvs', label:'DVS Transmit 3-4 (Dante Virtual Soundcard)'},
    {kind:'audioinput', deviceId:'mic', label:'DVS Receive 1-2 (Dante Virtual Soundcard)'}
  ]
  media.enumerateDevices = async () => window.devices
  window.capture = 0
  media.getUserMedia = async options => {
    window.capture++
    window.constraints = options.audio
    const ctx = new AudioContext()
    window.testStream = ctx.createMediaStreamDestination().stream
    return window.testStream
  }
  window.sinks = []
  HTMLMediaElement.prototype.setSinkId = async id => { window.checked = id }
  AudioContext.prototype.setSinkId = async function(id) {
    if (window.failure === id) throw new Error("unplugged")
    window.sinks.push(id)
  }
  const connect = AudioNode.prototype.connect
  AudioNode.prototype.connect = function(...args) {
    if (args[0] instanceof ChannelMergerNode) window.channel = args[2]
    if (this instanceof ChannelMergerNode && args[0] instanceof AudioDestinationNode) {
      const split = this.context.createChannelSplitter(2)
      connect.call(this, split)
      const analysers = [0, 1].map(i => {
        const meter = this.context.createAnalyser()
        split.connect(meter, i)
        return meter
      })
      window.peaks = () => analysers.map(a => {
        const values = new Float32Array(a.fftSize)
        a.getFloatTimeDomainData(values)
        return Math.max(...values)
      })
    }
    return connect.apply(this, args)
  }
  const Socket = WebSocket
  window.WebSocket = class extends Socket {
    constructor(url, ...args) {
      super(url, ...args)
      if (new URL(url).pathname === '/ws') window.feed = this
    }
  }
}"""


def upload(api, filename, data, scope):
    response = api.post("/api/media", params=dict(filename=filename, scope=scope), data=data)
    assert response.ok, response.text()
    return response.json()["id"]


def check(ctx, shots):
    api = ctx.request
    audio = BytesIO()
    with wave.open(audio, "wb") as wav:
        wav.setparams((2, 2, 16000, 0, "NONE", ""))
        wav.writeframes((b"\x00\x10\x00\x08" * 16 + b"\x00\xf0\x00\xf8" * 16) * 5000)
    upload(api, "silent.wav", audio.getvalue(), "audio")
    video = upload(api, "test.mp4", b"\0\0\0\x18ftypmp42" + bytes(80), "visual")
    page = ctx.new_page()
    page.goto("/")
    dialog = page.get_by_role("dialog", name="Настройки")
    audio_settings = dialog.get_by_role("button", name="Аудио", exact=True)
    speech = dialog.get_by_role("region", name="Речь", exact=True)
    source = speech.get_by_role("combobox", name="Вход", exact=True)

    def button(name):
        return page.get_by_role("button", name=name, exact=True)

    def open_settings():
        button("Эфир").click()
        page.get_by_role("menuitem", name="Настройки…", exact=True).click()

    def layout(name):
        if shots:
            dialog.screenshot(path=shots / (name + ".png"))
        overflow = dialog.evaluate("""el => [el, ...el.querySelectorAll('section,nav,.pref-content')]
            .filter(n => n.scrollWidth > n.clientWidth + 1)
            .map(n => [n.getAttribute('aria-label') ?? n.className, n.clientWidth, n.scrollWidth])""")
        assert not overflow, overflow

    before = api.get("/api/state").json()["revision"]
    open_settings()
    expect(dialog).to_be_visible()
    audio_settings.click()
    music = dialog.get_by_role("region", name="Музыка", exact=True)
    movie = dialog.get_by_role("region", name="Звук роликов", exact=True)
    for region, device, side in [(music, "via", "left"), (movie, "dvs", "right")]:
        region.get_by_role("combobox", name="Устройство", exact=True).select_option(device)
        region.get_by_role("combobox", name="Каналы", exact=True).select_option(side)
        region.get_by_text("Применить маршрут").click()
        expect(region.get_by_text("Применить маршрут")).to_have_count(0)
        assert page.evaluate("window.checked") == device
    music.get_by_role("slider").fill("43")
    button("Без звука · Музыка").click()
    layout("outputs")
    assert page.evaluate("!window.capture && !sinks.length")
    dialog.get_by_label("Поиск настроек").fill("микрофон")
    page.keyboard.press("Enter")
    expect(source).to_be_focused()
    source.select_option("browser")
    speech.get_by_role("combobox", name="Устройство", exact=True).select_option("mic")
    speech.get_by_role("combobox", name="Каналы", exact=True).select_option("right")
    assert page.evaluate("!window.capture")
    button("Проверить").click()
    page.wait_for_function("window.constraints?.deviceId.exact === 'mic' && constraints.channelCount.exact === 2")
    button("Остановить").click()
    assert page.evaluate("testStream.getTracks().every(t => t.readyState === 'ended')")
    source.select_option("dante")
    dialog.get_by_label("Приёмник в Via").select_option("efir")
    dialog.get_by_label("Канал Dante").select_option("1")
    button("Проверить").click()
    expect(dialog.get_by_text("-18 дБFS")).to_be_visible()
    expect(source).to_be_disabled()
    layout("input")
    dialog.get_by_role("button", name="Экраны", exact=True).click()
    expect(dialog.get_by_role("region", name="Выходы", exact=True)).to_be_visible()
    dialog.get_by_role("button", name="Перевод", exact=True).click()
    expect(dialog.get_by_text("Dante Via · Efir.Audio · правый канал")).to_be_visible()
    dialog.get_by_label("Спикер").select_option("en")
    layout("translation")
    dialog.get_by_role("button", name="Изменить", exact=True).click()
    expect(dialog.get_by_label("Приёмник в Via")).to_have_value("efir")
    expect(page.locator("#output-audio")).to_be_visible()
    page.keyboard.press("Escape")
    expect(dialog).to_have_count(0)
    assert before == api.get("/api/state").json()["revision"]
    assert not api.get("/api/translation/status").json()["run_id"]
    page.reload()
    page.locator(".audio-tracks button").first.click()
    page.wait_for_function("window.sinks.includes('via') && window.channel === 0")
    player = page.locator("audio").first
    assert player.evaluate("el => el.muted && el.volume === .43")
    page.keyboard.press("Control+,")
    audio_settings.click()
    button("Без звука · Музыка").click()
    expect(player).to_have_js_property("muted", False)
    page.wait_for_function("peaks()[0] > .005 && peaks()[1] === 0")
    music.get_by_role("combobox", name="Каналы", exact=True).select_option("right")
    music.get_by_text("Применить маршрут").click()
    page.wait_for_function("peaks()[1] > .005 && peaks()[0] === 0")
    page.evaluate("devices = devices.filter(d => d.deviceId !== 'via'); navigator.mediaDevices.dispatchEvent(new Event('devicechange'))")
    expect(player).to_have_js_property("muted", True)
    expect(music.get_by_role("alert")).to_be_visible()
    page.keyboard.press("Escape")

    send(api, "arm", value=True)
    send(api, "screen", surface="audience", value=True)
    send(api, "background", targets="program", asset_id=video, clip=True, fit="contain")
    audience = ctx.new_page()
    audience.goto("/display/audience")
    audience.wait_for_function("window.sinks.includes('dvs') && window.channel === 1")
    expect(audience.locator("video").first).to_have_js_property("muted", False)
    mirror = ctx.new_page()
    mirror.goto("/display/audience?mirror=1")
    expect(mirror.locator("video").first).to_have_js_property("muted", True)
    assert mirror.evaluate("!window.sinks.length")
    audience.evaluate("window.failure = 'dvs'")
    page.evaluate("""() => {
      const route = JSON.parse(localStorage.getItem('efir-output-video'))
      localStorage.setItem('efir-output-video', JSON.stringify({...route, routing:'left'}))
    }""")
    expect(audience.locator("video").first).to_have_js_property("muted", True)
    mirror.close()
    audience.close()
    send(api, "library", operation={"kind": "create_plan", "title": "Пустой план"})
    expect(page.locator(".slide-empty")).to_be_visible()
    page.evaluate("devices = []")
    open_settings()
    audio_settings.click()
    expect(dialog.get_by_text("Открыть список устройств")).to_be_visible()
    ctx.set_offline(True)
    page.evaluate("feed.close()")
    expect(dialog.get_by_text("Нет связи с сервером.", exact=False)).to_be_visible()
    for width in (1440, 760, 390, 320):
        page.set_viewport_size(dict(width=width, height=730))
        layout("offline-" + str(width))
    ctx.set_offline(False)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--dist", type=Path, required=True)
    parser.add_argument("--shots", type=Path)
    args = parser.parse_args()
    with patch("backend.audio_hub.open_dante_audio", synthetic), preview(args.dist.resolve()) as url, sync_playwright() as pw:
        browser = pw.chromium.launch(channel="chrome", args=["--mute-audio", "--autoplay-policy=no-user-gesture-required"])
        ctx = browser.new_context(base_url=url, viewport={"width": 1440, "height": 900})
        ctx.add_init_script(DEVICES)
        ctx.set_default_timeout(6000)
        errors = []
        ctx.on("weberror", lambda event: errors.append(str(event.error)))
        try:
            check(ctx, args.shots)
            assert not errors, errors
            print("OK: входы, каналы, проверка, выходы, смена и потеря устройства, зеркало, обрыв связи")
        finally:
            ctx.close()
            browser.close()
