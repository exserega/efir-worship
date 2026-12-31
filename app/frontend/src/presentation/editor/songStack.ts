import type { Slide, SongLayout, TextBox } from '../../protocol'
import { fitText } from './textFit'

const parts = (layout: SongLayout) => [layout.primary, ...layout.additional]
const visible = (layout: SongLayout) => parts(layout).filter(b => !b.hidden).sort((a, b) => a.y - b.y)

export function withBoxes(layout: SongLayout, boxes: TextBox[]): SongLayout {
  return { ...layout, primary: boxes[0], additional: layout.additional.map((box, i) =>
    ({ ...boxes[i + 1], text: box.text, field: box.field })) }
}

// Только явно заданная ширина ограничивает набор. В старых шаблонах wrap
// использовали и для почти полноэкранной области с произвольной высотой.
function fitSongBox(box: TextBox, text: string, layout: SongLayout) {
  if (box.hidden) return box
  const { width, height } = layout
  // Старый каталог без макета получает такую рамку при чтении (supply_song_block).
  const catalog = width === 1920 && height === 1080 && box.x === 96 && box.width === 1728 &&
    box.size === 76 && box.line_height === 1.16 && box.font === 'Montserrat' &&
    box.height === 89 * text.split('\n').length && box.y === (height - box.height) / 2
  const manual = box.sizing === 'wrap' && !catalog
  let fitted = fitText({ ...box, sizing: manual ? 'wrap' : 'auto' }, text, width)
  if (!box.sizing && fitted.width>box.width && box.x>=0 && box.x+box.width<=width) {
    fitted = fitText({ ...box,sizing:'wrap' },text,width)
  }
  if (manual && box.width >= width * .8 && box.height !== fitted.height) {
    const tight = fitText({ ...box, sizing: 'auto' }, text, width)
    if (tight.width < box.width) fitted = tight
  }
  if (box.sizing === fitted.sizing && box.width === fitted.width && box.height === fitted.height) return box
  if (box.y >= 0 && box.y + box.height <= height && fitted.height <= height) {
    fitted.y = Math.max(0, Math.min(fitted.y, height - fitted.height))
  }
  return fitted
}

export function editorFrame(slide: Slide): Slide {
  const layout = slide.style?.composition
  if (!layout || slide.kind !== 'song') return slide
  const items = parts(layout)
  const measured = items.map((box, i) =>
    fitSongBox(box, i ? layout.additional[i - 1].text : slide.text, layout))
  if (measured.every((box, i) => box === items[i])) return slide
  const composition = withBoxes(layout, measured)
  return { ...slide, style: { ...slide.style!, composition } }
}

export function intervals(boxes: TextBox[]) {
  return boxes.slice(1).map((box, i) => box.y - boxes[i].y - boxes[i].height)
}

// Сохраняем опорную точку всей стопки, а не нижнюю кромку каждой рамки.
// Порядок задаёт образец до изменения высот. У крайнего края сдвигаем группу целиком.
export function stack(layout: SongLayout, reference: SongLayout, uniform?: number) {
  const source = visible(reference)
  const items = parts(layout)
  const original = parts(reference)
  const ids = items.flatMap((box, i) => box.hidden ? [] : [i])
    .sort((a, b) => {
      if (original[a] && original[b]) return original[a].y - original[b].y
      // Дополнительный перевод идёт после всех блоков образца.
      return a - b
    })
  if (!source.length || !ids.length || ids.some(i => items[i].pinned)) return layout
  const gaps = intervals(source)
  const fallback = Math.max(0, gaps.at(-1) ?? 24)
  const spaces = ids.slice(1).map((_, i) => uniform ?? Math.max(0, gaps[i] ?? fallback))
  const height = ids.reduce((sum, i) => sum + items[i].height, 0) + spaces.reduce((a,b) => a + b, 0)
  const center = (source[0].y + Math.max(...source.map(b => b.y + b.height))) / 2
  let y = Math.max(0, Math.min(layout.height - height, center - height / 2))
  ids.forEach((id, i) => {
    items[id] = { ...items[id], y }
    y += items[id].height + (spaces[i] ?? 0)
  })
  return withBoxes(layout, items)
}

export function adaptLayout(slide: Slide, layout: SongLayout, source: SongLayout) {
  const match = parts(source)
  const items = parts(layout).map((box, i) => {
    if (box.hidden || box.pinned) return box
    const text = i ? layout.additional[i - 1].text : slide.text
    const fitted = fitText({ ...box, sizing: box.sizing === 'wrap' ? 'wrap' : 'auto' }, text, layout.width)
    const anchor = match[i] ?? source.primary
    const factor = { left: 0, center: .5, right: 1 }[anchor.align]
    const x = anchor.x + (anchor.width - fitted.width) * factor
    return { ...fitted, x: Math.max(0, Math.min(x, layout.width - fitted.width)) }
  })
  return stack(withBoxes(layout, items), source)
}

// Старые слайды и ручные рамки могут остаться с высотой от другого текста.
// Не сужаем заданную область. Увеличиваем только там, где текст не помещается.
export function fitThemeText(slide:Slide, layout:SongLayout) {
  const boxes = visible(layout)
  const linear = slide.kind==='song' && !layout.additional.some(b => b.field) && intervals(boxes).every(g => g>=0)
  if (linear && boxes.every(b => b.sizing)) return adaptLayout(slide,layout,layout)
  const source = parts(layout)
  const fitted = source.map((b,i) => {
    if (b.hidden) return b
    const text = i ? layout.additional[i-1].text : slide.text
    const next = fitText({ ...b,sizing:'wrap' },text,layout.width)
    return next.height>b.height ? { ...b,y:next.y,height:next.height } : b
  })
  const result = withBoxes(layout,fitted)
  return linear && fitted.some((b,i) => b.height!==source[i].height) ? stack(result,layout) : result
}

// Для готовых тем привязываем уже измеренную группу. Одна и четыре строки
// начинаются на одной высоте. Обычные ручные макеты сохраняют свою геометрию.
export function fitPreset(slide:Slide, layout:SongLayout, anchor:number) {
  const margin = layout.height * .075
  const available = layout.height - 2*margin
  let source = layout
  for (let pass = 0; ; pass++) {
    const fitted = fitThemeText(slide,source)
    const boxes = visible(fitted)
    if (!boxes.length || boxes.some(b => b.pinned)) return fitted
    const top = boxes[0].y
    const height = Math.max(...boxes.map(b => b.y+b.height)) - top
    if (height <= available) {
      const start = Math.max(margin, Math.min(layout.height-margin-height, layout.height*anchor-height/2))
      return withBoxes(fitted,parts(fitted).map(b => b.hidden ? b : { ...b,y:b.y-top+start }))
    }
    // Уменьшаем оба языка вместе только при переполнении по высоте.
    // Если даже минимальный размер не подходит, галерея предупредит о пропуске.
    if (pass >= 6) return
    const ratio = Math.max(.75, Math.min(.96,available/height))
    source = withBoxes(source,parts(source).map(b => ({ ...b,size:b.size*ratio })))
  }
}

export function retainSpacing(before: SongLayout, after: SongLayout) {
  const boxes = visible(before)
  if (!boxes.length || boxes.some(b => !b.sizing || b.pinned) || intervals(boxes).some(g => g < 0)) return after
  const prev = parts(before)
  if (parts(after).every((b, i) => b.height === prev[i].height)) return after
  return stack(after, before)
}

export function outsideFrame(layout: SongLayout) {
  return visible(layout).some(b => b.y < -1 || b.x < -1 ||
    b.y + b.height > layout.height + 1 || b.x + b.width > layout.width + 1)
}
