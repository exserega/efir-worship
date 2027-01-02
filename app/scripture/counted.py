"""Is a number beside a reference a part of it, or does it count something?

"In Exodus chapter twenty, ten commandments were given" names no tenth verse. «В шестой главе Иоанна пять хлебов» — тоже.
The word after the number decides. The caller drops the doubt if the verse itself begins with that word.
"""
import re

from .grammar import addresses

COUNTED = frozenset("""
    people persons men women children kids guys years year months month weeks week days day hours hour minutes minute
    seconds times time things thing
""".split())
# What a preacher counts in a story or in a sermon. "John three sixteen, friends" counts nobody.
COUNTABLE = frozenset("""
    commandments beatitudes lepers virgins bridesmaids loaves fish fishes plagues tribes churches seals trumpets bowls vials
    talents minas coins sheep goats sons daughters disciples apostles spies kings judges prophets stones pillars cities wives
    servants slaves angels elders horsemen horses beasts creatures crowns lampstands candlesticks stars lamps baskets jars
    soldiers officials priests pigs demons spirits gifts fruits parables miracles signs woes visions dreams cows thieves
    criminals robbers witnesses altars bulls rams lambs birds tablets rivers gates
    points reasons steps ways questions truths lessons principles keys facts parts aspects ideas thoughts examples
""".split())
# "Five were wise", "five smooth stones", "one man".
BEFORE_THINGS = frozenset("were others golden smooth young foolish lost great main important simple practical different".split())
ONE = frozenset("man woman child person boy girl sheep".split())
# These end in -s as well, but count nothing: "Romans chapter eight one says", "John chapter three sixteen, friends".
NOT_PLURAL = frozenset("""
    says reads tells teaches reminds declares states promises means gives shows begins starts speaks describes commands
    encourages calls invites warns explains comforts assures reveals brings asks answers helps adds continues follows leads
    points sums makes comes goes needs lets does writes puts wants talks challenges affirms confirms proves contains includes
    refers quotes records mentions announces urges instructs proclaims sets takes turns opens ends closes concludes sounds
    looks seems applies insists requires offers provides summarizes captures expresses demonstrates illustrates highlights
    emphasizes stands remains fits touches moves changes saves works celebrates paints holds carries presents introduces
    lies falls marks lays gets keeps finds leaves deals echoes repeats implies suggests indicates claims argues exhorts
    always perhaps sometimes besides yours ours theirs james moses thomas silas barnabas judas
    friends brothers sisters folks saints christians believers ladies scriptures
""".split())
# Формы, в которых считают: «два брата», «десять прокажённых». «Братья» и «друзья» — обращение.
THINGS = re.compile(
    r"(?:человек|людей$|процент|рубл|тысяч|миллион|минут|секунд|недел|месяц|брат(?:а|ьев)$|сестер$|детей$|раза?$|лет$|"
    r"д(?:ень|ня|ней)$|год(?:а|у|ов)?$|час(?:а|ов|у)?$|сын(?:а|ов|овей)$|"
    r"заповед|блаженств|прокажен|дев(?:а|ы|ушек)?$|хлеб|рыб|притч|отрок|церкв|труб|чаш|печат|всадник|стар(?:ец|ца|цев)|"
    r"ангел|апостол(?:а|ов)$|ученик(?:а|ов)$|камн|камей|колен|плод(?:а|ов)$|дар(?:а|ов)$|соглядата|разведчик|раб(?:а|ов)$|"
    r"талант|драхм|царе|царя$|жен$|муж(?:а|ей)$|животн|свидетел|звер|светильник|воин|стихов$|глав$)")

# После «шестая глава, шесть» считать могут что угодно, кроме этих слов.
AFTER_RUSSIAN = frozenset("""
    а и но да или ли же бы ни не нет вот это этот эта эти то тот та те так там тут здесь все весь всякий каждый
    в во на к ко с со у о об от за из изо по под при пред перед над без для до между после через
    что чтобы дабы как когда где куда кто который какой если ибо потому поэтому посему итак тогда потом теперь ныне
    он она оно они мы вы я ты его ее их ему ей им нас нам вас вам меня мне тебя тебе себя
    наш наша наше ваш мой моя мое мои твой твоя самый самая самое очень
    будем будет буду будь будьте был была было есть может можно нужно пусть еще также только даже хотя притом впрочем
    разве неужели бог бога господь господа господи боже иисус иисуса христос павел апостол петр иоанн моисей давид
    говорит говорится написано сказано сказал сказала пишет писал читаем прочитаем читает звучит напоминает учит слово слова
    давайте друзья братья церковь аминь аллилуйя послушайте посмотрите смотрите слушайте откройте пожалуйста сегодня конца
""".split())


def english_thing(word, number, chapter=False):
    """`chapter`: the word "chapter" was said, but not "verse", as in "Isaiah chapter six six wings"."""
    plural = len(word) > 3 and word.endswith("s") and not word.endswith(("ss", "us", "is")) and word not in NOT_PLURAL
    return (word in COUNTED | COUNTABLE | BEFORE_THINGS or number == 1 and (word in ONE or word + "s" in COUNTABLE)
            or chapter and number <= 12 and plural)


def russian_thing(word, number=0, chapter=False):
    return bool(THINGS.match(word)) or chapter and 0 < number <= 12 and word not in {"", *AFTER_RUSSIAN}


def from_name(tokens):
    """"Page nine forty four, Romans eight twenty eight": the numbers before the name belong to the page."""
    start = next((index for index, token in enumerate(tokens) if token.kind == "book"), 0)
    before, after = tokens[:start], tokens[start:]
    numbers = [token.value for token in before if token.kind == "num"]
    plain = numbers and {token.kind for token in before} <= {"num", "comma", "and"}
    # «Три Иоанна» may be a letter that was not understood, so the Gospel is not taken for sure.
    letter = plain and after[:1] and after[0].value == {"JOH"} and numbers[-1] < 10
    return after if plain and not letter else []


def without_count(tokens):
    """"Ephesians four five: one Lord, one faith": the verse has been named, the last number counts something."""
    if not tokens or tokens[-1].kind != "num":
        return []
    end = len(tokens) - 1
    # «Две или три мысли» is one count.
    while end and (tokens[end - 1].kind in {"comma", "and", "range"} or tokens[end].kind == "and" and tokens[end].unsure):
        end -= 1
    return [] if [token.kind for token in tokens[:end][-2:]] == ["range", "num"] else tokens[:end]


def reference_part(tokens, following, counts=False):
    """The tokens that read as a reference, without a number of something else before or after them.

    `following`: the word after the last number. If there is none, the number counts nothing.
    `counts`: people count what this word names, so the reading without the number goes first.
    """
    whole = [tokens, from_name(tokens)]
    shorter = [without_count(part) for part in whole] if following else []
    kinds = [token.kind for token in tokens]
    numbers = [token.value for token in tokens if token.kind == "num"]
    # «Первая и вторая заповеди»: both numbers count, unless the verse has its own label.
    counts = counts and (kinds[-2:-1] != ["and"] or "verse" in kinds)
    # «Первый стих, две или три мысли».
    counts |= "verse" in kinds and kinds[-3:] == ["num", "and", "num"] and tokens[-2].unsure
    # «Исход 28:14, и два венца»: verses are mostly named in their order.
    counts |= kinds[-1:] == ["num"] and len(numbers) > 2 and numbers[-1] <= numbers[-2]
    return next((part for part in (shorter + whole if counts else whole + shorter) if part and addresses(part)), [])


def several_chapters(tokens):
    """«Главы пять и шесть»: стиха здесь нет."""
    kinds = {token.kind for token in tokens}
    return "and" in kinds and not {"verse", "colon"} & kinds and any(t.kind == "chapter" and t.value for t in tokens)


def maybe_chapters(tokens):
    """«Глава пять и шесть» — две главы либо стих, перед которым не расслышали слово."""
    kinds = [token.kind for token in tokens if token.kind not in {"chapter", "comma"}]
    several = any(token.kind == "chapter" and token.value for token in tokens)
    return not {"verse", "colon"} & {*kinds} and (several or kinds == ["book", "num", "and", "num"])


def counting(tokens, found):
    """«Мария и Марк, один, два, три» может быть просто счётом."""
    labels = {"chapter", "verse", "colon"} & {token.kind for token in tokens}
    first, last = found.spans[0][0], found.spans[-1][1]
    return not labels and first == found.chapter + 1 and last > first
