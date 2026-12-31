"""Библиотека графических оверлеев и их опубликованные копии."""

from typing import Annotated, Literal
from urllib.parse import urlsplit
from uuid import UUID

from pydantic import BaseModel, Field, model_validator

from backend.stage_models import StageBlock, StageName

DEFAULT_COLLECTION = UUID(int=0)
QR_COLLECTION = UUID("0210b8bf-2a4e-459b-996a-84dfe5e488e5")


class PropCollection(BaseModel):
    id: UUID
    name: StageName
    single: bool = False


def initial_collections():
    return [PropCollection(id=DEFAULT_COLLECTION, name="Коллекция по умолчанию")]


class PropBlock(StageBlock):
    source: Literal["text", "clock", "image", "video", "rectangle", "ellipse"]
    asset_id: str | None = Field(default=None, pattern=r"^[a-f0-9]{32}$")
    opacity: int = Field(default=100, ge=0, le=100)
    fit: Literal["contain", "cover", "fill"] = "contain"

    @model_validator(mode="after")
    def media_source(self):
        if (self.source in ("image", "video")) != bool(self.asset_id):
            raise ValueError("Для медиа нужен файл из медиатеки")
        return self


class TranslationSlide(BaseModel):
    url: str = Field(min_length=1, max_length=512)
    mode: Literal["ready", "photo", "plain"]
    position: int = Field(default=95, ge=0, le=100)
    vertical: int = Field(default=50, ge=0, le=100)
    size: int = Field(default=68, ge=30, le=90)
    darkness: int = Field(default=30, ge=0, le=90)
    caption: str = Field(default="Перевод на телефоне", max_length=48)

    @model_validator(mode="after")
    def permanent_address(self):
        url = urlsplit(self.url)
        if (url.scheme not in ("https", "http") or not url.hostname or url.username is not None
                or url.port == 0 or not self.url.endswith("/") or any(c in self.url for c in "?#\\")
                or not self.url.isprintable() or any(c.isspace() for c in self.url)):
            raise ValueError("Укажите постоянную ссылку на страницу перевода")
        return self


class Prop(BaseModel):
    id: UUID
    name: StageName
    collections: list[UUID] = Field(min_length=1, max_length=100)
    blocks: list[PropBlock] = Field(max_length=40)
    targets: list[Literal["audience", "obs"]] = Field(min_length=1, max_length=2)
    transition: Literal["cut", "instant", "fade", "rise", "zoom"] = "cut"
    duration_ms: int = Field(default=300, ge=100, le=5000)
    seconds: int = Field(default=0, ge=0, le=86400)
    qr: TranslationSlide | None = Field(default=None, exclude_if=lambda value: value is None)

    @model_validator(mode="after")
    def distinct(self):
        for values in [self.collections, self.targets, [b.id for b in self.blocks]]:
            if len(values) != len(set(values)):
                raise ValueError("Уберите повторяющиеся элементы оверлея")
        if self.qr:
            if (self.collections != [QR_COLLECTION] or self.targets != ["audience"]
                    or self.seconds or self.transition != "cut"):
                raise ValueError("Слайд перевода предназначен только для зала")
            if self.qr.mode == "plain":
                if self.blocks:
                    raise ValueError("Для слайда без фото блоки не нужны")
            elif len(self.blocks) != 1 or self.blocks[0].source != "image" or self.blocks[0].fit == "fill":
                raise ValueError("Для слайда перевода выберите одно изображение")
        elif QR_COLLECTION in self.collections:
            raise ValueError("Эта коллекция предназначена для слайдов перевода")
        return self


class ActiveProp(BaseModel):
    prop: Prop
    started_ms: int
    ends_ms: int | None = None
    paused_ms: int | None = None


class SaveProp(BaseModel):
    kind: Literal["save"]
    prop: Prop
    previous: Prop | None = None


class SaveCollection(BaseModel):
    kind: Literal["collection"]
    collection: PropCollection


class RemovePropItem(BaseModel):
    kind: Literal["delete", "delete_collection", "hide", "pause", "resume"]
    id: UUID


class TriggerProp(BaseModel):
    kind: Literal["show"]
    id: UUID
    collection: UUID
    replace_qr: UUID | None = Field(default=None, exclude_if=lambda value: value is None)


PropOperation = Annotated[SaveProp | SaveCollection | RemovePropItem | TriggerProp, Field(discriminator="kind")]
