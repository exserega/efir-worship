import { uiText } from './i18n.ts'
import { defaultShape, type AudienceShape } from './display/audienceShape.ts'
import type { Prop, Collection, ActiveProp, PropOperation } from './props/types'
import type { StageOperation, StageScreen, StageTemplate } from './stage/types'
import type { LibraryOperation, LibraryView } from './presentation/libraryProtocol'
import type { MediaAsset, MediaCue, MediaFit } from './media/types'

export const surfaces = ['audience', 'stage', 'obs'] as const
export type Surface = typeof surfaces[number]
export type Display = Surface | 'scripture'
export const surfaceNames: Record<Surface, string> = { audience: uiText("Зал"), stage: uiText("Сцена"), obs: 'OBS' }
export type Kind = 'title' | 'song' | 'scripture' | 'text'
export const kindNames: Record<Kind, string> = { title: uiText("Заставка"), song: uiText("Песня"), scripture: uiText("Писание"), text: uiText("Текст") }

export type TextEffect = { enabled: boolean; color: string; amount: number }
export type TextAccent = { kind: 'glow' | 'echo' | 'hollow' | 'offset' | 'neon' | 'split'; color: string; amount: number }
export interface TextEffects {
  outline: TextEffect
  shadow: TextEffect & { blur?: number; angle?: number }
  background: TextEffect & { radius?: number; spread?: number }
  accent?: TextAccent
  curve?: number
}

export type InlineStyle = Partial<Pick<TextBox, 'font' | 'size' | 'color' | 'bold' | 'italic' | 'underline' | 'strike'>>
export type TextRun = InlineStyle & { start: number; end: number }

export interface LineAccent {
  target:'first' | 'last' | 'even' | 'word'
  font:string; color:string; bold:boolean; italic:boolean; scale:number
}
export interface TextBox {
  rotation?: number
  motion_seconds?: number
  motion_bottom?: boolean
  motion_keep?: boolean
  motion_loop?: boolean
  perspective_angle?: number
  line_accent?: LineAccent
  runs?: TextRun[]
  layer?: number
  pinned?: boolean
  hidden?: boolean
  italic?: boolean; underline?: boolean; strike?: boolean; opacity?: number
  entrance?: 'fade' | 'rise' | 'slide' | 'zoom' | 'pop' | 'blur' | 'wipe' | 'type' | 'turn'
    | 'ticker_left' | 'ticker_right' | 'crawl' | 'messages' | 'words' | 'credits'
  balanced?: boolean
  sizing?: 'auto' | 'wrap'
  effects?: TextEffects | null
  x: number; y: number; width: number; height: number
  font: string; size: number; color: string; bold: boolean; caps: boolean
  align: 'left' | 'center' | 'right'; vertical: 'top' | 'center' | 'bottom'
  line_height: number; tracking: number
}
export interface SongLayout {
  width: number; height: number; primary: TextBox; additional: (TextBox & { text: string; field?: 'title' | 'reference' })[]
}
export interface InputFrame {
  id: string; source: string; name: string; kind: 'camera' | 'web'
  x: number; y: number; width: number; height: number
  fit: 'contain' | 'cover'; zoom: number; front: boolean
}
export interface SlideStyle extends OutputStyle {
  feeds?: InputFrame[]
  outputs?: Partial<Record<Surface, OutputStyle>>
}
export interface SceneObject extends TextBox {
  kind: 'caption' | 'rect' | 'ellipse' | 'frame' | 'ring' | 'line'
  caption: string; stroke: number; radius: number
}
export interface Scene {
  objects: SceneObject[]
}
export type TextFormat = Partial<Pick<TextBox, 'font' | 'size' | 'color' | 'bold' | 'italic' |
  'caps' | 'underline' | 'strike' | 'opacity' | 'line_height' | 'tracking' | 'align' | 'vertical'>>

export interface OutputStyle {
  body_format?: TextFormat
  label_format?: TextFormat & {effects?: TextEffects}
  scene?: Scene
  effects?: TextEffects | null
  composition?: SongLayout | null
  section_color?: string | null
  layout?: 'lyrics_1920x720' | null
  theme: 'original' | 'black' | 'charcoal' | 'pine' | 'ink' | 'sand'
  align: 'left' | 'center' | 'right'
  scale: 'small' | 'normal' | 'large'
  font?: string | null
  vertical?: 'top' | 'bottom' | null
  text_size?: number | null
  bold?: true | null
}

export interface VerseBlock {
  x: number; y: number; width: number; height: number
  font: string; size: number; bold: boolean; color: string
  align: TextBox['align']; vertical: TextBox['vertical']
  background: string; opacity: number; background_enabled?: boolean
}
export interface VerseTemplate extends VerseBlock {
  composition?: SongLayout
  min_size?: number
  max_lines?: number
  reference_box?: VerseBlock
  reference: 'above' | 'below' | 'hidden'
  reference_size: number; reference_color: string; show_translation: boolean
}
export type VerseTemplates = Partial<Record<Surface, VerseTemplate>>

export interface SlideTicker {
  direction: 'left' | 'right'; speed: number; backdrop: boolean; keep: boolean
}
export interface RunningTicker extends SlideTicker {
  layout?: SongLayout; block_index?: number
  source_id: string | null; presentation_id: string | null
  text: string; started_ms: number; destination: Surface | 'all'; audience: boolean
  font: string; bold: boolean; color: string
}
export interface SlideView {
  ticker?: SlideTicker
  transition: keyof typeof import('./media/options').transitions
  duration: number
  destination: Surface | 'all'
  audience: 'normal' | 'slide' | 'media'
}
export interface Autoplay { seconds: number; loop: boolean }
export interface SlideActions {
  delay?: number
  clear?: ClearLayer[]
  stage?: StageMode | null
  timer?: string | null
  operation?: 'start' | 'pause' | 'reset' | 'restart'
  macro?: string | null
  prop?: string | null
  message?: string
  stage_note?: string
  audio?: string
  media?: string
}
export interface Material {
  parallel_translation?: string
  parallel_text?: string
  languages?: import('./presentation/languages/types').LanguageSlide
  view?: SlideView
  take_id?: string
  verse_templates?: VerseTemplates
  translation?: string
  title: string
  text: string
  kind: Kind
  reference: string
  style?: SlideStyle | null
}

export interface Slide extends Material {
  disabled?: boolean
  label?: string
  label_color?: string
  hotkey?: string
  actions?: SlideActions
  song_id?: string
  reprise?: string
  id: string
  section: string
}

export type StageMode = 'standard' | 'slides' | 'lyrics' | 'timer'

export interface ShowLayers {
  slide_ticker?: RunningTicker
  template?: StageTemplate | null
  clock_ms?: number | null
  hidden?: boolean
  timers?: Partial<Record<Surface, ShowTimer>>
  message: string
  stage_note: string
  stage_next: boolean
  stage_mode?: StageMode
  follow_audience_timer?: boolean
  props?: ActiveProp[]
  prop: MediaAsset | null
}
export type ClearLayer = 'slide' | 'scripture' | 'media' | 'message' | 'stage_note' | 'prop'
export interface ShowMacro { id: string; name: string; layers: ClearLayer[] }
export interface TimerStyle {
  offset?: { x: number; y: number }
  position: `${'top' | 'middle' | 'bottom'}-${'left' | 'center' | 'right'}`
  size: number
  background: boolean
}

export interface ShowTimer {
  id: string
  name: string
  seconds: number
  remaining_ms: number
  time_of_day?: number | null
  ends_at_ms: number | null
  paused_deadline_ms?: number | null
  style?: TimerStyle
}

export interface Output {
  live_pair?:string
  language_take?:string
  layers?: ShowLayers
  held_layers?: ShowLayers
  enabled?: boolean
  base: Material | null
  overlay: Material | null
  black: boolean
  frozen: boolean
  held: Material | null
  held_next: Slide | null
  base_id: string | null
  base_item_id?: string
  base_presentation_id?: string
  held_base_id?: string | null
  held_item_id?: string
  held_presentation_id?: string
  base_next?: Slide | null
  media?: MediaCue | null
  held_media?: MediaCue | null
}

export interface Version {
  epoch: string
  revision: number
  // Часы показа. Приходят только в живом потоке.
  now_ms?: number
}

export interface Preferences {
  audience_shape: AudienceShape
  logo_asset_id: string | null
  logo_targets: ('audience' | 'stage')[]
  startup_service: boolean
  startup_audience: boolean
  startup_stage: boolean
  propresenter_port: number | null
  obs_background: boolean
}

export const defaultPreferences: Preferences = {
  audience_shape: defaultShape,
  logo_asset_id: null,
  logo_targets: ['audience'],
  startup_service: false,
  startup_audience: false,
  startup_stage: false,
  propresenter_port: null,
  obs_background: false,
}

export interface State extends Version {
  preferences?: Preferences
  library_id: string
  autoplay?: Autoplay
  advance_ms?: number
  slide_warning?: string
  // Место снятого слайда, откуда продолжат «Дальше» и «Назад».
  step_from?: { slide_id: string; item_id?: string; presentation_id?: string }
  restore?: string
  slide_audio?: { owner: string; take: string; source: string }
  verse_templates: VerseTemplates
  prop_collections?: Collection[]
  props?: Prop[]
  stages?: StageScreen[]
  stage_templates?: StageTemplate[]
  macros?: ShowMacro[]
  timers?: ShowTimer[]
  armed: boolean
  title: string
  plan: Slide[]
  program: Output
  outputs: Record<Surface, Output>
  scripture: Material | null
  library?: LibraryView | null
}

export interface Frame extends Version {
  audience_shape?: AudienceShape
  layers?: ShowLayers
  surface: Display
  mode: 'offline' | 'black' | 'frozen' | 'live'
  material: Material | null
  next_slide: Slide | null
  media?: MediaCue | null
}

export interface ScriptureText {
  parallel_translation?: string
  parallel_text?: string
  translation?: string
  reference: string
  text: string
}

export interface Verse extends ScriptureText {
  translation: string
}

export interface VerseNeighbors {
  first?: Verse
  current: Verse
  previous: Verse | null
  next: Verse | null
}

export type Command =
  | { action: 'save_preferences'; preferences: Preferences }
  | { action: 'clear_to_logo' }
  | { action: 'save_verse_templates'; templates: VerseTemplates }
  | { action: 'stage_edit'; operation: StageOperation }
  | { action: 'show_note'; layer: 'message' | 'stage_note'; text: string }
  | { action: 'prop_edit'; operation: PropOperation }
  | { action: 'show_prop'; asset_id: string | null }
  | { action: 'stage_layout'; next_slide: boolean; mode?: StageMode }
  | { action: 'save_macro'; macro: ShowMacro }
  | { action: 'run_macro' | 'delete_macro'; macro_id: string }
  | { action: 'save_timer'; timer_id: string; name: string; seconds: number; time_of_day?: number | null; style?: TimerStyle }
  | { action: 'adjust_timer'; timer_id: string; delta_seconds: number }
  | { action: 'set_timer_remaining'; timer_id: string; remaining_seconds: number }
  | { action: 'clear_timers' }
  | { action: 'route_timer'; surface: Surface; timer_id: string | null; follow_audience?: boolean }
  | { action: 'timer_control'; timer_id: string; operation: 'start' | 'pause' | 'reset' | 'delete' }
  | { action: 'media_seek'; asset_id: string; targets: Surface[] | 'program'; position_ms: number }
  | { action: 'arm'; value: boolean }
  | { action: 'screen'; surface: Surface; value: boolean }
  | { action: 'cancel_advance' }
  | { action: 'editor_take'; surface: 'audience' | 'stage'; presentation_id: string; slide: Slide; refresh: boolean }
  | { action: 'editor_clear' | 'editor_stop_clear'; surface: 'audience'; presentation_id: string; slide_id: string }
  | { action:'languages'; surface:'program'|'obs'; pair:string; slide_id:string; item_id:string|null; presentation_id:string|null }
  | { action: 'publish'; autoplay?: Autoplay; item_id?: string; owner?: string; slide_id: string; targets: Surface[] | 'program' }
  | { action: 'step'; direction: 1 | -1; owner?: string }
  | { action: 'restore_show' }
  | { action: 'overlay'; material: Material; targets: Surface[] | 'program' }
  | { action: 'black' | 'freeze'; value: boolean; targets: Surface[]; include_stages?: boolean }
  | { action: 'start_slide_ticker'; slide_id:string; presentation_id:string }
  | { action: 'dismiss' | 'clear' | 'clear_slide' | 'stop_slide_ticker'; targets: Surface[] | 'program' }
  | { action: 'add'; section: string; material: Material }
  | { action: 'edit'; slide_id: string; section: string; material: Material; song_styles?: Record<string, TextBox[]> }
  | { action: 'remove'; slide_id: string }
  | { action: 'duplicate'; slide_id: string }
  | { action: 'save_deck'; presentation_id: string; before: Slide[]; slides: Slide[] }
  | { action: 'place_slide'; slide_id: string; anchor: string; after: boolean }
  | { action: 'move'; slide_id: string; direction: -1 | 1 }
  | { action: 'rename'; title: string }
  | { action: 'scripture'; verse: ScriptureText | null }
  | { action: 'library'; operation: LibraryOperation }
  | { action: 'background'; targets: Surface[] | 'program'; asset_id: string | null; fit?: MediaFit; clip?: boolean; view?: string; entry?: string; follow?: string }
  | { action: 'media_transport'; targets: Surface[] | 'program'; asset_id: string; operation: 'pause' | 'resume' | 'restart' | 'stop' }
