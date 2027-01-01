"""Библиотека графических оверлеев и их опубликованные копии."""

from typing import Annotated, Literal
from uuid import UUID

from pydantic import BaseModel, Field, model_validator

from backend.stage_models import StageBlock, StageName

DEFAULT_COLLECTION = UUID(int=0)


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


class Prop(BaseModel):
    id: UUID
    name: StageName
    collections: list[UUID] = Field(min_length=1, max_length=100)
    blocks: list[PropBlock] = Field(max_length=40)
    targets: list[Literal["audience", "obs"]] = Field(min_length=1, max_length=2)
    transition: Literal["cut", "instant", "fade", "rise", "zoom"] = "cut"
    duration_ms: int = Field(default=300, ge=100, le=5000)
    seconds: int = Field(default=0, ge=0, le=86400)

    @model_validator(mode="after")
    def distinct(self):
        for values in [self.collections, self.targets, [b.id for b in self.blocks]]:
            if len(values) != len(set(values)):
                raise ValueError("Уберите повторяющиеся элементы оверлея")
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


PropOperation = Annotated[SaveProp | SaveCollection | RemovePropItem | TriggerProp, Field(discriminator="kind")]
