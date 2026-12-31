import re
import unicodedata
from typing import Annotated, Literal
from uuid import UUID

from pydantic import BaseModel, Field, StringConstraints, field_validator
from backend.frames import Display as Display, Frame as Frame, output_frame as output_frame
from backend.materials import Material, Slide, SlideStyle as SlideStyle
from backend.song_layout import TextBox
from backend.library_models import LibraryOperation, LibraryView
from backend.media import MediaAsset, MediaCue, MediaFit
from backend.stage_models import StageName, StageOperation, StageTemplate
from backend.preferences import Preferences
from backend.verse_templates import VerseTemplates
from backend.prop_models import Prop, PropCollection, PropOperation, initial_collections
from backend.show_layers import ShortText, ShowLayers, ShowMacro, ShowTimer, StageMode, Surface, TimerStyle

SURFACES: tuple[Surface, ...] = ("audience", "stage", "obs")
BodyText = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=1600)]
Targets = Annotated[list[Surface], Field(min_length=1, max_length=3)]


class Output(BaseModel):
    language_following: bool = Field(default=False, exclude_if=lambda x: not x)
    language_take: str | None = Field(default=None, exclude_if=lambda x: x is None)
    live_pair: str | None = Field(default=None, exclude_if=lambda x: x is None)
    layers: ShowLayers = Field(default_factory=ShowLayers)
    held_layers: ShowLayers = Field(default_factory=ShowLayers)
    enabled: bool = True
    base: Material | None = None
    overlay: Material | None = None
    black: bool = False
    frozen: bool = False
    held: Material | None = None
    held_next: Slide | None = None
    base_id: str | None = None
    base_item_id: str | None = Field(default=None, exclude_if=lambda v: v is None)
    base_presentation_id: str | None = Field(default=None, exclude_if=lambda v: v is None)
    held_base_id: str | None = None
    held_item_id: str | None = Field(default=None, exclude_if=lambda v: v is None)
    held_presentation_id: str | None = Field(default=None, exclude_if=lambda v: v is None)
    base_next: Slide | None = None
    media: MediaCue | None = None
    held_media: MediaCue | None = None


class StageScreen(BaseModel):
    id: UUID
    name: StageName
    output: Output = Field(default_factory=lambda: Output(enabled=False))


class SlideAudio(BaseModel):
    owner: UUID
    take: UUID
    source: str


class Autoplay(BaseModel, extra="forbid"):
    seconds: int = Field(ge=1, le=86400)
    loop: bool = False


class ShowPlace(BaseModel):
    slide_id: str
    item_id: str | None = Field(default=None, exclude_if=lambda v: v is None)
    presentation_id: str | None = Field(default=None, exclude_if=lambda v: v is None)


class State(BaseModel):
    # Место снятого слайда, откуда продолжат «Дальше» и «Назад».
    step_from: ShowPlace | None = Field(default=None, exclude_if=lambda v: v is None)
    autoplay: Autoplay | None = Field(default=None, exclude_if=lambda v: v is None)
    library_id: str = ""
    advance_ms: int | None = Field(default=None, exclude_if=lambda v: v is None)
    advance_owner: UUID | None = Field(default=None, exclude_if=lambda v: v is None)
    slide_audio: SlideAudio | None = Field(default=None, exclude_if=lambda v: v is None)
    slide_warning: str = Field(default="", exclude_if=lambda v: not v)
    # Подпись кадра, который вернёт «Вернуть как было». Сам снимок держит хранилище.
    restore: str = Field(default="", exclude_if=lambda v: not v)
    verse_templates: VerseTemplates = Field(default_factory=dict)
    props: list[Prop] = Field(default_factory=list)
    prop_collections: list[PropCollection] = Field(default_factory=initial_collections)
    stage_templates: list[StageTemplate] = Field(default_factory=list)
    stages: list[StageScreen] = Field(default_factory=list)
    epoch: str
    revision: int = 0
    title: ShortText = "Воскресное собрание"
    armed: bool = False
    plan: list[Slide]
    macros: list[ShowMacro] = Field(default_factory=list)
    timers: list[ShowTimer] = Field(default_factory=list)
    program: Output = Field(default_factory=Output)
    outputs: dict[Surface, Output]
    scripture: Material | None = None
    library: LibraryView | None = None
    preferences: Preferences = Field(default_factory=Preferences)


class CommandBase(BaseModel):
    id: UUID
    epoch: str
    revision: int = Field(ge=0)


class EditStage(CommandBase):
    action: Literal["stage_edit"]
    operation: StageOperation


class Arm(CommandBase):
    action: Literal["arm"]
    value: bool


class ScreenSwitch(CommandBase):
    action: Literal["screen"]
    surface: Surface
    value: bool


class CancelAdvance(CommandBase):
    action: Literal["cancel_advance"]


class SelectLanguages(CommandBase):
    action: Literal["languages"]
    surface: Literal["program", "obs"] = "program"
    item_id: str | None
    presentation_id: str | None
    slide_id: str
    pair: str = Field(pattern=r"^[a-z]{2,3}(-[a-z]{2,3})?$")


class StartSlideTicker(CommandBase):
    action: Literal["start_slide_ticker"]
    slide_id: str
    presentation_id: ShortText


class Publish(CommandBase):
    autoplay: Autoplay | None = Field(default=None, exclude_if=lambda v: v is None)
    item_id: str | None = Field(default=None, min_length=1, max_length=80, exclude_if=lambda v: v is None)
    owner: UUID | None = Field(default=None, exclude_if=lambda value: value is None)
    action: Literal["publish"]
    targets: Targets | Literal["program"]
    slide_id: str


class StepShow(CommandBase):
    action: Literal["step"]
    direction: Literal[1, -1] = 1
    owner: UUID | None = Field(default=None, exclude_if=lambda value: value is None)


class RestoreShow(CommandBase):
    action: Literal["restore_show"]


class EditorTake(CommandBase):
    action: Literal["editor_take"]
    surface: Literal["audience", "stage"]
    presentation_id: ShortText
    slide: Slide
    refresh: bool


class EditorClear(CommandBase):
    action: Literal["editor_clear", "editor_stop_clear"]
    surface: Literal["audience"]
    presentation_id: ShortText
    slide_id: ShortText


class Overlay(CommandBase):
    action: Literal["overlay"]
    targets: Targets | Literal["program"]
    material: Material


class SwitchOutput(CommandBase):
    include_stages: bool = Field(default=False, exclude_if=lambda value: not value)
    action: Literal["black", "freeze"]
    targets: list[Surface] = Field(max_length=3)
    value: bool


class ClearOutput(CommandBase):
    action: Literal["dismiss", "clear", "clear_slide", "stop_slide_ticker"]
    targets: Targets | Literal["program"]


class AddSlide(CommandBase):
    action: Literal["add"]
    section: ShortText
    material: Material


class EditSlide(CommandBase):
    action: Literal["edit"]
    slide_id: str
    section: ShortText
    material: Material
    song_styles: dict[str, list[TextBox]] = Field(
        default_factory=dict, max_length=299, exclude_if=lambda value: not value,
    )


class SaveDeck(CommandBase):
    action: Literal["save_deck"]
    presentation_id: ShortText
    before: list[Slide] = Field(max_length=300)
    slides: list[Slide] = Field(max_length=300)


class RemoveSlide(CommandBase):
    action: Literal["remove"]
    slide_id: str


class DuplicateSlide(CommandBase):
    action: Literal["duplicate"]
    slide_id: str


class PlaceSlide(CommandBase):
    action: Literal["place_slide"]
    slide_id: str
    anchor: str
    after: bool


class MoveSlide(CommandBase):
    action: Literal["move"]
    slide_id: str
    direction: Literal[-1, 1]


class RenamePlan(CommandBase):
    action: Literal["rename"]
    title: ShortText


class ScriptureText(BaseModel):
    translation: ShortText | None = Field(default=None, exclude_if=lambda value: value is None)
    reference: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=120)]
    text: BodyText

    def material(self) -> Material:
        return Material(kind="scripture", title=self.reference[:100], text=self.text,
                        reference=self.reference, translation=self.translation)


class SetScripture(CommandBase):
    action: Literal["scripture"]
    verse: ScriptureText | None


class SaveVerseTemplates(CommandBase):
    action: Literal["save_verse_templates"]
    templates: VerseTemplates


class ChangeLibrary(CommandBase):
    action: Literal["library"]
    operation: LibraryOperation


class ChangeMedia(CommandBase):
    action: Literal["background"]
    targets: Targets | Literal["program"]
    asset_id: UUID | None
    clip: bool = Field(default=False, exclude_if=lambda value: not value)
    fit: MediaFit | None = Field(default=None, exclude_if=lambda fit: fit is None)
    view: str | None = Field(default=None, max_length=100, exclude_if=lambda v: v is None)
    entry: str | None = Field(default=None, max_length=100, exclude_if=lambda v: v is None)
    follow: str | None = Field(default=None, max_length=100, exclude_if=lambda v: v is None)


class ShowNote(CommandBase):
    action: Literal["show_note"]
    layer: Literal["message", "stage_note"]
    text: Annotated[str, StringConstraints(strip_whitespace=True, max_length=240)]
    targets: Literal["program"] = "program"


class StageLayout(CommandBase):
    action: Literal["stage_layout"]
    next_slide: bool
    mode: StageMode = Field(default="standard", exclude_if=lambda value: value == "standard")
    targets: Literal["program"] = "program"


class EditProps(CommandBase):
    action: Literal["prop_edit"]
    operation: PropOperation


class ShowProp(CommandBase):
    action: Literal["show_prop"]
    asset_id: UUID | None
    targets: Literal["program"] = "program"


class SaveMacro(CommandBase):
    action: Literal["save_macro"]
    macro: ShowMacro


class UseMacro(CommandBase):
    action: Literal["run_macro", "delete_macro"]
    macro_id: UUID
    targets: Literal["program"] = "program"


class SaveTimer(CommandBase):
    action: Literal["save_timer"]
    style: TimerStyle | None = Field(default=None, exclude_if=lambda value: value is None)
    timer_id: UUID
    name: ShortText
    seconds: int = Field(ge=1, le=86400)
    time_of_day: int | None = Field(default=None, ge=0, lt=86400)


class AdjustTimer(CommandBase):
    action: Literal["adjust_timer"]
    timer_id: UUID
    delta_seconds: Annotated[int, Field(strict=True, ge=-999, le=-1)] | Annotated[int, Field(strict=True, ge=1, le=999)]


class SetTimerRemaining(CommandBase):
    action: Literal["set_timer_remaining"]
    timer_id: UUID
    remaining_seconds: int = Field(strict=True, ge=0, le=86400)


class ClearTimers(CommandBase):
    action: Literal["clear_timers"]


class RouteTimer(CommandBase):
    action: Literal["route_timer"]
    timer_id: UUID | None
    surface: Surface
    follow_audience: bool = Field(default=False, exclude_if=lambda value: not value)


class TimerControl(CommandBase):
    action: Literal["timer_control"]
    timer_id: UUID
    operation: Literal["start", "pause", "reset", "delete"]


class SeekMedia(CommandBase):
    action: Literal["media_seek"]
    targets: Targets | Literal["program"]
    asset_id: UUID
    position_ms: int = Field(ge=0, le=604800000)


class TransportMedia(CommandBase):
    action: Literal["media_transport"]
    targets: Targets | Literal["program"]
    operation: Literal["pause", "resume", "restart", "stop"]
    asset_id: UUID | None = Field(default=None, exclude_if=lambda value: value is None)


class SavePreferences(CommandBase):
    action: Literal["save_preferences"]
    preferences: Preferences


class ClearToLogo(CommandBase):
    action: Literal["clear_to_logo"]
    targets: Literal["program"] = "program"


Command = Annotated[
    EditProps | EditStage | Arm | ScreenSwitch | CancelAdvance | SelectLanguages | StartSlideTicker | Publish | StepShow | RestoreShow | EditorTake | EditorClear | Overlay | SwitchOutput | ClearOutput | AddSlide | EditSlide | SaveDeck | RemoveSlide | DuplicateSlide | MoveSlide | PlaceSlide | RenamePlan
    | SetScripture | SaveVerseTemplates | ChangeLibrary | ChangeMedia | TransportMedia | SeekMedia | ShowNote | StageLayout
    | ShowProp | SaveMacro | UseMacro | SaveTimer | TimerControl | AdjustTimer | SetTimerRemaining | RouteTimer | ClearTimers
    | SavePreferences | ClearToLogo,
    Field(discriminator="action"),
]


def reference_key(value: str) -> str:
    value = unicodedata.normalize("NFC", value)
    # Не сливаем разные ключи ранее импортированных адресов. Цитаты нормализуются отдельно.
    return " ".join(re.findall(r"[^\W\d_]+|\d+", value.casefold()))


class Verse(ScriptureText):
    @field_validator("reference")
    @classmethod
    def useful_reference(cls, value: str) -> str:
        if not reference_key(value):
            raise ValueError("Введите название книги, главу и стих")
        return value


class Translation(BaseModel):
    translation: ShortText
    verses: Annotated[list[Verse], Field(min_length=1, max_length=50000)]
