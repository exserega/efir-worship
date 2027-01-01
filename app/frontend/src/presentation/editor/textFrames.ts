import { uiText } from '../../i18n.ts'
import type { Slide, SongLayout, TextBox } from '../../protocol'
import { sliceRuns } from '../../display/textRuns'
import type { Point } from './gridDrop'
import { fitText } from './textFit'
import { makeRoom } from './frameTransfer'
import { appendObject } from './songObjects'

export function canvasPoint(target: HTMLElement, x: number, y: number): Point | undefined {
  const rect = target.closest('.studio-canvas')?.querySelector('.song-canvas')?.getBoundingClientRect()
  if (rect && x >= rect.left && y >= rect.top && x <= rect.right && y <= rect.bottom)
    return { x: (x - rect.left) / rect.width, y: (y - rect.top) / rect.height }
}

export function addAt(layout: SongLayout, point?: Point) {
  const next = appendObject(layout)
  const box = next.additional.at(-1)!
  if (point) {
    box.x = Math.max(0, Math.min(layout.width - box.width, point.x * layout.width - box.width / 2))
    box.y = Math.max(0, Math.min(layout.height - box.height, point.y * layout.height - box.height / 2))
  }
  return next
}

export function splitFrame(slide: Slide, index: number, offset?: number): { composition: SongLayout; text: string } | string {
  const layout = slide.style!.composition!
  const source = index ? layout.additional[index - 1] : layout.primary
  const text = index ? layout.additional[index - 1].text : slide.text
  if (source.pinned || layout.additional.length >= 20) return uiText("Проверьте закрепление и количество блоков")
  const middle = text.length / 2
  const space = [...text.matchAll(/\s+/g)].map(m => m.index!).sort((a, b) => Math.abs(a-middle) - Math.abs(b-middle))[0]
  const at = offset ?? (text.includes('\n') ? text.indexOf('\n') : space)
  if (at == null || at <= 0 || at >= text.length) return uiText("Поставьте курсор внутри текста для разделения")
  const first = text.slice(0, at).trimEnd(), second = text.slice(at).trimStart()
  if (!first || !second) return uiText("Поставьте курсор между словами для разделения")
  function part(value: string, start: number) {
    const runs = sliceRuns(source.runs, start, start + value.length)
    const box: TextBox = { ...source, runs: runs.length ? runs : undefined }
    return fitText(box, value, layout.width)
  }
  const top = { ...part(first, 0), y: source.y }
  const below = { ...part(second, text.length - second.length), text: second, y: source.y + top.height + 12 }
  if (top.height + below.height + 12 > layout.height) return uiText("Рамки не помещаются на слайде")
  const next = { ...layout, additional: [...layout.additional] }
  if (index) next.additional[index - 1] = { ...top, text: first }
  else next.primary = top
  const adjusted = makeRoom(next, below)
  if (!adjusted) return uiText("Нет места для второй рамки")
  adjusted.additional.splice(index, 0, below)
  return { composition: adjusted, text: index ? slide.text : first }
}
