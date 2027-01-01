import { uiText } from '../../i18n.ts'
import { writeRuns } from '../../display/textRuns'
import { fontFamily } from '../../display/fonts'
import type { SongLayout, TextBox } from '../../protocol'

// Измеряем в пикселях исходного кадра. Масштаб и размер окна оператора не входят в документ.
function textProbe(box: TextBox, text: string, auto: boolean) {
  const probe = document.createElement('div')
  probe.className = 'song-box'
  Object.assign(probe.style, {
    position: 'fixed', left: '0', top: '0', visibility: 'hidden', pointerEvents: 'none',
    width: auto ? 'max-content' : box.width + 'px',
    fontFamily: fontFamily(box.font), fontWeight: box.bold ? '700' : '400',
    textWrapStyle: box.balanced ? 'balance' : 'auto',
    fontStyle: box.italic ? 'italic' : 'normal',
    fontSize: box.size + 'px', letterSpacing: box.tracking + 'px',
    lineHeight: String(box.line_height), textTransform: box.caps ? 'uppercase' : 'none',
  })
  // Сохраняем высоту последней пустой строки при вводе Enter.
  const copy = document.createElement('span')
  writeRuns(copy, text, box)
  if (!text || text.endsWith('\n')) copy.append('\u200b')
  probe.append(copy)
  return probe
}

// Повторяем процентную ширину и единицы cqw из SongCanvas. Даже доля пикселя
// на границе слова может добавить перенос в карточке, которого нет в оригинале.
export function linePattern(layout: SongLayout, text: string, canvasWidth?: number) {
  const canvas = document.createElement('div')
  canvas.style.cssText = 'position:fixed;left:0;top:0;visibility:hidden;container-type:inline-size'
  canvas.style.width = (canvasWidth || layout.width) + 'px'
  const percent = (value: number) => 100 * value / layout.width
  // Все рамки одного слайда измеряем за один проход вёрстки. Строчный
  // контейнер объединяет фрагменты разных кеглей на одной базовой линии.
  const copies = [layout.primary, ...layout.additional].map((box, i) => {
    if (box.hidden) return uiText("скрыт")
    const value = i ? layout.additional[i - 1].text : text
    if (!value.trim()) return '0'
    const probe = textProbe(box, value, false)
    probe.style.position = 'absolute'
    probe.style.width = percent(box.width) + '%'
    probe.style.fontSize = percent(box.size) + 'cqw'
    probe.style.letterSpacing = percent(box.tracking) + 'cqw'
    const copy = probe.firstElementChild!
    const block = document.createElement('div')
    block.append(copy)
    probe.append(block)
    canvas.append(probe)
    return copy
  })
  document.body.append(canvas)
  try {
    return copies.map(copy => {
      if (typeof copy === 'string') return copy
      const range = document.createRange()
      range.selectNodeContents(copy)
      return new Set(Array.from(range.getClientRects(), rect => rect.top)).size
    }).join(' + ')
  } finally {
    canvas.remove()
  }
}

export function fitText<T extends TextBox>(box: T, text: string, limit: number): T {
  if (!box.sizing) return box
  const auto = box.sizing === 'auto'
  const probe = textProbe(box, text, auto)
  document.body.append(probe)
  try {
    const pad = Math.max(4, box.size * .08)
    const width = auto ? Math.min(limit, Math.max(text ? 36 : box.size * 1.5, Math.ceil(probe.getBoundingClientRect().width + pad))) : box.width
    probe.style.width = width + 'px'
    const measured = probe.getBoundingClientRect().height
    const extra = measured <= box.size * box.line_height + .5 ? Math.abs(box.effects?.curve ?? 0) * width / 600 : 0
    const height = Math.min(32768, Math.max(1, Math.ceil(measured + extra)))
    const anchorX = { left: 0, center: .5, right: 1 }[box.align]
    const anchorY = { top: 0, center: .5, bottom: 1 }[box.vertical]
    const x = box.x + (box.width - width) * anchorX
    const inside = box.x>=0 && box.x+box.width<=limit+1
    return { ...box, width, height,
      x:auto && inside ? Math.max(0,Math.min(x,limit-width)) : x,
      y: box.y + (box.height - height) * anchorY }
  } finally {
    probe.remove()
  }
}

export function resizeText<T extends TextBox>(box: T, rect: Pick<TextBox, 'x' | 'y' | 'width' | 'height'>,
  edge: string, text: string, limit: number): T {
  const next = { ...box, ...rect }
  if (edge === 'e' || edge === 'w') {
    return fitText({ ...next, sizing: 'wrap' }, text, limit)
  }
  // У свободной рамки сохраняется независимое изменение ширины и высоты.
  if (edge.length === 2 && box.sizing) {
    // Проекция на диагональ из неподвижного угла. При смене ведущей
    // оси кегль остаётся непрерывным даже у длинной однострочной рамки.
    const factor = (rect.width * box.width + rect.height * box.height) /
      (box.width ** 2 + box.height ** 2)
    const size = Math.min(1024, Math.max(1, box.size * factor))
    const width = Math.min(32768, Math.max(1, box.width * size / box.size))
    const ratio = size / box.size
    const runs = box.runs?.map(run => run.size ? { ...run, size: Math.min(1024, run.size * ratio) } : run)
    const scaled = fitText({ ...next, size, width, runs, tracking: box.tracking * ratio, sizing: 'wrap' }, text, limit)
    scaled.x = edge.includes('w') ? box.x + box.width - scaled.width : box.x
    scaled.y = edge.includes('n') ? box.y + box.height - scaled.height : box.y
    return scaled
  }
  return { ...next, sizing: undefined }
}
