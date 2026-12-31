"""Короткие самостоятельные просьбы пастора. Никаких операций показа."""

from dataclasses import dataclass
import re

from .books import normalize


@dataclass(frozen=True)
class VerseRequest:
    direction: str = "current"
    translation: str | None = None


# Сначала нормализуем ввод, затем проверяем всю реплику, включая её конец.
# «Он сказал следующий стих», отрицание и пересказ команды не подходят.
PREFIX = re.compile(
    r"(?:(?:а|и|теперь|тогда|давайте|пожалуйста|можно|еще|нам|этот стих|этот же стих|"
    r"покажи(?:те)?|выведи(?:те)?|открой(?:те)?|прочитаем|прочитай(?:те)?|"
    r"посмотрим|перейдем к|переключи(?:те)?|переключимся|дайте) )+"
)
STEP = re.compile(r"(?:(следующ|предыдущ)(?:ий стих|ему стиху|его стиха)|стих (дальше|назад))")
VERSION = re.compile(
    r"(?:^| )(?:(?:в|на|из|по) )?"
    r"(?:(?P<modern>новый русский(?: перевод)?|новом русском(?: переводе)?|"
    r"нового русского(?: перевода)?|новому русскому(?: переводу)?|нрп(?: 2023)?|эн эр пэ)|"
    r"(?P<synodal>синодальный(?: перевод)?|синодальном(?: переводе)?|"
    r"синодального(?: перевода)?|синодальному(?: переводу)?))$"
)
QUOTED = re.compile('[«»„“”"‘’‹›]')


def split_version(text: str) -> tuple[str, str | None]:
    if QUOTED.search(text):
        return "", None
    phrase = re.sub(r"[\s,.!?…]+", " ", normalize(text)).strip()
    phrase = phrase.removesuffix(" пожалуйста")
    version = VERSION.search(phrase)
    if not version:
        return phrase, None
    translation = "НРП 2023" if version["modern"] else "Синодальный перевод"
    return phrase[:version.start()].strip(), translation


def verse_request(text: str) -> VerseRequest | None:
    phrase, translation = split_version(text)
    if prefix := PREFIX.match(phrase + " "):
        phrase = phrase[prefix.end():]
    if not phrase and translation:
        return VerseRequest(translation=translation)
    step = STEP.fullmatch(phrase)
    if not step:
        return None
    back = step[1] == "предыдущ" or step[2] == "назад"
    return VerseRequest("previous" if back else "next", translation)
