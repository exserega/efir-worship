import { uiText } from '../i18n.ts'
import { frame } from './types'
import type { CanvasBlock, Source, StageBlock, StageTemplate } from './types'

export function block(source: Source, index = 0, changes: Partial<StageBlock> = {}): StageBlock {
  const offset = (index % 9) * 38
  return {
    id: crypto.randomUUID(), source, text: source === 'text' ? uiText("Надпись") : '',
    x: 320 + offset, y: 260 + offset, width: 920, height: 270,
    font: 'Montserrat', color: '#ffffff', size: 104, align: 'center', bold: true, ...changes,
  }
}

export function starter(name: string): StageTemplate {
  return { id: crypto.randomUUID(), name, background: '#080e16', blocks: [
    block('clock', 0, {x: 80, y: 42, width: 580, height: 100, size: 72, align: 'left', color: '#90daca'}),
    block('timer', 0, {x: 1260, y: 42, width: 580, height: 100, size: 80, align: 'right', color: '#f4ca81'}),
    block('current', 0, {x: 80, y: 194, width: 1760, height: 490, size: 106}),
    block('next', 0, {x: 80, y: 746, width: 1760, height: 272, size: 68, color: '#a0b8d6', bold: false}),
  ] }
}

export function clampBlock<T extends CanvasBlock>(value: T) {
  const width = Math.min(frame.width, Math.max(48, Math.round(value.width)))
  const height = Math.min(frame.height, Math.max(32, Math.round(value.height)))
  return { ...value, width, height, size: Math.max(12, Math.min(600, Math.round(value.size))),
    x: Math.min(frame.width - width, Math.max(0, Math.round(value.x))),
    y: Math.min(frame.height - height, Math.max(0, Math.round(value.y))) }
}

export function uniqueName(list: { name: string }[], base: string) {
  let name = base
  for (let i = 2; list.some(item => item.name === name); i++) name = base.slice(0, 73) + ' ' + i
  return name
}
