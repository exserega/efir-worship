from collections import defaultdict
import re
import unicodedata


# Ключи соответствуют исходному RUSSYN VPL. Селектор никогда не разрешает алиас
# с несколькими книгами без дополнительного контекста.
FORMS = {
    "GEN": "Бытие|бытия|бытии|книга бытия|быт",
    "EXO": "Исход|исхода|исходе|книга исхода|исх",
    "LEV": "Левит|левита|левите|книга левит|лев",
    "NUM": "Числа|чисел|числах|книга чисел|чис",
    "DEU": "Второзаконие|второзакония|второзаконии|втор",
    "JOS": "Иисус Навин|иисуса навина|иисусе навине|иисус на вин|иисуса на вина|иисусе на вине|книга иисуса навина|нав",
    "JDG": "Судьи|судей|судьях|судей израилевых|книга судей|суд",
    "RUT": "Руфь|руфи|книга руфи|руф",
    "1SA": "1 Царств|царств|цар|царства|книга царств",
    "2SA": "2 Царств|царств|цар|царства|книга царств",
    "1KI": "3 Царств|царств|цар|царства|книга царств",
    "2KI": "4 Царств|царств|цар|царства|книга царств",
    "1CH": "1 Паралипоменон|паралипоменон|паралипоменона|пар|книга паралипоменон",
    "2CH": "2 Паралипоменон|паралипоменон|паралипоменона|пар|книга паралипоменон",
    "EZR": "Ездра|ездры|ездре|книга ездры|езд",
    "NEH": "Неемия|неемии|книга неемии|неем",
    "EST": "Есфирь|есфири|книга есфири|есф|эсфирь|эсфири",
    "JOB": "Иов|иова|иове|книга иова|иов",
    "PSA": "Псалом|псалма|псалме|псалмы|псалтырь|псалтирь|псалтыри|псалтыре|пс",
    "PRO": "Притчи|притч|притчах|причи|причах|притчи соломона|притчи соломоновы|притчей соломоновых|притчах соломоновых|"
           "книга притчей соломоновых|книга притчей|притчей|прит",
    "ECC": "Екклесиаст|екклесиаста|екклесиасте|экклезиаст|экклезиаста|еккл",
    "SOL": "Песнь песней|песни песней|песня песней|песнь песни|песни песни|песня песни|песнь песней соломона|песн|песнь соломона",
    "ISA": "Исаия|исаии|исаи|исае|исайя|исайи|исайе|иса|ис",
    "JER": "Иеремия|иеремии|иеремие|еремия|еремии|иер",
    "LAM": "Плач Иеремии|плача иеремии|плаче иеремии|плащ иеремии|плач иеремия|плащ иеремия|плач",
    "EZE": "Иезекииль|иезекииля|иезекииле|иез",
    "DAN": "Даниил|даниила|данииле|дан",
    "HOS": "Осия|осии|осию|ос",
    "JOE": "Иоиль|иоиля|иоиле|иол",
    "AMO": "Амос|амоса|амосе|ам",
    "OBA": "Авдий|авдия|авдии|авд",
    "JON": "Иона|ионы|ионе|ион",
    "MIC": "Михей|михея|михее|мих",
    "NAH": "Наум|наума|науме|наум",
    "HAB": "Аввакум|аввакума|аввакуме|авв",
    "ZEP": "Софония|софонии|софон",
    "HAG": "Аггей|аггея|аггее|агг",
    "ZEC": "Захария|захарии|зах",
    "MAL": "Малахия|малахии|мал",
    "MAT": "Матфея|матфей|матфею|матфее|мф|мат",
    "MAR": "Марка|марк|марку|марке|марко|мк|мар",
    "LUK": "Луки|лука|луке|луку|лк|лук",
    "JOH": "Иоанна|иоанн|иоанну|иоанне|ин|иоан",
    "ACT": "Деяния|деяний|деяниях|деяние|деяния апостолов|деяний апостолов|деяниях апостолов|деяние апостолов|деян",
    "JAM": "Иакова|иаков|иакову|иакове|иак",
    "1PE": "1 Петра|петра|петр|пет",
    "2PE": "2 Петра|петра|петр|пет",
    "1JO": "1 Иоанна|иоанна|иоанн|иоанну|иоанне|ин|иоан",
    "2JO": "2 Иоанна|иоанна|иоанн|иоанну|иоанне|ин|иоан",
    "3JO": "3 Иоанна|иоанна|иоанн|иоанну|иоанне|ин|иоан",
    "JUD": "Иуды|иуда|иуде|иуд",
    "ROM": "Римлянам|римлян|рим",
    "1CO": "1 Коринфянам|коринфянам|коринфян|кор",
    "2CO": "2 Коринфянам|коринфянам|коринфян|кор",
    "GAL": "Галатам|галатов|гал",
    "EPH": "Ефесянам|ефесян|еф",
    "PHI": "Филиппийцам|филиппийцев|филиппицам|флп",
    "COL": "Колоссянам|колоссян|кол",
    "1TH": "1 Фессалоникийцам|фессалоникийцам|солунянам|фес|сол",
    "2TH": "2 Фессалоникийцам|фессалоникийцам|солунянам|фес|сол",
    "1TI": "1 Тимофею|тимофею|тимофея|тим",
    "2TI": "2 Тимофею|тимофею|тимофея|тим",
    "TIT": "Титу|тита|тит",
    "PHM": "Филимону|филимона|филимон|флм",
    "HEB": "Евреям|евреев|евр",
    "REV": "Откровение|откровения|откровении|откровение иоанна|откровения иоанна|откровении иоанна|откровение от иоанна|"
           "апокалипсис|апокалипсиса|апокалипсис иоанна|откр|откр иоанна",
}

DISPLAY = {code: forms.split("|")[0] for code, forms in FORMS.items()}
GOSPELS = {"MAT", "MAR", "LUK", "JOH"}
ORDINAL = (
    "1 первое первый первая первого первой первому первым первом первую первые",
    "2 второе второй вторая второго второму вторым втором вторую",
    "3 третье третий третья третьего третьей третьему третьим третьем третью",
    "4 четвертое четвертый четвертая четвертого четвертой четвертому четвертым четвертом четвертую",
)
QUALIFIERS = ("послание", "послания", "послании", "письмо", "письма", "письме", "книга", "книги", "книге")
NEUTER = ("первое", "второе", "третье")
# «Первое соборное послание святого апостола Иоанна»: эти слова не меняют книгу.
# «Соборное» на слух нередко становится «собранным».
ORNAMENTS = set("соборное соборного соборном соборному собранное собранного собранном святого святой святом святых "
                "апостола апостол апостолу апостоле павла богослова богослов ап св".split())
LETTER = r"(?:послани[еяию]|посланием|письм[оаеу]|письмом)"
UNREAD = re.compile(
    rf"\b(?:{LETTER}|откровени[еяию]|апокалипсис\w*)(?: (?!евангели)[а-я,]+){{0,4}} $|"
    r"\b(?:перв|втор|трет)(?:ое|ого|ом|ому|ье|ьего|ьем|ьему)(?: (?:[а-я]{1,2}|,|апостол\w*|свят\w*|соборн\w*))* $")
HANGING = re.compile(rf"\b(?:{LETTER}|соборн(?:ое|ого|ом)|откровени[еяию]|апокалипсис\w*)"
                     r"(?: (?:,|к|от|апостол\w*|свят\w*|павла))*$")


def normalize(value: str) -> str:
    # macOS хранит «й» и «ё» двумя знаками.
    return unicodedata.normalize("NFC", value).casefold().replace("ё", "е")


def build_aliases():
    aliases = defaultdict(set)

    def add(text, code):
        aliases[tuple(normalize(text).split())].add(code)

    for code, forms in FORMS.items():
        numbered = DISPLAY[code][:1].isdigit()
        for text in forms.split("|"):
            if numbered and not text[0].isdigit():
                order = int(code[0]) + 2 if code.endswith("KI") else int(code[0])
                for number in ORDINAL[order - 1].split():
                    add(f"{number} {text}", code)
                    if code.endswith(("CO", "TH")):
                        add(f"{number} к {text}", code)
                    for word in QUALIFIERS:
                        add(f"{number} {word} {text}", code)
                        add(f"{number} {word} к {text}", code)
                        add(f"{word} {number} {text}", code)
                    if code.endswith("JO"):
                        add(f"{number} иоанново послание", code)
                        add(f"иоанново {number} послание", code)
                for word in ("послание", "письмо"):
                    for link in ("", "к "):
                        add(f"{word} {link}{text} {NEUTER[min(order, 3) - 1]}", code)
                if code.endswith(("PE", "JO")):
                    for number in ("первом", "втором", "третьем")[order - 1:order]:
                        add(f"{text} в {number} послании", code)
                        add(f"{text} в своем {number} послании", code)
                if code.endswith("JO"):
                    for word in ("послание", "послания", "послании"):
                        add(f"{word} {text}", code)
                    add(f"{text} в послании", code)
                    add(f"{text} в своем послании", code)
                elif code.endswith(("PE", "CO", "CH", "SA", "KI")):
                    add(text, code)
                continue
            add(text, code)
            if code in GOSPELS:
                for link in ("от", "у", "по"):
                    add(f"{link} {text}", code)
                    for word in ("евангелие", "евангелия", "евангелии", "евангелию", "евангелием"):
                        add(f"{word} {link} {text}", code)
            elif code in {"JAM", "JUD"}:
                add(f"{text} в послании", code)
                add(f"{text} в своем послании", code)
            if not numbered and code not in GOSPELS:
                for word in ("книга", "книги", "книге", "книгу", "пророка", "книга пророка", "послание", "послания", "послании"):
                    add(f"{word} {text}", code)
                    if code in {"ROM", "COL", "EPH", "GAL", "HEB", "TIT", "PHM", "PHI"}:
                        add(f"{word} к {text}", code)
    for code in GOSPELS:
        # Без слова «послание» Иоанна обозначает Евангелие.
        for form in FORMS[code].split("|"):
            aliases[tuple(form.casefold().split())] = {code}
    return {key: frozenset(ids) for key, ids in aliases.items()}


ALIASES = build_aliases()
ALIAS_WIDTH = max(map(len, ALIASES))
# GigaAM can replace the book name «Царств» with the singular «царство».
# The grammar requires an explicitly marked address for these aliases.
KINGDOM_ALIASES = {
    (number, form): frozenset({book})
    for ordinal, book in zip(ORDINAL, ("1SA", "2SA", "1KI", "2KI"))
    for number in ordinal.split()
    for form in ("царство", "царстве", "царству", "царством")
}
WORDS = re.compile(r"[а-яa-z]+|[0-9]+|[:;,!?\-–—.]")
# Это слово распознаватель не знает и пишет по слогам: «е как лизиаста», «ека клесеостат».
ECCLESIASTES = re.compile(r"\b(?:[еэяи] ?)?(?:ка?к? ?|ко ?|ак ?)?к?л[еи][сз][еиь][ао]ст[а-я]{0,3}\b")


def words(text: str) -> list[str]:
    text = normalize(text).replace("…", ",").replace("...", ",")
    text = re.sub(r"(?<=[0-9])-(?:й|я|е|м|го|му|ая|ый|ое|ую|ом)\b", "", text)
    return WORDS.findall(ECCLESIASTES.sub("екклесиаста", text))


def match_book(tokens: list[str], start: int):
    alias, ends = [], []
    for position in range(start, len(tokens)):
        token, following = tokens[position], tokens[position + 1:position + 2]
        ornament = (token in ORNAMENTS or token == "." and tokens[position - 1] in {"ап", "св"}
                    or token == "," and following and following[0] in NEUTER)
        if alias and ornament:
            continue
        if len(alias) == ALIAS_WIDTH:
            break
        alias.append(token)
        ends.append(position + 1 - start)
    for size in range(len(alias), 0, -1):
        if ids := ALIASES.get(tuple(alias[:size])):
            end = ends[size - 1]
            while start + end < len(tokens) and tokens[start + end] in ORNAMENTS:
                end += 1
            return ids, end
    return frozenset(), 0


def unread_letter(tokens: list[str], start: int) -> bool:
    """Перед «Иоанна» осталось непонятое «послание» или «откровение», поэтому это может быть не Евангелие."""
    return bool(UNREAD.search(" ".join(tokens[max(0, start - 6):start]) + " "))


def hanging_title(text: str) -> bool:
    """Проповедник остановился посреди названия: «Первое послание апостола…»."""
    return bool(HANGING.search(" ".join(words(text)).rstrip(" ,.!?")))
