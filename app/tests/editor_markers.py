"""Проверка границ кадров и подписей разделов до вставки песни."""

from playwright.sync_api import expect


def check_markers(page, button, words, shots):
    captions = page.locator(".song-caption strong")
    frames = page.locator(".song-sample")
    words.fill("//// [INTRO] ////\nAm F C G\n"
               "//////////{1КУПЛЕТ}.......... тихо\nСвет наполняет наш дом\nМы поём вместе\nВидим рассвет\n"
               "|| ПРЕД — ПРИПЕВ ||\nСлышен наш голос\n"
               "//// [ПPИПЕВ] х2 — все вместе ////\nПусть звучит хвала\nПусть поёт земля\n"
               ">> Бридж №2 <<\nВместе идём")
    expect(captions).to_have_text(["1 Куплет", "1 Куплет", "Предприпев", "Припев", "Бридж 2"])
    expect(frames).to_have_text(["Свет наполняет наш дом\nМы поём вместе", "Видим рассвет",
                                 "Слышен наш голос", "Пусть звучит хвала\nПусть поёт земля", "Вместе идём"])
    button("Перевод").click()
    translation = page.get_by_label("Перевод песни", exact=True)
    translation.fill("////1ШУМАҚ////\nҮйіміз нұрға толды\nБірге ән айтамыз\nТаң атты\n"
                     "PRE---CHORUS\nҮніміз естіледі\n||Қайырма||\nМадақ естілсін\nЖер жырласын\n"
                     "Bridge 2\nБірге жүреміз")
    expect(button("Добавить слайды")).to_be_enabled()
    page.locator(".song-count button").nth(2).click()
    expect(captions).to_have_text(["1 Куплет", "Предприпев", "Припев", "Бридж 2"])
    expect(frames.first.locator(".song-box").last).to_have_text("Үйіміз нұрға толды\nБірге ән айтамыз\nТаң атты")
    expect(frames.last.locator(".song-box").last).to_have_text("Бірге жүреміз")
    if shots:
        shots.mkdir(parents=True, exist_ok=True)
        page.screenshot(path=shots / "markers.png")
    translation.fill("")
    button("Перевод").click()
    page.locator(".song-count button").nth(1).click()
    words.fill("1-й Куплет:\nХорошо, что ты рядом!\nМосты и эхо́м\n"
               "...(куплет2)...\nМы будем припевать\n"
               "2 вариант моста:\nПоём:\n"
               "(Pre-Chorus II)\nUniverse\n"
               "Это наш П.Р.И.П.Е.В — громко\nНаша песня\n"
               "Строка 3\nНовый день\n|\n// : — //\n"
               "[Слова ведущего]\nСлава!\n"
               "////[TAG] 2 раза////\nВместе\n"
               "[Припев]\n—\n[2Куплет]")
    expect(captions).to_have_text(["1 Куплет", "Куплет 2", "2 Мост", "Pre Chorus II",
                                   "Припев", "Строка 3", "Слова ведущего", "Tag", "Припев", "2 Куплет"])
    expect(frames).to_have_text(["Хорошо, что ты рядом!\nМосты и эхо́м", "Мы будем припевать", "Поём:",
                                 "Universe", "Наша песня", "Новый день", "Слава!", "Вместе", "Наша песня", "Мы будем припевать"])
