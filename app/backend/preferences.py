"""Общие настройки пульта, которые хранит сервер."""

from typing import Annotated, Literal

from pydantic import BaseModel, Field

LogoTarget = Literal["audience", "stage"]
AudienceShape = Literal["16:9", "16:10", "4:3", "8:3"]


class Preferences(BaseModel):
    audience_shape: AudienceShape = "16:9"
    logo_asset_id: str | None = Field(default=None, pattern=r"^[0-9a-f]{32}$")
    logo_targets: Annotated[list[LogoTarget], Field(min_length=1, max_length=2)] = Field(
        default_factory=lambda: ["audience"])
    startup_service: bool = False
    startup_audience: bool = False
    startup_stage: bool = False
    propresenter_port: int | None = Field(default=None, ge=1, le=65535)
    obs_background: bool = False
