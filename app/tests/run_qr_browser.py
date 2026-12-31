"""Слайды перевода на временном сервере, QR проверяется локально без облака."""

import argparse
from base64 import b64encode
from pathlib import Path
from tempfile import TemporaryDirectory

from playwright.sync_api import expect, sync_playwright

from run_editor_browser import preview, send

URL = 'https://example.org/translate/'
DECODER = Path(__file__).resolve().parents[1] / 'frontend/node_modules/jsqr/dist/jsQR.js'


def picture(name, data):
    return {"name": name + ".png", "mimeType": "image/png", "buffer": data}


def close_feeds(tab):
    # При уходе со страницы Chrome на Windows может сбросить TCP раньше
    # ответа сервера на закрытие WebSocket. Дожидаемся завершения обмена.
    tab.evaluate("() => window.feeds.forEach(socket => socket.close(1000))")
    tab.wait_for_function("window.feeds.size === 0", polling=25)


def check(page, shots):
    api = page.request
    send(api, "publish", targets="program", slide_id="welcome")
    for target in ("obs", "audience", "stage"):
        send(api, "screen", surface=target, value=True)
    output = page.context.new_page()
    output.goto("/display/audience")
    output.add_script_tag(path=DECODER)
    page.goto("/")
    page.bring_to_front()
    panel = page.locator(".translation-dock")
    studio = panel.locator(".qr-studio")
    upload = panel.locator(".qr-slides > input[type=file]")

    def btn(name):
        return panel.get_by_role("button", name=name, exact=True)

    def shot(name, target=panel):
        assert target.evaluate("el => el.scrollWidth <= el.clientWidth + 1")
        if shots:
            target.screenshot(path=shots / (name + ".png"))

    def show_panel():
        page.locator(".topbar").get_by_role("button", name="Перевод", exact=True).click()
        expect(panel).to_be_visible()

    def visible_code():
        frame = output.locator(".qr-frame")
        expect(frame).to_have_count(1)
        png = frame.screenshot()
        actual = output.evaluate("""async src => {
          const image = new Image()
          image.src = 'data:image/png;base64,'+src
          await image.decode()
          const canvas = document.createElement('canvas')
          canvas.width = image.width
          canvas.height = image.height
          const ctx = canvas.getContext('2d')
          ctx.drawImage(image,0,0)
          const pixels = ctx.getImageData(0,0,canvas.width,canvas.height)
          return jsQR(pixels.data, pixels.width, pixels.height)?.data
        }""", b64encode(png).decode('ascii'))
        assert actual == URL, actual
        return png

    def menu(name):
        btn("Действия со слайдом").click()
        btn(name).click()

    def choose_file(name, data):
        with page.expect_file_chooser() as pending:
            btn(name).click()
        pending.value.set_files(data)

    show_panel()
    expect(btn("Добавить фото")).to_be_visible()
    shot("empty")
    # Чужая ссылка не должна попасть в медиатеку или в программу.
    other = page.context.new_page()
    other.add_init_script("""{
      const Native=window.WebSocket;
      window.WebSocket=class extends Native {
        constructor(url, ...args) {
          super(url, ...args);
          if (new URL(url).pathname === '/ws/translation') {
            this.addEventListener('message', event => {
              const data = JSON.parse(event.data);
              data.url = 'https://example.org/another/';
              Object.defineProperty(event,'data',{value:JSON.stringify(data)});
            });
          }
        }
      }
    }""")
    other.goto("/")
    other.locator(".topbar").get_by_role("button", name="Перевод", exact=True).click()
    other.get_by_text("Создать без фото", exact=True).click()
    wrong = picture("Другой адрес", other.locator(".qr-studio .qr-code").screenshot())
    close_feeds(other)
    other.goto("about:blank")
    other.close()
    choose_file("Загрузить готовый слайд", wrong)
    expect(panel.get_by_text("QR ведёт на другой адрес", exact=False)).to_be_visible()
    assert not api.get("/api/media").json()
    # Для фона используем тестовое изображение без QR.
    bg = page.context.new_page()
    bg.set_content('<body style="background:linear-gradient(40deg,#0c264a,#82a8dd)">')
    photo = picture("Воскресная служба", bg.screenshot())
    bg.close()
    choose_file("Добавить фото", photo)
    expect(studio).to_be_visible()
    expect(studio.locator(".qr-code")).to_have_count(1)
    shot("studio", studio)
    btn("Слева").click()
    btn("Справа").click()
    page.set_viewport_size({"width":390,"height":844})
    shot("studio-small",studio)
    btn("Сохранить").click()
    expect(studio).to_have_count(0)
    expect(output.locator(".qr-frame")).to_have_count(0)
    shot("narrow")
    page.set_viewport_size({"width":1850,"height":950})
    shot("wide")
    for protected in (True, False):
        page.locator(".desk-menu-button").click()
        page.get_by_role("checkbox", name="Режим служения").set_checked(protected)
        page.keyboard.press("Escape")
        btn("Действия со слайдом").click()
        if protected:
            expect(btn("Удалить вариант")).to_be_disabled()
        else:
            expect(btn("Удалить вариант")).to_be_enabled()
        page.keyboard.press("Escape")
    btn("Показать QR в зале").click()
    expect(btn("Снять QR с экрана")).to_be_visible()
    shot("showing")
    for height in (1080, 720):
        output.set_viewport_size({"width":1920,"height":height})
        source = visible_code()
        box = output.locator(".qr-frame").bounding_box()
        assert box['width'] == 1920 and box['height'] == height
        shot("led-" + str(height),output.locator(".qr-frame"))
        state = api.get("/api/state").json()
        assert not state["outputs"]["obs"]["layers"]["props"]
        assert not state["outputs"]["stage"]["layers"]["props"]

    menu("Изменить")
    studio.get_by_label("Подпись").fill("Новая подпись")
    btn("Отмена").click()
    expect(output.locator(".qr-caption")).to_have_text("Перевод на телефоне")
    menu("Изменить")
    studio.get_by_label("Название").fill("Копия")
    btn("Сохранить как новый").click()
    expect(btn("Заменить в зале")).to_be_visible()
    assert len(api.get("/api/media").json()) == 1
    btn("Действия со слайдом").click()
    choose_file("Добавить готовый слайд", picture("Готовый слайд",source))
    expect(studio).to_be_visible()
    expect(studio.locator(".qr-code")).to_have_count(0)
    expect(studio.locator(".qr-confirm")).to_have_count(0)
    btn("Сохранить").click()
    expect(studio).to_have_count(0)
    assert len(api.get("/api/state").json()["props"]) == 3
    btn("Заменить в зале").click()
    expect(output.locator(".qr-code")).to_have_count(0)
    visible_code()
    btn("Снять QR с экрана").click()
    expect(output.locator(".qr-frame")).to_have_count(0)
    assert api.get("/api/state").json()["program"]["base_id"] == "welcome"
    close_feeds(page)
    page.reload()
    show_panel()
    expect(panel.locator(".qr-bar span")).to_have_text("Готовый слайд")
    btn("Показать QR в зале").click()
    visible_code()
    btn("Снять QR с экрана").click()
    expect(output.locator(".qr-frame")).to_have_count(0)
    for tab in (page,output):
        close_feeds(tab)
        tab.goto("about:blank")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--dist", type=Path, required=True)
    parser.add_argument("--shots", type=Path)
    args = parser.parse_args()
    with TemporaryDirectory() as tmp:
        env = Path(tmp) / "profile.env"
        env.write_text(f"API_BASE_URL={URL}\nPUBLIC_BASE_URL={URL}\nGEMINI_PROVIDER=vertex\nGOOGLE_CLOUD_PROJECT=test\n")
        with preview(args.dist.resolve(), translation_env=env) as url, sync_playwright() as pw:
            browser = pw.chromium.launch(channel="chrome")
            ctx = browser.new_context(base_url=url, viewport={"width":1440, "height":900})
            ctx.add_init_script("""{
              window.feeds = new Set()
              window.WebSocket = class extends window.WebSocket {
                constructor(...args) {
                  super(...args)
                  window.feeds.add(this)
                  this.addEventListener('close', () => window.feeds.delete(this))
                }
              }
            }""")
            ctx.set_default_timeout(7000)
            errors = []
            ctx.on("weberror",lambda event: errors.append(str(event.error)))
            try:
                check(ctx.new_page(), args.shots)
                assert not errors, errors
            finally:
                ctx.close()
                browser.close()
    print("OK")
