"""Локальные шрифты презентаций. Идентификатор зависит от содержимого файла."""

from functools import lru_cache
from hashlib import sha256
from io import BytesIO
from pathlib import Path
from tempfile import NamedTemporaryFile
from typing import TypedDict

from fontTools.ttLib import TTFont


LIMIT = 12 * 1024 * 1024


def font_label(data: bytes) -> str:
    if not 12 <= len(data) <= LIMIT or data[:4] not in (b"OTTO", b"\0\1\0\0", b"wOFF", b"wOF2"):
        raise ValueError("Выберите TTF, OTF, WOFF или WOFF2 до 12 МиБ.")
    if data.startswith((b"wOFF", b"wOF2")) and int.from_bytes(data[16:20], "big") > LIMIT * 3:
        raise ValueError("Слишком большой шрифт после распаковки.")
    try:
        with TTFont(BytesIO(data), lazy=True) as font:
            name = font["name"].getDebugName(4) or font["name"].getBestFamilyName()
            if not name or not font.getBestCmap() or not any(tag in font for tag in ("glyf", "CFF ", "CFF2")):
                raise ValueError()
    except Exception as error:
        raise ValueError("Не удалось прочитать шрифт. Проверьте файл.") from error
    return " ".join(name.split())[:75]


class FontFaceInfo(TypedDict):
    name: str
    family: str
    style: str
    weight: int
    italic: bool


# Файлы неизменяемы, ключ пути содержит хеш. Читаем метаданные и для старых импортов.
@lru_cache(maxsize=1024)
def face_info(path: Path, name: str) -> FontFaceInfo:
    label = name.rsplit(" · ", 1)[0]
    try:
        with TTFont(path, lazy=True) as font:
            names = font["name"]
            family = names.getDebugName(16) or names.getBestFamilyName() or label
            style = names.getDebugName(17) or names.getBestSubFamilyName() or "Regular"
            metrics = font.get("OS/2")
            weight = getattr(metrics, "usWeightClass", 400)
            # Некоторые файлы помечены как Italic только в имени начертания.
            italic = bool(getattr(metrics, "fsSelection", 0) & 0x201 or font["head"].macStyle & 2
                          or style.casefold().endswith(("italic", "oblique", "курсив")))
            return FontFaceInfo(name=name, family=" ".join(family.split()) or label,
                                style=" ".join(style.split()), weight=weight, italic=italic)
    except Exception:
        # Ошибка одной таблицы не должна скрыть остальные семейства.
        return FontFaceInfo(name=name, family=label, style="", weight=400, italic=False)


class FontLibrary:
    def __init__(self, directory: Path):
        self.directory = directory / "fonts"

    def names(self) -> list[str]:
        return sorted((f"{path.read_text(encoding='utf-8')} · {path.stem}"
                       for path in self.directory.glob("*.name") if path.with_suffix(".font").is_file()),
                      key=str.casefold)

    def faces(self) -> list[FontFaceInfo]:
        return [face_info(self.directory / (name[-64:] + ".font"), name) for name in self.names()]

    def save(self, data: bytes) -> str:
        label = font_label(data)
        key = sha256(data).hexdigest()
        self.directory.mkdir(parents=True, exist_ok=True)
        for suffix, content in ((".font", data), (".name", label.encode("utf-8"))):
            destination = self.directory / (key + suffix)
            if destination.exists():
                continue
            with NamedTemporaryFile(dir=self.directory, delete=False) as tmp:
                tmp.write(content)
            Path(tmp.name).replace(destination)
        return f"{label} · {key}"
