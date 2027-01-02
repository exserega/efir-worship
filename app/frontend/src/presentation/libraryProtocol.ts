import type { MediaAsset } from '../media/types'
import type { Slide, TextBox, TextFormat, TextEffect } from '../protocol'

export interface Summary {
  id: string
  title: string
  count: number
}

export interface PlanExtra {
  kind: 'section' | 'note' | 'image' | 'video' | 'audio' | 'background'
  title: string
  color?: string
  asset_id?: string
  duration?: number
  asset?: MediaAsset
}

export interface LibraryView {
  catalog_version?: number
  plan_id: string
  presentation_id: string | null
  item_id: string | null
  plans: (Summary & { archived?: boolean; folder_id?: string | null })[]
  presentations: (Summary & { folder_id?: string | null; song?:boolean; resizable?:boolean; uses?:number
    canvas_width?:number|null; canvas_height?:number|null })[]
  items: { song_pair?:string; id: string; presentation_id: string; extra?: PlanExtra }[]
  plan_folders?: Summary[]
  source?: {scope:string;id:string;items:{song:string;title:string;position_id?:string;local?:string;key?:string}[]}|null
  folders?: Summary[]
}

export interface CatalogEntry {
  phrasesV1?:import('./languages/types').PhrasesV1
  slides?:Slide[]
  presentation?: string
  external?: string
  version?: string
  title?: string
  frames?: {section:string; text:string; repeat:string; disabled?:boolean; primary?:TextBox}[]
}

export type LibraryCommand = (operation:LibraryOperation, edit?:boolean|'reflow') => Promise<boolean>

export interface FormatText {
  kind:'format_text'
  scope:'slide'|'deck'|'playlist'
  library_id:string
  catalog_version:number
  plan_id:string
  presentation_id:string
  slide_id:string
  expected:string[]
  target:number
  properties:TextFormat
  outline?:Partial<TextEffect>
  shadow?:Partial<TextEffect & {angle:number; blur:number}>
  background?:Partial<TextEffect>
}

export type Passage = {title:string; book:string; chapter:number; first:number; last:number}

export interface CareSong {
  id: string
  title: string
  slides: Slide[]
}

export interface SongArchive {
  library_id: string
  catalog_version: number
  songs: CareSong[]
}

export interface SongEdit {
  presentation_id: string
  before: Slide[]
  slides: Slide[]
}

export type LibraryOperation =
  | FormatText
  | { kind:'clean_songs'; library_id:string; songs:SongEdit[] }
  | { kind:'create_passages'; plan_id:string; translation:string; parallel?:string; passages:Passage[] }
  | { kind:'create_passage'; title:string; translation:string; parallel?:string; book:string; chapter:number
    first:number; last:number; merge:boolean; add_to_plan:boolean }
  | {kind:'bind_song';external:string;presentation_id:string;scope:string;version:string;unlink:boolean}
  | {kind:'item_languages';item_id:string;pair:string}
  | { kind:'edit_items'; plan_id:string; expected:string[]; rows:(string | {presentation_id:string} | PlanExtra)[] }
  | { kind:'restore_presentation'; entry:string }
  | { kind:'restore_version'; id:string; number:number; head:number; library_id:string }
  | { kind:'save_draft_copy'; id:string; title:string; slides:Slide[] }
  | { kind:'transfer_item'; plan_id:string; item_id:string; destination:string }
  | { kind:'rename_folder'|'rename_presentation'|'duplicate_plan'; id:string; title:string }
  | { kind:'duplicate_presentation'; id:string; title:string; item_id?:string }
  | { kind:'delete_folder'|'delete_presentation'|'delete_plan'; id:string }
  | { kind:'resize_presentation'; id:string; width:number; height:number }
  | { kind:'catalog_add'; update_setlist?:boolean; expected_positions?:string[]; mode:'append' | 'open' | 'save'; plan_id:string; scope:string; entries:CatalogEntry[]; before?:string; replace?:string; new_plan?:string; destination?:string; setlist_id?:string }
  | { kind:'fork_song'; item_id:string; presentation_id:string; title:string }
  | { kind: 'create_plan'; title: string; folder_id?: string }
  | { kind: 'create_plan_folder'; title: string }
  | { kind: 'rename_plan_folder'; id: string; title: string }
  | { kind: 'delete_plan_folder'; id: string }
  | { kind: 'move_plan'; id: string; folder_id: string | null; before?: string }
  | { kind: 'move_plan_folder'; id: string; before?: string }
  | { kind: 'place_items'; plan_id: string; item_ids: string[]; before?: string }
  | { kind: 'add_extra'; plan_id: string; extra: PlanExtra; before?: string; replace?: string }
  | { kind: 'select_plan'; plan_id: string }
  | { kind: 'rename_plan'; plan_id: string; title: string }
  | { kind: 'create_presentation'; title: string; add_to_plan: boolean; folder_id?: string }
  | { kind: 'create_folder'; title: string }
  | { kind: 'move_presentation'; presentation_id: string; folder_id: string | null }
  | { kind: 'open_presentation'; presentation_id: string; item_id?: string }
  | { kind: 'insert_presentation'; plan_id: string; presentation_id: string }
  | { kind: 'move_plan_item'; plan_id: string; item_id: string; direction: -1 | 1 }
  | { kind: 'remove_plan_item'; plan_id: string; item_id: string }
