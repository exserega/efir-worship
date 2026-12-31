import type { Output, StageMode, TextBox } from '../protocol'

export const sources = {
  current: 'Текущий текст', next: 'Следующий текст', clock: 'Часы', timer: 'Таймер',
  note: 'Подсказка', text: 'Надпись', slide: 'Текущий слайд', next_slide: 'Следующий слайд',
  title: 'Название', reference: 'Ссылка или раздел',
}
export type Source = keyof typeof sources
export const objectNames = { ...sources, image: 'Изображение', video: 'Видео', rectangle: 'Прямоугольник', ellipse: 'Эллипс' }
export interface CanvasBlock extends Pick<TextBox, 'x'|'y'|'width'|'height'|'color'|'font'|'size'|'align'|'bold'> {
  id: string; source: keyof typeof objectNames; text: string
}
export interface StageBlock extends CanvasBlock { source: Source }
export interface StageTemplate {
  id: string; name: string; background: string; blocks: StageBlock[]
}
export interface StageScreen { id: string; name: string; output: Output }
export type StageOperation =
  | { kind: 'save'; template: StageTemplate; previous?: StageTemplate; apply?: boolean; screen?: string }
  | { kind: 'delete'; template_id: string }
  | { kind: 'create'|'rename'; screen: string; name: string }
  | { kind: 'remove'; screen: string }
  | { kind: 'switch'; screen: string; value: boolean }
  | { kind: 'assign'; screen?: string; template_id: string }
  | { kind: 'preset'; screen: string; mode: StageMode; next_slide: boolean }
  | { kind: 'timer'; screen: string; timer_id: string | null; follow_audience: boolean }

export const frame = { width: 1920, height: 1080 }
export function stageUrl(screen?: string) {
  return '/display/stage' + (screen ? '?screen=' + screen : '')
}
