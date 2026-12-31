"""Запуск музыки на изолированном пульте с управляемой задержкой выхода."""
import argparse
from io import BytesIO
from pathlib import Path
import wave

from playwright.sync_api import expect, sync_playwright

from run_audio_settings import upload
from local_preview import preview


ROUTE = """{
  const route = {id:'via', label:'Dante Via Transmit', routing:'stereo', volume:60, muted:false}
  localStorage.setItem('efir-output-music', JSON.stringify(route))
  window.contexts = 0
  window.sinks = []
  window.captures = 0
  window.AudioContext = class extends AudioContext {
    constructor(options) {
      super({...options, sinkId:{type:'none'}})
      window.contexts++
    }
    async setSinkId(id) {
      window.sinks.push(id)
      await new Promise(resolve => { window.connectDevice = resolve })
    }
  }
  HTMLMediaElement.prototype.captureStream = () => { window.captures++; throw Error('Лишний поток') }
  navigator.mediaDevices.enumerateDevices = async () => [{kind:'audiooutput',deviceId:'via'}]
}"""


def check(page):
    api = page.request
    sound = BytesIO()
    with wave.open(sound, 'wb') as wav:
        wav.setparams((2, 2, 48000, 0, "NONE", ""))
        wav.writeframes((b"\x00\x10\x00\x08" * 24 + b"\x00\xf0\x00\xf8" * 24) * 12000)
    for name in ("Первый", "Второй", "Третий"):
        upload(api, name+".wav", sound.getvalue(), "audio")
    page.goto("/")
    rows = page.locator(".audio-tracks .catalog-row")
    expect(rows).to_have_count(3)
    audio = page.locator(".audio-player audio")
    status = page.locator(".audio-player .music-state")
    toggle = page.locator(".audio-player .music-toggle")
    stop = page.locator(".audio-player .player-stop")
    rows.first.click()
    expect(status).to_contain_text("Запуск")
    expect(rows.first).to_have_attribute("aria-pressed", "true")
    page.wait_for_function("!!window.connectDevice")
    page.evaluate("window.originalPlayer=document.querySelector('.audio-player audio')")
    rows.last.click()
    expect(rows.last).to_have_attribute("aria-pressed", "true")
    expect(audio).to_have_js_property("paused", True)
    expect(audio).to_have_js_property("currentTime", 0)
    stop.click()
    page.evaluate("connectDevice()")
    expect(audio).to_have_js_property("muted", False)
    expect(audio).to_have_js_property("paused", True)
    for row in [rows.first, rows.last, rows.last, rows.nth(1)]:
        row.click()
        expect(row).to_have_attribute("data-playing", "true")
        page.wait_for_function("originalPlayer.currentTime > 0.05 && !originalPlayer.paused")
        assert audio.evaluate("el => el === originalPlayer")
        expect(page.locator(".audio-track-title")).to_contain_text(row.get_attribute("title"))
    page.wait_for_function("parseFloat(document.querySelector('.stereo-meter').style.getPropertyValue('--left')) > 0")
    toggle.click()
    expect(audio).to_have_js_property("paused", True)
    toggle.click()
    expect(status).to_contain_text("Играет")
    stop.click()
    expect(audio).to_have_js_property("paused", True)
    toggle.click()
    expect(status).to_contain_text("Играет")
    assert page.evaluate("[contexts,sinks,captures]") == [1, ["via"], 0]
    page.reload()
    rows.first.click()
    expect(status).to_contain_text("Запуск")
    rows.nth(1).click()
    rows.last.click()
    page.evaluate("connectDevice()")
    expect(rows.last).to_have_attribute("data-playing", "true")
    expect(rows.first).to_have_attribute("aria-pressed", "false")
    assert page.evaluate("[contexts,sinks,captures]") == [1, ["via"], 0]


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--dist", type=Path, required=True)
    args = parser.parse_args()
    with preview(args.dist.resolve()) as address, sync_playwright() as pw:
        browser = pw.chromium.launch(channel="chrome", args=["--mute-audio"])
        page = browser.new_page(base_url=address, viewport=dict(width=1440, height=900))
        page.set_default_timeout(6000)
        page.add_init_script(ROUTE)
        errors = []
        page.on("pageerror", lambda error: errors.append(str(error)))
        try:
            check(page)
            assert not errors, errors
            print("OK: запуск, отмена, смена дорожки, пауза, повтор и один аудиовыход")
        finally:
            browser.close()
