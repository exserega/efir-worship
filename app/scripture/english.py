"""Written English references. Keep English verse numbering separate from Russian speech rules."""


# Порядок в оглавлении пульта. Соборные послания идут после посланий Павла.
ORDER = (
    "GEN EXO LEV NUM DEU JOS JDG RUT 1SA 2SA 1KI 2KI 1CH 2CH EZR NEH EST "
    "JOB PSA PRO ECC SOL ISA JER LAM EZE DAN HOS JOE AMO OBA JON MIC NAH HAB ZEP HAG ZEC MAL "
    "MAT MAR LUK JOH ACT ROM 1CO 2CO GAL EPH PHI COL 1TH 2TH 1TI 2TI TIT PHM HEB "
    "JAM 1PE 2PE 1JO 2JO 3JO JUD REV"
).split()

# English edition uses its own reference keys and verse numbering.
ENGLISH = (
    "Genesis", "Exodus", "Leviticus", "Numbers", "Deuteronomy", "Joshua",
    "Judges", "Ruth", "1 Samuel", "2 Samuel", "1 Kings", "2 Kings",
    "1 Chronicles", "2 Chronicles", "Ezra", "Nehemiah", "Esther", "Job",
    "Psalms", "Proverbs", "Ecclesiastes", "Song of Solomon", "Isaiah", "Jeremiah",
    "Lamentations", "Ezekiel", "Daniel", "Hosea", "Joel", "Amos",
    "Obadiah", "Jonah", "Micah", "Nahum", "Habakkuk", "Zephaniah",
    "Haggai", "Zechariah", "Malachi", "Matthew", "Mark", "Luke",
    "John", "Acts", "Romans", "1 Corinthians", "2 Corinthians", "Galatians",
    "Ephesians", "Philippians", "Colossians", "1 Thessalonians", "2 Thessalonians", "1 Timothy",
    "2 Timothy", "Titus", "Philemon", "Hebrews", "James", "1 Peter",
    "2 Peter", "1 John", "2 John", "3 John", "Jude", "Revelation",
)
EN_SHORT = (
    "Gen Ex Lev Num Deut Josh Judg Ruth 1Sam 2Sam 1Kgs 2Kgs 1Chr 2Chr Ezra Neh Esth Job Ps Prov Eccl Song "
    "Isa Jer Lam Ezek Dan Hos Joel Amos Obad Jonah Mic Nah Hab Zeph Hag Zech Mal Matt Mark Luke John Acts "
    "Rom 1Cor 2Cor Gal Eph Phil Col 1Th 2Th 1Tim 2Tim Titus Phlm Heb Jas 1Pet 2Pet 1Jn 2Jn 3Jn Jude Rev"
).split()


# Only explicit spellings. For instance, Jo could refer to several books.
EXTRA = {
    "Genesis": "Ge Gn", "Exodus": "Exo Exod", "Leviticus": "Lv", "Numbers": "Nu Nm", "Deuteronomy": "Dt Deu",
    "Joshua": "Jos", "Judges": "Jdg Jdgs", "Esther": "Est", "Job": "Jb",
    "Psalms": "Psalm Psa Pss Pslam", "Proverbs": "Pr Prv Proverb", "Ecclesiastes": "Ecc Eccles Ecclesiasties",
    "Song of Solomon": "SOS Canticles Songs", "Isaiah": "Is Isiah", "Ezekiel": "Eze Ezk", "Daniel": "Dn",
    "Jonah": "Jon", "Zephaniah": "Zep", "Zechariah": "Zec Zach Zachariah",
    "Matthew": "Mt Mat Mathew", "Mark": "Mk Mar", "Luke": "Lk Luk",
    "John": "Jn Jhn Joh Jhon", "Acts": "Ac Act", "Romans": "Ro Rm",
    "Philippians": "Php Phillipians Phillippians Philipians", "Titus": "Tit Ti",
    "Philemon": "Phm Philem", "James": "Jam", "Revelation": "Revelations Apocalypse",
    "Samuel": "Sa", "Kings": "Ki Kin", "Chronicles": "Ch Chron",
    "Corinthians": "Co", "Thessalonians": "Thess Thes", "Peter": "Pe Pt",
}
ORDINALS = {"1": ("1", "i", "first"), "2": ("2", "ii", "second"), "3": ("3", "iii", "third")}


def build_aliases():
    aliases = {("song", "of", "songs"): "Song of Solomon"}
    for name, short in zip(ENGLISH, EN_SHORT, strict=True):
        number = name[0] if name[0].isdigit() else ""
        base = name.removeprefix(number).strip()
        forms = [base, short.removeprefix(number), *EXTRA.get(base, "").split()]
        for ordinal in ORDINALS.get(number, ("",)):
            for form in forms:
                key = tuple(f"{ordinal} {form}".casefold().split())
                if aliases.setdefault(key, name) != name:
                    raise ValueError(f"Ambiguous reference: {key}")
    return aliases


ENGLISH_ALIASES = build_aliases()
