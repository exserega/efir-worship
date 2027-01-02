"""Изолированная страница. В пульт и зрительские окна передаются только кадры."""

import asyncio
import os
import socket
from ipaddress import ip_address
from pathlib import Path
from string import Template
from urllib.parse import urlsplit

from playwright.async_api import Error as BrowserError, async_playwright


def browser_installed() -> bool:
    paths = ("Microsoft/Edge/Application/msedge.exe", "Google/Chrome/Application/chrome.exe")
    return any((Path(root) / path).is_file()
               for key in ("PROGRAMFILES", "PROGRAMFILES(X86)", "LOCALAPPDATA")
               if (root := os.getenv(key)) for path in paths)


CLOCK = Template("""<!doctype html><html lang="$language"><meta charset=utf-8><style>
body {margin:0;display:grid;place-content:center;height:100vh;text-align:center;
background:#102439;color:white;font:500 5vw 'Segoe UI',sans-serif}
time {font:bold 19vw 'Segoe UI';font-variant-numeric:tabular-nums}
</style><time></time><div></div><script>
function tick(){
 const now=new Date()
 document.querySelector('time').textContent=now.toLocaleTimeString('$locale',{hourCycle:'h23'})
 document.querySelector('div').textContent=now.toLocaleDateString('$locale',
 {weekday:'long',day:'numeric',month:'long'})
}
tick();setInterval(tick,500)
</script></html>""")


def clock_page(language=None):
    if language is None:
        language = os.getenv("EFIR_LANGUAGE")
    if language == "en":
        return CLOCK.substitute(language="en", locale="en-US")
    return CLOCK.substitute(language="ru", locale="ru-RU")


async def public_site(url):
    try:
        parts = urlsplit(url)
        if (parts.scheme != "https" or not parts.hostname or parts.username or parts.password
                or parts.port not in (None, 443) or "\\" in url):
            return False
        addresses = await asyncio.get_running_loop().getaddrinfo(parts.hostname, 443, type=socket.SOCK_STREAM)
        return bool(addresses) and all(ip_address(item[4][0]).is_global for item in addresses)
    except (OSError, ValueError, UnicodeError):
        return False


async def web_session(session, url, language=None):
    clock = url == "efir:clock"
    if not clock and not await public_site(url):
        raise ValueError("Укажите доступную публичную страницу HTTPS без логина и пароля.")
    await session.status("Загрузка страницы")
    async with async_playwright() as pw:
        browser = None
        for channel in ("msedge", "chrome"):
            try:
                browser = await pw.chromium.launch(channel=channel, chromium_sandbox=True,
                                                   args=["--mute-audio", "--disable-background-networking",
                                                         "--force-webrtc-ip-handling-policy=disable_non_proxied_udp"])
                break
            except BrowserError:
                continue
        if not browser:
            raise ValueError("Для предпросмотра страницы нужен установленный Microsoft Edge или Google Chrome.")
        try:
            context = await browser.new_context(viewport={"width": 1280, "height": 720},
                                                accept_downloads=False, permissions=[], service_workers="block")
            page = await context.new_page()
            context.on("page", lambda popup: asyncio.create_task(popup.close()))
            page.on("dialog", lambda dialog: asyncio.create_task(dialog.dismiss()))
            denied = False

            async def guard(route):
                nonlocal denied
                request = route.request
                target = request.url
                navigation = request.is_navigation_request()
                if (not clock and request.method in ("HEAD", "GET") and
                        (not navigation or urlsplit(target).hostname == urlsplit(url).hostname)
                        and await public_site(target)):
                    await route.continue_()
                else:
                    if navigation and request.frame == page.main_frame:
                        denied = True
                    await route.abort()

            await context.route("**/*", guard)
            await context.route_web_socket("**/*", lambda ws: ws.close())
            if clock:
                await page.set_content(clock_page(language))
            else:
                response = await page.goto(url, wait_until="domcontentloaded", timeout=15000)
                if not response or not response.ok:
                    raise ValueError("Сайт не отдал страницу. Проверьте адрес и доступность.")
                await page.wait_for_timeout(800)
            while True:
                if denied or page.url.startswith("chrome-error:") or await page.locator("input[type=password]").count():
                    raise ValueError("Страница недоступна или требует входа.")
                data = await page.screenshot(type="jpeg", quality=83, timeout=4000)
                if not denied:
                    session.publish(data)
                await asyncio.sleep(.4)
        except BrowserError as error:
            raise ValueError("Страница не открылась. Проверьте адрес и соединение.") from error
        finally:
            await browser.close()
