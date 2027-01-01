import { uiText } from '../i18n.ts'
import type { CanvasBlock } from '../stage/types'

export const fallback = '00000000-0000-0000-0000-000000000000'
export const transitions = { cut:uiText("Мягко"), instant:uiText("Без перехода"), fade:uiText("Растворение"), rise:uiText("Снизу"), zoom:uiText("Увеличение") }
export type Collection = { id: string; name: string; single: boolean }
export type Destination = 'audience' | 'obs'
export interface PropBlock extends CanvasBlock {
  source: 'text' | 'image' | 'video' | 'clock' | 'rectangle' | 'ellipse'
  opacity: number; fit: 'contain' | 'cover' | 'fill'; asset_id: string | null
}
export type Prop = {
  id: string; name: string; collections: string[]; targets: Destination[]; blocks: PropBlock[]
  transition: keyof typeof transitions; duration_ms: number; seconds: number
}
export type ActiveProp = { prop: Prop; started_ms: number; ends_ms: number | null; paused_ms: number | null }
export type PropOperation =
  | { kind: 'save'; prop: Prop; previous?: Prop }
  | { kind: 'collection'; collection: Collection }
  | { kind: 'delete' | 'delete_collection' | 'hide' | 'pause' | 'resume'; id: string }
  | { kind: 'show'; id: string; collection: string }
