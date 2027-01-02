"""Exercise the bilingual desk in Chrome without touching the operator database."""
import json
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
    page.route("**/api/features", lambda route: route.fulfill(json=dict(meaning=False, web=False, ndi=False)))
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
    page.evaluate("""localStorage.setItem('efir.video-inputs.v1', JSON.stringify([
        {kind:'ndi', id:'sender', name:'Saved sender', address:'Source', ip:''},
        {kind:'web', id:'clock', name:'Saved clock', address:'efir:clock', ip:''}
    ]))""")
    page.reload()
    expect(first).to_be_visible()
    expect(root).to_have_attribute("lang", "en")
    rail = page.locator(".catalog-source")
    expect(rail.locator("nav button")).to_have_text(["Library", "Songs"])
    rail.get_by_role("button", name="Songs", exact=True).click()
    expect(rail.get_by_label("Update Agape")).to_have_count(0)
    expect(rail.locator("option[value=agape], option[value=copies]")).to_have_count(0)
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
    settings.get_by_role("button", name="Network", exact=True).click()
    expect(settings.locator('[data-setting="network.agape"]')).to_have_count(0)
    settings.get_by_role("button", name="Video input", exact=True).click()
    saved = settings.get_by_role("navigation", name="Video sources")
    expect(saved.get_by_text("Not installed")).to_have_count(2)
    saved.get_by_role("button", name="New source", exact=True).click()
    expect(settings.get_by_role("radio", name="Phone")).to_be_visible()
    for label in ("NDI", "Web"):
        expect(settings.get_by_role("radio", name=label, exact=True)).to_have_count(0)
    settings.get_by_label("Search settings").fill("agape")
    expect(settings.locator(".pref-result")).to_have_count(0)
    settings.get_by_label("Search settings").fill("")
    page.keyboard.press("Escape")
    page.locator("button[aria-controls='output-voice']").click()
    page.locator("#output-voice .speech-settings-toggle").click()
    language = page.locator("#output-voice").get_by_label("Spoken language")
    expect(language).to_have_value("en")
    page.keyboard.press("Control+f")
    quick = page.locator(".quick-find")
    query = quick.get_by_role("combobox")
    query.fill("invented empty query")
    expect(quick.get_by_role("button", name="Search the Bible for “invented empty query”")).to_be_visible()
    query.fill("Jn 3:16")
    offer = quick.get_by_role("button", name="Search the Bible for “Jn 3:16”")
    expect(offer).to_be_visible()
    expect(query).to_be_focused()
    offer.click()
    expect(quick).to_have_count(0)
    bible = page.locator(".bible-workspace")
    expect(bible.get_by_text("Genesis 1:1", exact=True).first).to_be_visible()
    bible.get_by_label("Audience theme", exact=True).select_option(label="Lower third")
    search = bible.locator(".search-form input")
    expect(search).to_have_value("Jn 3:16")
    search.fill("God so loved")
    expect(bible.locator(".verse-result").first).to_be_visible()
    expect(bible.get_by_label("Search by meaning manually")).to_have_count(0)
    # The query handed over by Quick Find must not come back after an import.
    edition = {"translation": "Invented edition", "verses": [
        {"reference": "Jude 1:1", "text": "Invented words", "translation": "Invented edition"}]}
    bible.locator(".bible-tools input[type=file]").set_input_files(
        {"name": "invented.json", "mimeType": "application/json", "buffer": json.dumps(edition).encode()})
    expect(bible.get_by_text("Import complete.", exact=False)).to_be_visible()
    page.evaluate("new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)))")
    expect(search).to_have_value("God so loved")
    search.fill("Jn 3:16")
    expect(bible.get_by_text("John 3:16", exact=True)).to_have_count(3)
    bsb = "Berean Standard Bible (BSB)"
    expect(bible.locator(".verse-result small").first).to_have_text(bsb)
    search.press("Enter")
    expect(bible.get_by_label("Chapter translation")).to_have_value(bsb)
    assert page.request.get("/api/state").json()["program"] == program

    page.goto("/scripture/assistant")
    expect(page.get_by_text("Scripture assistant", exact=True)).to_be_visible()
    lookup = page.locator(".assistant-lookup")
    lookup.locator("summary").click()
    lookup.locator("input").fill("Jn 3:16")
    lookup.locator("input").press("Enter")
    expect(lookup.locator(".assistant-choice small").first).to_have_text(bsb)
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
