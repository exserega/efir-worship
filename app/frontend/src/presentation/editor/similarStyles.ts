import type { Slide, SongLayout, TextBox } from '../../protocol'
import { songBounds } from './reflowSong'
import { editorFrame, outsideFrame, stack, withBoxes } from './songStack'
import { boxes, increasesOverlap, sameSlide } from './songStyles'
import { fitText, linePattern } from './textFit'

// Во время движения рамок положение меняется на каждом событии, переносы строк остаются прежними.
export function patternReader() {
  const cache = new WeakMap<Slide, { frame: Slide; pattern?: string; width?: number }>()
  function read(slide: Slide): { frame: Slide; pattern?: string; width?: number } {
    const cached = cache.get(slide)
    if (cached) return cached
    const frame = editorFrame(slide)
    const entry = { frame }
    cache.set(slide, entry)
    cache.set(frame, entry)
    return entry
  }
  function pattern(slide: Slide, width?: number) {
    const entry = read(slide)
    if (entry.pattern === undefined || entry.width !== width) {
      const layout = entry.frame.style?.composition
      entry.pattern = layout ? linePattern(layout, entry.frame.text, width) : ''
      entry.width = width
    }
    return entry.pattern
  }
  function remember(before: Slide, after: Slide) {
    cache.set(after, { ...read(before), frame: after })
  }
  return { read, pattern, remember }
}

export function similarGroup(slides: Slide[], current: Slide, separate: Set<string>,
  reader: ReturnType<typeof patternReader>, width: (id: string) => number | undefined) {
  const peers = new Map<string, Slide>()
  const shape = current.style?.composition
  if (current.kind !== 'song' || !shape) return { peers, pattern: '' }
  const pattern = reader.pattern(current, width(current.id))
  const { first, last } = songBounds(slides, slides.indexOf(current))
  for (const [i, s] of slides.entries()) {
    if (s === current || separate.has(s.id) || s.kind !== 'song' || s.song_id !== current.song_id) continue
    if (!s.song_id && (i < first || i > last)) continue
    const layout = s.style?.composition
    if (!layout || shape.width !== layout.width || shape.height !== layout.height) continue
    if (layout.primary.pinned || layout.additional.some(b => b.pinned)) continue
    if (reader.pattern(s, width(s.id)) === pattern) peers.set(s.id, reader.read(s).frame)
  }
  return { peers, pattern }
}

const keys = ['font', 'size', 'color', 'bold', 'caps', 'italic', 'underline', 'strike', 'opacity',
  'align', 'vertical', 'line_height', 'tracking', 'entrance', 'effects', 'line_accent', 'rotation',
  'motion_seconds', 'motion_loop', 'perspective_angle'] as const

function difference(before: TextBox, after: TextBox) {
  const patch: Partial<TextBox> = {}
  for (const key of keys) {
    if (before[key] !== after[key]) Object.assign(patch, { [key]: after[key] })
  }
  const style = Object.keys(patch).length > 0
  // Выделение фрагмента может изменить высоту рамки, но фрагменты принадлежат своему тексту.
  if (!style && before.runs !== after.runs) return
  const resize = before.sizing !== after.sizing || before.width !== after.width || before.height !== after.height
  const x = before.x !== after.x
  const y = before.y !== after.y
  if (!style && !resize && !x && !y) return
  return { patch, resize, x, y }
}

export function styleDelta(before: Slide, after: Slide, action?: string | object) {
  const start = before.style?.composition
  const end = after.style?.composition
  if (!start || !end || before.text !== after.text || start.additional.length !== end.additional.length ||
      start.additional.some((b, i) => b.text !== end.additional[i].text)) return
  const from = boxes(start)
  const sample = boxes(end)
  const changes = sample.map((box, i) => {
    if (action === 'grid-center' || action === 'grid-gap') {
      return { patch: {}, resize: false, x: action === 'grid-center', y: true }
    }
    return difference(from[i], box)
  })
  if (!changes.some(Boolean)) return
  const group = action === 'grid-center' || action === 'grid-gap' || changes.filter(d => d?.y).length > 1
  const measure = changes.some(d => d && (d.resize || Object.keys(d.patch).length))
  function apply(target: Slide, reference: SongLayout) {
    const layout = target.style!.composition!
    const result = boxes(layout).map((box, i) => {
      const change = changes[i]
      if (!change || box.hidden) return box
      const model = sample[i]
      const next = { ...box, ...change.patch }
      if (change.resize && (model.sizing !== from[i].sizing || !model.sizing || model.sizing === 'wrap')) {
        next.sizing = model.sizing
        next.width = model.width
        next.height = model.height
      }
      const text = i ? layout.additional[i - 1].text : target.text
      const fitted = measure ? fitText(next, text, layout.width) : next
      if (change.x || change.resize) {
        fitted.x = model.x + (model.width - fitted.width) * { left: 0, center: .5, right: 1 }[model.align]
      }
      if (change.y || change.resize) {
        fitted.y = model.y + (model.height - fitted.height) * { top: 0, center: .5, bottom: 1 }[model.vertical]
      }
      return fitted
    })
    const adjusted = withBoxes(layout, result)
    const composition = group ? stack(adjusted, reference) : adjusted
    if (outsideFrame(composition) || increasesOverlap(layout, composition)) return
    const slide = { ...target, style: { ...target.style!, composition } }
    return sameSlide(slide, target) ? target : slide
  }
  return { measure, apply: (slide: Slide) => apply(slide, end) }
}
