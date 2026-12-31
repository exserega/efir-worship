"""Контракт управления локальным сеансом устного перевода."""

from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, model_validator


class Control(BaseModel):
    model_config = ConfigDict(extra="forbid")
    id: UUID
    epoch: UUID


class Input(Control):
    named: bool
    channel: Literal[0, 1]


class Start(Input):
    generation: int = Field(ge=0)
    consent: Literal[True]
    allow_insecure: bool = False
    source: Literal["ru", "en", "auto"]
    langs: list[Literal["kk", "ru", "en", "pt"]] = Field(min_length=1, max_length=4)

    @model_validator(mode="after")
    def distinct(self):
        if len(set(self.langs)) != len(self.langs):
            raise ValueError("Языки должны быть разными")
        return self


class Stop(Control):
    run_id: UUID


class Usage(BaseModel):
    counts: dict[str, int] = Field(default_factory=dict)
    active: list[str] = Field(default_factory=list)
    direct: str | None = None
    pending: list[str] = Field(default_factory=list)
    receiving: list[str] = Field(default_factory=list)
    estimated_usd: float | None = None
    warning: str = ""


class Status(Usage):
    epoch: str
    revision: int
    generation: int
    run_id: UUID | None
    phase: Literal["off", "connecting", "waiting", "opening", "running", "stopping", "error"]
    source: str
    langs: list[str]
    url: str
    api: str
    insecure: bool
    project: str
    location: str
    model: str
    issue: str
    message: str
    started: int | None
    named: bool | None
    channel: int | None
    level: int | None
    probing: bool
    input_error: str
