"""Exercise the bilingual desk in Chrome without touching the operator database."""
from pathlib import Path
import sys
from tempfile import TemporaryDirectory

from playwright.sync_api import expect, sync_playwright

from local_preview import preview

APP = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(APP))
from backend.bundled_translations import DIRECTORY, install
from backend.store import Store


def exercise(page):
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.goto("/")
    root = page.locator("html")
    first = page.locator("#deck-slide-welcome")
    expect(first).to_be_visible()
    expect(root).to_have_attribute("lang", "ru")
    original = first.inner_text()
    program = page.request.get("/api/state").json()["program"]

    for accept in (False, True):
        page.once("dialog", lambda dialog: dialog.accept() if accept else dialog.dismiss())
        page.locator(".app-menu button").first.click()
        page.get_by_role("menuitem", name="English").click()
        expect(root).to_have_attribute("lang", "en" if accept else "ru")
    expect(first).to_be_visible()
    assert first.inner_text() == original
    page.reload()
    expect(first).to_be_visible()
    expect(root).to_have_attribute("lang", "en")
    page.keyboard.press("Control+,")
    settings = page.locator(".efir-settings")
    expect(settings.get_by_role("combobox", name="Language", exact=True)).to_have_value("en")
    page.set_viewport_size({"width": 1920, "height": 1080})
    content = settings.locator(".pref-content")
    assert content.evaluate("e => e.scrollHeight <= e.clientHeight + 1")
    page.set_viewport_size({"width": 1366, "height": 768})
    for tab in settings.locator(".pref-body nav button").all():
        tab.click()
        assert not page.evaluate("document.documentElement.scrollWidth > innerWidth")
    page.keyboard.press("Escape")
    page.locator("button[aria-controls='output-voice']").click()
    page.locator("#output-voice .speech-settings-toggle").click()
    language = page.locator("#output-voice").get_by_label("Spoken language")
    expect(language).to_have_value("ru")
    language.select_option("en")
    page.keyboard.press("Control+k")
    bible = page.locator(".bible-workspace")
    expect(bible.get_by_text("Genesis 1:1", exact=True).first).to_be_visible()
    bible.get_by_label("Audience theme", exact=True).select_option(label="Lower third")
    search = bible.locator(".search-form input")
    search.fill("Jn 3:16")
    expect(bible.get_by_text("John 3:16", exact=True)).to_have_count(3)
    assert page.request.get("/api/state").json()["program"] == program

    page.goto("/scripture/assistant")
    expect(page.get_by_text("Scripture assistant", exact=True)).to_be_visible()
    page.goto("/")
    expect(first).to_be_visible()
    page.keyboard.press("Control+,")
    page.once("dialog", lambda dialog: dialog.accept())
    settings.get_by_role("combobox", name="Language", exact=True).select_option("ru")
    expect(root).to_have_attribute("lang", "ru")
    expect(first).to_be_visible()
    assert first.inner_text() == original
    assert page.request.get("/api/state").json()["program"] == program
    assert not errors, errors


if __name__ == "__main__":
    with TemporaryDirectory() as folder:
        path = Path(folder) / "demo.sqlite3"
        store = Store(path)
        try:
            install(store, DIRECTORY)
        finally:
            store.close()
        with preview(APP / "frontend/dist", path) as url, sync_playwright() as pw:
            browser = pw.chromium.launch(channel="chrome", args=["--mute-audio"])
            try:
                exercise(browser.new_page(base_url=url, viewport={"width": 1366, "height": 768}))
            finally:
                browser.close()
    print("PASS: language switch, settings, speech, Bible, assistant and unchanged slides")
