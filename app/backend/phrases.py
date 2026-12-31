"""Контракт Agape Worship v1 и локальные измерения вариантов показа."""
from typing import Annotated

from pydantic import BaseModel, Field, model_validator

from backend.plain_text import Visible, visible
from backend.song_layout import SongLayout

Code = Annotated[str, Field(pattern=r"^[a-z]{2,3}$")]
Pair = Annotated[str, Field(pattern=r"^[a-z]{2,3}(-[a-z]{2,3})?$")]
Key = Annotated[str, Field(pattern=r"^[A-Za-z0-9_-]{1,128}$")]
Words = Annotated[str, Field(min_length=1, max_length=3000)]
Digest = Annotated[str, Field(pattern=r"^[a-f0-9]{64}$")]


class Phrase(BaseModel, extra="forbid"):
    id: Key
    sectionId: Key
    section: str = Field(min_length=1, max_length=150)
    original: Code
    texts: dict[Code, Words] = Field(min_length=1, max_length=10)

    @model_validator(mode="after")
    def check_original(self):
        if self.original not in self.texts or any(not t.strip() for t in self.texts.values()):
            raise ValueError("Не заполнена фраза")
        return self


class PhrasesV1(BaseModel, extra="forbid"):
    sourceHash: Digest
    revision: int = Field(ge=0)
    phrases: list[Phrase] = Field(min_length=1, max_length=300)

    @model_validator(mode="after")
    def check_repeats(self):
        seen = {}
        for phrase in self.phrases:
            if seen.setdefault(phrase.id, phrase) != phrase:
                raise ValueError("Проверьте слова повтора")
        return self


class Variant(BaseModel):
    text: Annotated[str, Visible] = Field(min_length=1, max_length=1600)
    composition: SongLayout


class LanguageSlide(BaseModel):
    phrase: Phrase
    source: Phrase | None = Field(default=None, exclude_if=lambda x: x is None)
    origins: list[Key] = Field(default_factory=list, max_length=300, exclude_if=lambda x: not x)
    sourceHash: str = Field(max_length=64)
    revision: int = Field(ge=0)
    pair: Pair
    variants: dict[Pair, Variant] = Field(min_length=1, max_length=100)

    @model_validator(mode="after")
    def check_words(self):
        for pair, variant in self.variants.items():
            words = [variant.text] + [b.text for b in variant.composition.additional]
            if words != [visible(self.phrase.texts.get(code)) for code in pair.split("-")]:
                raise ValueError("Слова кадра не совпадают с переводом")
        return self
