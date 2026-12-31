"""Упаковать прозрачный знак пульта в значок для Windows и браузера через локальный Chrome."""

from base64 import b64decode, b64encode
from pathlib import Path
from struct import pack

from playwright.sync_api import sync_playwright


ASSETS = Path(__file__).resolve().parents[1] / "frontend/public/assets"
SIZES = (16, 20, 24, 32, 40, 48, 64, 96, 128, 144, 192, 256)


def render():
    url = "data:image/png;base64," + b64encode((ASSETS / "ether.png").read_bytes()).decode()
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(channel="chrome")
        page = browser.new_page()
        images = page.evaluate("""async ([url, sizes]) => {
            const logo = new Image()
            logo.src = url
            await logo.decode()
            return sizes.map(size => {
                const canvas = document.createElement('canvas')
                canvas.width = canvas.height = size
                const ctx = canvas.getContext('2d')
                if (logo.naturalWidth !== logo.naturalHeight) throw new Error('Ожидается квадратный PNG')
                ctx.imageSmoothingQuality = 'high'
                ctx.drawImage(logo, 0, 0, size, size)
                return canvas.toDataURL().split(',')[1]
            })
        }""", [url, SIZES])
        browser.close()
    return [b64decode(image) for image in images]


def build_icon():
    images = render()
    directory = bytearray(pack("<HHH", 0, 1, len(images)))
    offset = len(directory) + 16 * len(images)
    for size, png in zip(SIZES, images, strict=True):
        # В каталоге ICO размер 256 кодируется нулём.
        side = size if size < 256 else 0
        directory.extend(pack("<BBBBHHII", side, side, 0, 0, 1, 32, len(png), offset))
        offset += len(png)
    (ASSETS / "ether.ico").write_bytes(directory + b"".join(images))


if __name__ == "__main__":
    build_icon()
