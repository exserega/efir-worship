from difflib import SequenceMatcher
import re

from .books import normalize


WORD = re.compile(r"[а-я]+")
INTRO = re.compile(r"^(?:(?:в библии |в писании )?написано|как написано|сказано)\b[\s,:–—-]*")
ENGLISH_INTRO = re.compile(r"^(?:(?:the )?(?:bible|scripture) says|(?:as )?it is written)\b[\s,:–—-]*")


def english_excerpt(text: str):
    return re.findall(r"[a-z]+", ENGLISH_INTRO.sub("", text.lower().strip()))


def excerpt(text: str):
    value = normalize(text).strip()
    return WORD.findall(INTRO.sub("", value))


# Короткие связки учитываем в дословной цитате, но не как независимые
# подтверждения при перестановках. Формы слов сравниваем только внутри окна.
COMMON = frozenset("""
    это этот эта эти этом того тому тем тут там так как когда чтобы что если или для ведь ибо
    есть был была были было будет будут все всем всю всего каждый уже еще вот тоже очень нам
    мне нас вас вам его ее него нее они она оно тебя тебе меня свои твой мой наш
    своего свою свой своим себе себя который которого потом потому сейчас давайте просто
    друзья братья сестры знаете написано говорится говорит сказал сказано прежде
    the and nor for but that this those these you your they them their his her him our its
    are was were has have had who from into with shall will would could not which when there
""".split())
ENDING = re.compile(
    r"(иями|ями|ами|ого|его|ому|ему|ыми|ими|ая|яя|ое|ее|ые|ие|ую|юю|ой|ый|ий|ых|их|"
    r"ом|ем|ам|ям|ах|ях|ов|ев|а|я|у|ю|ы|и|е|о|ь)$"
)


def root(word: str) -> str:
    if len(word) < 3 or word in COMMON:
        return ""
    base = ENDING.sub("", word)
    return base if len(base) >= 4 else word


def keywords(words: list[str]) -> list[str]:
    return list(dict.fromkeys(key for word in words if (key := root(word))))


def eligible(words: list[str]) -> bool:
    if len(words) == 4:
        return len(keywords(words)) >= 3
    return 5 <= len(words) <= 26 and len(set(words)) >= 5


def _variants(keys):
    # unicode61 различает е/ё. Добавляем варианты с одной ё в основе,
    # иначе даже дословная фраза может не попасть в отбор до сравнения.
    terms = []
    for key in keys:
        terms.append(key)
        for match in list(re.finditer("е", key))[:2]:
            terms.append(key[:match.start()] + "ё" + key[match.end():])
    return terms


def query_groups(words: list[str]) -> list[list[str]]:
    # Берём слова из разных частей фразы. Каждый результат должен содержать
    # хотя бы по одному слову из обеих групп, порядок внутри стиха произволен.
    keys = keywords(words)
    if len(keys) < 3:
        return []
    return [_variants(keys[:10:2]), _variants(keys[1:10:2])]


def _window(keys: set[str], target: list[str], length: int) -> tuple[int, int]:
    """Число разных основ в наиболее плотном фрагменте и ширина фрагмента."""
    positions = [(i, key) for i, word in enumerate(target) if (key := root(word)) in keys]
    best = (0, 0)
    for index, (start, _) in enumerate(positions):
        seen = set()
        for pos, key in positions[index:index + length + 6]:
            if pos - start >= length + 6:
                break
            seen.add(key)
            best = max(best, (len(seen), start - pos))
    return best[0], -best[1]


def rank_quote(tokens: list[str], candidates: list[dict], tokenize=excerpt):
    """Сначала дословные фрагменты, затем близкие по составу и порядку слов."""
    if not eligible(tokens):
        return []
    keys = set(keywords(tokens))
    results = []
    for verse in candidates:
        target = tokenize(verse["text"])
        blocks = SequenceMatcher(a=tokens, b=target, autojunk=False).get_matching_blocks()
        overlap = [block for block in blocks if block.size]
        longest = max((block.size for block in overlap), default=0)
        covered = sum(block.size for block in overlap)
        exact = longest == len(tokens)
        close = (len(tokens) > 5 and longest >= 4 and covered >= len(tokens) - min(2, len(tokens) // 5)
                 and overlap[-1].b + overlap[-1].size - overlap[0].b <= len(tokens) + 3)
        count, spread = _window(keys, target, len(tokens))
        # Четыре слова принимаем только подряд. Для более длинной фразы
        # требуем 3/4 разных основ, при трёх основах ещё и опору на порядок.
        enough = count >= 4 or (count == len(keys) == 3 and longest >= 2 and covered >= 4)
        reordered = len(tokens) >= 5 and enough and count * 4 >= len(keys) * 3
        if not (exact or close or reordered):
            continue
        score = (exact, count, covered, longest, -spread)
        stats = {"matched": count, "total": len(keys), "consecutive": longest, "exact": exact}
        results.append((score, verse, stats))
    results.sort(key=lambda entry: entry[0], reverse=True)
    return [(verse, stats) for _, verse, stats in results]
