"""Содержимое, которое сервер создаёт сам: пример служения и названия по умолчанию.

Язык задаёт программа, которая запускает сервер. Интерфейс пульта выбирает язык отдельно.
"""

import os

from backend.domain import Slide


def language() -> str:
    return "en" if os.environ.get("EFIR_LANGUAGE") == "en" else "ru"


NAMES = {
    "ru": {"service": "Воскресное собрание", "plan": "План собрания", "empty": "Выберите презентацию"},
    "en": {"service": "Sunday service", "plan": "Service plan", "empty": "Choose a presentation"},
}


def name(key: str) -> str:
    return NAMES[language()][key]


SERVICES = {
    "ru": [
        Slide(id="welcome", section="Открытие", kind="title", title="Добро пожаловать",
              text="Рады видеть вас!"),
        Slide(id="prayer", section="Открытие", kind="text", title="Молитва",
              text="Начнём наше собрание с молитвы."),
        Slide(id="verse-1", section="Прославление", kind="song", title="Свет на пути",
              text="Ты ведёшь нас сквозь тишину,\nДаришь миру надежду и свет.", reference="Куплет 1"),
        Slide(id="chorus", section="Прославление", kind="song", title="Свет на пути",
              text="Твой свет горит в наших сердцах,\nИ мы идём за Тобой.", reference="Припев"),
        Slide(id="genesis", section="Слово", kind="scripture", title="Бытие 1:1",
              text="В начале сотворил Бог небо и землю.", reference="Бытие 1:1"),
        Slide(id="closing", section="Завершение", kind="text", title="Благословение",
              text="Мир вам и до скорой встречи!"),
    ],
    "en": [
        Slide(id="welcome", section="Opening", kind="title", title="Welcome",
              text="We’re glad you’re here!"),
        Slide(id="prayer", section="Opening", kind="text", title="Prayer",
              text="Let’s begin with prayer."),
        Slide(id="verse-1", section="Worship", kind="song", title="Light on the Road",
              text="You lead us through the silent night,\nYou bring the world its hope and light.", reference="Verse 1"),
        Slide(id="chorus", section="Worship", kind="song", title="Light on the Road",
              text="Your light is burning in our hearts,\nAnd we will follow You.", reference="Chorus"),
        Slide(id="genesis", section="Message", kind="scripture", title="Genesis 1:1",
              text="In the beginning God created the heavens and the earth.", reference="Genesis 1:1"),
        Slide(id="closing", section="Closing", kind="text", title="Blessing",
              text="Peace be with you. See you soon!"),
    ],
}


def service() -> list[Slide]:
    return SERVICES[language()]
