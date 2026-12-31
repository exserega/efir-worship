"""Карточки на смешанном каталоге и гарнитура всего текста одной песни."""

import argparse
from copy import deepcopy
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

from run_editor_browser import open_editor, prepare, preview, send


def cards(page, shots, width):
    rows = [
        ("2", "Әр күнде әнімді айтамын"),
        ("3", "Double-click to edit\n[Куплет]\nТаңғы нұр өзенге түсті"),
        ("30 псалм", "Куплет 1\nСвет над рекой\nНа воде дрожат лучи\n"
         "Ветер вдаль уносит тучи\nИ звенят в саду ключи\n"
         "Припев\nБудем петь на рассвете\nПусть звучит благодарность\nВ каждом доме и сердце\n"
         "Куплет 2\nНовый день открывает\nЗа горами тропу\n"
         "Бридж\nМы идём по дороге\nИ встречаем друзей\n"
         "Припев\nБудем петь на рассвете\nПусть звучит благодарность\nВ каждом доме и сердце"),
        ("5", "Double-click to edit"),
        ("Адна́й", "Вечность звучит в тишине"),
        ("Алая заря над горами и долинами в начале долгого пути", "Заря приходит тихо"),
        ("Благодарение", "Благодарение\nС каждой новой зарёй"),
        ("В начале", "На берегу мы начнём песню"),
    ]
    items = [dict(id=str(i), title=name, text=text) for i, (name, text) in enumerate(rows)]
    songs = [dict(items[i], version="1", changed=i == 4) for i in (2, 4)]
    local = [item for i, item in enumerate(items) if i not in (2, 4)]
    data = dict(configured=False, generation=1, synced=None, lists=[], local=local, songs=songs)
    page.route("**/api/catalog*", lambda route: route.fulfill(json=data))
    page.goto("/")
    rail = page.locator(".catalog-source")
    expect(rail.get_by_text("Материалы", exact=True)).to_have_attribute("aria-pressed", "true")
    materials = rail.evaluate("el => getComputedStyle(el).backgroundColor")
    rail.get_by_role("button",name="Песни",exact=True).click()
    results = rail.locator(".song-result")
    expect(results).to_have_count(len(rows))
    page.evaluate("document.fonts.ready")
    if shots:
        rail.screenshot(path=shots / f"cards-{width}.png")
        if width == 1920:
            page.screenshot(path=shots / "console.png")
    expect(rail).not_to_contain_text("Double-click")
    expect(results.nth(1).locator("strong")).to_contain_text("Таңғы нұр")
    expect(results.nth(1).locator("strong")).to_contain_text("№ 3")
    expect(results.nth(3)).to_contain_text("Нет текста")
    expect(results.nth(6)).not_to_contain_text("С каждой новой зарёй")
    expect(rail.locator(".catalog-track .icon-button").first).to_have_css("opacity","1")
    expect(rail.locator(".catalog-matches")).to_have_css("background-color", materials)
    assert page.locator(".catalog-plan-items").evaluate("el => getComputedStyle(el).backgroundColor") != materials
    expect(rail.locator(".catalog-status")).to_have_count(0)
    assert results.first.bounding_box()["height"] <= 30
    search = rail.get_by_role("searchbox")
    search.fill("на рассвете")
    expect(results).to_have_count(1)
    results.first.click()
    dialog = rail.locator(".song-reader")
    expect(dialog.locator(".song-verse h4")).to_have_text(
        ["Куплет 1","Припев","Куплет 2","Бридж","Припев"])
    expect(dialog.locator(".song-verses")).to_have_css("column-count", "1" if width < 800 else "2")
    assert dialog.evaluate("el => el.scrollWidth <= el.clientWidth")
    expect(dialog.get_by_label("Разбивка")).to_have_value("2")
    if shots:
        dialog.screenshot(path=shots / f"reader-{width}.png")
    dialog.get_by_role("button", name="Слайды · 8").click()
    expect(dialog.locator(".reader-frames section")).to_have_count(8)
    expect(dialog.locator(".reader-frames .song-box").first).to_have_text("Свет над рекой\nНа воде дрожат лучи")
    if shots:
        dialog.screenshot(path=shots / f"frames-{width}.png")
    dialog.get_by_label("Разбивка").select_option("4")
    expect(dialog.locator(".reader-frames section")).to_have_count(5)
    page.mouse.click(1,1)
    expect(dialog).to_have_count(0)
    expect(results.first).to_be_focused()
    assert rail.evaluate("el => el.scrollWidth <= el.clientWidth")
    search.fill("3")
    expect(results.first.locator("mark")).to_contain_text("3")
    search.fill("нұр")
    expect(results).to_have_count(1)
    expect(results.locator("mark")).to_contain_text("нұр")
    search.press("ArrowDown")
    expect(results).to_be_focused()
    results.press("Escape")
    expect(search).to_be_focused()
    search.fill("Несуществующая")
    expect(rail).to_contain_text("Совпадений нет")
    search.fill("")
    expect(results).to_have_count(len(rows))

    local.extend([dict(id="source", title="Первая", text="Morning song\nИм втopят c тopжecтвoм (x2)"),
                  dict(id="other", title="Другая", text="Тихая ночь", search_texts=dict(
                      ru="Тихая ночь", kk="Таңғы\nжарық", en="Morning,\nlight")),
                  dict(id="named", title="Morning Light", text="Morning light")])
    data["groups"] = [[dict(key="l:source", label=""), dict(key="l:other", label="")]]
    page.reload()
    rail.get_by_role("button", name="Песни", exact=True).click()
    search.fill("morning light")
    expect(results).to_have_count(2)
    expect(results.first.locator("strong")).to_have_text("Morning Light")
    expect(results.nth(1)).to_contain_text("Первая")
    expect(results.nth(1).locator(".song-excerpt")).to_contain_text("Вар. 1 · EN")
    expect(results.nth(1).locator("mark")).to_have_text("Morning, light")
    expect(rail.locator(".song-match-group")).to_have_text(["По названию · 1", "По тексту и переводам · 1"])
    search.fill("таңғы жарық")
    expect(results.first.locator(".song-excerpt")).to_contain_text("KZ")
    search.press("Enter")
    expect(dialog.get_by_label("Версия песни")).to_have_value("1")
    expect(dialog.locator(".song-found mark")).to_have_text("Таңғы жарық")
    page.keyboard.press("Escape")
    search.fill("им вторят с торжеством х2")
    expect(results).to_have_count(1)
    expect(results.locator("mark")).to_have_text("Им втopят c тopжecтвoм (x2")
    search.fill("ночь таңғы")
    expect(results).to_have_count(0)


def song_font(page, shots):
    api = page.request
    prepare(api)
    state = lambda: api.get("/api/state").json()
    old = state()
    first = deepcopy(old["plan"][0])
    first.update(song_id="one", text="ТАҢҒЫ НҰР ӨЗЕНГЕ ТҮСТІ")
    other = dict(first, id="other", song_id="two")
    last = dict(deepcopy(first), id="last", section="Припев")
    plain = dict(first, id="plain", section="Вставка", style=dict(theme="black", font="Arial"))
    wide = dict(first, id="wide", section="Финал", style=dict(layout="lyrics_1920x720"))
    box = last["style"]["composition"]["additional"][0]
    box.update(font="Georgia", runs=[dict(start=0, end=4, font="Lora", italic=True, color="#ffdd00")])
    send(api, "save_deck", presentation_id=old["library"]["presentation_id"],
         before=old["plan"], slides=[first, other, last, plain, wide])
    before = state()
    page.goto("/")
    open_editor(page)
    editor = page.locator(".studio-editor")
    button = lambda text: editor.get_by_role("button", name=text, exact=True)
    editor.locator(".studio-canvas .canvas-object").first.click()
    if shots:
        page.screenshot(path=shots / "frame.png")
    apply = button("Шрифт на все слайды песни")
    expect(apply).to_be_visible()
    button("Только этот").click()
    editor.locator(".canvas-toolbar .font-current").click()
    search = editor.locator(".font-menu:visible").get_by_label("Поиск шрифта", exact=True)
    search.fill("Lora")
    search.press("Enter")
    apply.press("Enter")
    expect(editor.locator(".studio-save-status")).to_contain_text("Изменено · 4")
    button("Отменить").click()
    expect(editor.locator(".studio-save-status")).to_contain_text("Есть правки")
    page.keyboard.press("Control+y")
    expect(editor.locator(".studio-save-status")).to_contain_text("Изменено · 4")
    page.keyboard.press("Control+s")
    expect(editor.locator(".studio-save-status")).to_contain_text("Слайды сохранены")
    after = state()
    assert after["outputs"] == before["outputs"] and after["program"] == before["program"]
    assert after["plan"][1] == before["plan"][1]
    assert after["plan"][3]["style"]["font"] == "Lora"
    assert after["plan"][4]["style"]["composition"]["primary"]["font"] == "Lora"
    assert after["plan"][4]["style"]["composition"]["primary"]["height"] < 100
    if shots:
        page.screenshot(path=shots / "saved.png")
        editor.locator(".canvas-toolbar").screenshot(path=shots / "toolbar.png")
    for i in (0, 2):
        layout = after["plan"][i]["style"]["composition"]
        assert all(b["font"] == "Lora" for b in (layout["primary"], *layout["additional"]))
    updated = after["plan"][2]["style"]["composition"]["additional"][0]
    assert updated["text"] == box["text"] and updated["size"] == box["size"]
    run = updated["runs"][0]
    assert not run.get("font") and run["italic"] and run["color"] == "#ffdd00"
    button("К показу").click()

    # В старой разбивке без song_id нельзя переходить через чужой материал.
    manual = [dict(slide, song_id=None) for slide in (first, last, wide)]
    send(api, "save_deck", presentation_id=after["library"]["presentation_id"],
         before=after["plan"], slides=[manual[0], manual[1], other, manual[2]])
    page.reload()
    open_editor(page)
    editor.locator(".studio-canvas .canvas-object").first.click()
    apply.click()
    page.keyboard.press("Control+s")
    expect(editor.locator(".studio-save-status")).to_contain_text("Слайды сохранены")
    manual_saved = state()
    assert manual_saved["plan"][1]["style"]["composition"]["additional"][0]["font"] == "Arial"
    assert manual_saved["plan"][2] == before["plan"][1]
    assert not manual_saved["plan"][3]["style"].get("composition")
    assert manual_saved["outputs"] == before["outputs"]


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--dist", type=Path, required=True)
    parser.add_argument("--shots", type=Path)
    args = parser.parse_args()
    if args.shots:
        args.shots.mkdir(parents=True, exist_ok=True)
    with preview(args.dist.resolve()) as url, sync_playwright() as pw:
        browser = pw.chromium.launch(channel="chrome", ignore_default_args=["--hide-scrollbars"])
        errors = []
        for width, height in [(1920, 1080), (2560, 1440), (3440, 1440), (1366, 768), (390, 844)]:
            page = browser.new_page(base_url=url, viewport=dict(width=width, height=height), reduced_motion="reduce")
            page.set_default_timeout(5000)
            page.on("pageerror", lambda error: errors.append(str(error)))
            try:
                if width == 1920:
                    song_font(page, args.shots)
                    page.goto("about:blank")
                cards(page, args.shots, width)
            finally:
                page.context.close()
        browser.close()
        assert not errors, errors
    print("Карточки, поиск и шрифт текущей песни проверены.")
