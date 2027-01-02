from typing import Annotated, Literal

from pydantic import BaseModel, Field, StringConstraints

from backend.materials import Slide
from backend.text_format import FormatText
from backend.media import MediaAsset
from backend.song_layout import TextBox


Name = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=100)]
Identifier = Annotated[str, StringConstraints(min_length=1, max_length=80)]


class PlanSummary(BaseModel):
    folder_id: str | None = Field(default=None, exclude_if=lambda value: value is None)
    archived: bool = Field(default=False, exclude_if=lambda value: not value)
    id: str
    title: str
    count: int


class PresentationSummary(BaseModel):
    id: str
    title: str
    count: int
    folder_id: str | None = None
    song: bool = False
    resizable: bool = False
    canvas_width: float | None = None
    canvas_height: float | None = None
    uses: int = 0


class FolderSummary(BaseModel):
    id: str
    title: str
    count: int


class PlanExtra(BaseModel, extra="forbid"):
    kind: Literal["section", "note", "image", "video", "audio", "background"]
    title: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=500)]
    color: str | None = Field(default=None, pattern=r"^#[a-fA-F0-9]{6}$", exclude_if=lambda v: v is None)
    asset_id: Identifier | None = Field(default=None, exclude_if=lambda v: v is None)
    duration: float | None = Field(default=None, ge=0, le=604800, exclude_if=lambda v: v is None)


class PlanDetail(PlanExtra):
    asset: MediaAsset | None = Field(default=None, exclude_if=lambda v: v is None)


class BindSong(BaseModel, extra="forbid"):
    kind: Literal["bind_song"]
    external: str = Field(min_length=1, max_length=256)
    presentation_id: Identifier
    scope: str = Field(min_length=1, max_length=512)
    version: str = Field(max_length=64)
    unlink: bool


class SetItemLanguages(BaseModel):
    kind: Literal["item_languages"]
    item_id: Identifier
    pair: str = Field(pattern=r"^[a-z]{2,3}(-[a-z]{2,3})?$")


class PlanItem(BaseModel):
    song_pair: str | None = Field(default=None, exclude_if=lambda x: x is None)
    id: str
    presentation_id: str
    extra: PlanDetail | None = Field(default=None, exclude_if=lambda v: v is None)


class PresentationSlides(BaseModel):
    slides: list[Slide]
    catalog_version: int


class SongEdit(BaseModel, extra="forbid"):
    presentation_id: Identifier
    before: list[Slide]
    slides: list[Slide]


class CleanSongs(BaseModel, extra="forbid"):
    kind: Literal["clean_songs"]
    library_id: Identifier
    songs: list[SongEdit] = Field(min_length=1, max_length=50)


class LibraryView(BaseModel):
    catalog_version: int = 0
    plan_id: str
    presentation_id: str | None
    item_id: str | None
    plans: list[PlanSummary]
    presentations: list[PresentationSummary]
    items: list[PlanItem]
    folders: list[FolderSummary] = Field(default_factory=list)
    plan_folders: list[FolderSummary] = Field(default_factory=list)
    source: dict | None = Field(default=None, exclude_if=lambda v: v is None)


class CreatePlan(BaseModel):
    kind: Literal["create_plan"]
    title: Name
    folder_id: Identifier | None = Field(default=None, exclude_if=lambda v: v is None)


class CreatePlanFolder(BaseModel, extra="forbid"):
    kind: Literal["create_plan_folder"]
    title: Name


class RenamePlanFolder(BaseModel, extra="forbid"):
    kind: Literal["rename_plan_folder"]
    id: Identifier
    title: Name


class DeletePlanFolder(BaseModel, extra="forbid"):
    kind: Literal["delete_plan_folder"]
    id: Identifier


class MovePlanFolder(BaseModel, extra="forbid"):
    kind: Literal["move_plan_folder"]
    id: Identifier
    before: Identifier | None = None


class MovePlan(BaseModel, extra="forbid"):
    kind: Literal["move_plan"]
    id: Identifier
    folder_id: Identifier | None
    before: Identifier | None = None


class InsertReference(BaseModel, extra="forbid"):
    presentation_id: Identifier


class EditItems(BaseModel, extra="forbid"):
    kind: Literal["edit_items"]
    plan_id: Identifier
    expected: list[Identifier] = Field(max_length=5000)
    rows: list[Identifier | InsertReference | PlanExtra] = Field(max_length=5000)


class PlaceItems(BaseModel, extra="forbid"):
    kind: Literal["place_items"]
    plan_id: Identifier
    item_ids: list[Identifier] = Field(min_length=1, max_length=500)
    before: Identifier | None = None


class AddExtra(BaseModel, extra="forbid"):
    kind: Literal["add_extra"]
    plan_id: Identifier
    extra: PlanExtra
    before: Identifier | None = None
    replace: Identifier | None = None


class SelectPlan(BaseModel):
    kind: Literal["select_plan"]
    plan_id: Identifier


class RenamePlan(BaseModel):
    kind: Literal["rename_plan"]
    plan_id: Identifier
    title: Name


class CreatePassage(BaseModel, extra="forbid"):
    kind: Literal["create_passage"]
    title: Name
    translation: Name
    parallel: Name | None = None
    book: str = Field(min_length=1, max_length=120)
    chapter: int = Field(ge=1, le=9999)
    first: int = Field(ge=1, le=9999)
    last: int = Field(ge=1, le=9999)
    merge: bool
    add_to_plan: bool


class Passage(BaseModel, extra="forbid"):
    title: Name
    book: str = Field(min_length=1, max_length=120)
    chapter: int = Field(ge=1, le=9999)
    first: int = Field(ge=1, le=9999)
    last: int = Field(ge=1, le=9999)


class CreatePassages(BaseModel, extra="forbid"):
    kind: Literal["create_passages"]
    plan_id: Identifier
    translation: Name
    parallel: Name | None = None
    passages: list[Passage] = Field(min_length=1, max_length=40)


class CreatePresentation(BaseModel):
    kind: Literal["create_presentation"]
    title: Name
    add_to_plan: bool = False
    folder_id: Identifier | None = Field(default=None, exclude_if=lambda value: value is None)


class CreateFolder(BaseModel):
    kind: Literal["create_folder"]
    title: Name


class MovePresentation(BaseModel):
    kind: Literal["move_presentation"]
    presentation_id: Identifier
    folder_id: Identifier | None


class OpenPresentation(BaseModel):
    kind: Literal["open_presentation"]
    presentation_id: Identifier | Literal[""]
    item_id: Identifier | None = None


class InsertPresentation(BaseModel):
    kind: Literal["insert_presentation"]
    plan_id: Identifier
    presentation_id: Identifier


class MovePlanItem(BaseModel):
    kind: Literal["move_plan_item"]
    plan_id: Identifier
    item_id: Identifier
    direction: Literal[-1, 1]


class RemovePlanItem(BaseModel):
    kind: Literal["remove_plan_item"]
    plan_id: Identifier
    item_id: Identifier


class SongFrame(BaseModel, extra="forbid"):
    disabled: bool = False
    primary: TextBox | None = None
    section: Name
    text: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=1600)]
    repeat: str = Field(default="", max_length=120)


class CatalogEntry(BaseModel, extra="forbid"):
    slides: list[Slide] = Field(default_factory=list, max_length=300, exclude_if=lambda x: not x)
    presentation: Identifier | None = None
    external: str | None = Field(default=None, max_length=256)
    version: str = Field(default="", max_length=64)
    title: Name | None = None
    frames: list[SongFrame] = Field(default_factory=list, max_length=300)


class CatalogAdd(BaseModel, extra="forbid"):
    update_setlist: bool = Field(default=False, exclude_if=lambda x: not x)
    expected_positions: list[str] = Field(default_factory=list, max_length=150, exclude_if=lambda x: not x)
    kind: Literal["catalog_add"]
    plan_id: Identifier
    mode: Literal["append", "open", "save"]
    entries: list[CatalogEntry] = Field(min_length=1, max_length=150)
    scope: str = Field(default="", max_length=512)
    new_plan: Name | None = None
    destination: Identifier | None = None
    setlist_id: str | None = Field(default=None, min_length=1, max_length=512, exclude_if=lambda v: v is None)
    before: Identifier | None = Field(default=None, exclude_if=lambda v: v is None)
    replace: Identifier | None = Field(default=None, exclude_if=lambda v: v is None)


class ForkSong(BaseModel):
    kind: Literal["fork_song"]
    item_id: Identifier
    presentation_id: Identifier
    title: Name


class TransferItem(BaseModel, extra="forbid"):
    kind: Literal["transfer_item"]
    plan_id: Identifier
    item_id: Identifier
    destination: Identifier


class RenameObject(BaseModel, extra="forbid"):
    kind: Literal["rename_folder", "rename_presentation"]
    id: Identifier
    title: Name


class DeleteObject(BaseModel, extra="forbid"):
    kind: Literal["delete_folder", "delete_presentation", "delete_plan"]
    id: Identifier


class DuplicatePlan(BaseModel, extra="forbid"):
    kind: Literal["duplicate_plan"]
    id: Identifier
    title: Name


class DuplicatePresentation(BaseModel, extra="forbid"):
    kind: Literal["duplicate_presentation"]
    id: Identifier
    title: Name
    item_id: Identifier | None = None


class SaveDraftCopy(BaseModel, extra="forbid"):
    kind: Literal["save_draft_copy"]
    id: Identifier
    title: Name
    slides: list[Slide] = Field(min_length=1, max_length=300)


class RestorePresentation(BaseModel, extra="forbid"):
    kind: Literal["restore_presentation"]
    entry: Identifier


class RestoreVersion(BaseModel, extra="forbid"):
    kind: Literal["restore_version"]
    id: Identifier
    number: int = Field(ge=1)
    head: int = Field(ge=1)
    library_id: Identifier


class ResizePresentation(BaseModel, extra="forbid"):
    kind: Literal["resize_presentation"]
    id: Identifier
    width: int = Field(ge=100, le=8192)
    height: int = Field(ge=100, le=8192)


LibraryOperation = Annotated[
    FormatText | BindSong | SetItemLanguages | CreatePlan | SelectPlan | RenamePlan | CreatePassage | CreatePresentation | OpenPresentation
    | CreatePassages | InsertPresentation | MovePlanItem | RemovePlanItem | CreateFolder | MovePresentation | CatalogAdd | ForkSong
    | TransferItem | RenameObject | DeleteObject | DuplicatePlan | DuplicatePresentation | ResizePresentation | SaveDraftCopy
    | RestoreVersion | RestorePresentation | AddExtra | PlaceItems | EditItems | CleanSongs
    | CreatePlanFolder | RenamePlanFolder | DeletePlanFolder | MovePlanFolder | MovePlan,
    Field(discriminator="kind"),
]
