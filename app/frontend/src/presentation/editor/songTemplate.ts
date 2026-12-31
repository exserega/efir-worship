import type { Slide, SlideStyle, SongLayout, TextBox } from '../../protocol'
import { fitText } from './textFit'

export interface Template {
  style: SlideStyle
  primary: TextBox
  second?: TextBox
  width: number
  height: number
}

const storage = 'efir.song-template.v1'

export function remembered(): Template | null {
  try {
    const preset = JSON.parse(localStorage.getItem(storage) ?? 'null')
    if (preset?.primary?.font && preset.style && preset.width && preset.height) return preset
  } catch { /* Хранилище недоступно в приватном режиме. */ }
  return null
}

export function remember(template: Template) {
  try {
    localStorage.setItem(storage, JSON.stringify(template))
    return true
  } catch { return false }
}

// В шаблон не попадают подписи и слова песни.
export function templateOf(slide: Slide, translation = 0): Template | undefined {
  const layout = slide.style?.composition
  if (slide.kind !== 'song' || !layout) return
  const { width, height, primary, additional } = layout
  const item = additional[translation]
  let second: TextBox | undefined
  if (item) {
    const { text: _, ...box } = item
    second = { ...box, runs: undefined, hidden: undefined, pinned: undefined }
  }
  return { width, height, primary: { ...primary, runs: undefined, pinned: undefined }, second, style: { ...slide.style!, composition: undefined, section_color: undefined } }
}

export function standard(height: number, paired: boolean): Template {
  const primary: TextBox = {
    x: 120, width: 1680, y: height * (paired ? .32 : .5) - 90, height: 180, font: 'Montserrat',
    size: 76, bold: true, color: '#ffffff', align: 'center', vertical: 'center', sizing: 'auto',
    caps: false, line_height: 1.16, tracking: 0,
  }
  const second: TextBox = { ...primary, size: 58, bold: false, color: '#dde7f6', y: height * .71 - 90 }
  return { width: 1920, height, primary, second, style: { theme: 'black', align: 'center', scale: 'normal' } }
}

export interface Piece {
  text: string
  translation: string
  section: string
}

export function compose(template: Template, piece: Piece, paired: boolean, source?: Slide, pair = 0) {
  const { width, height, style } = template
  let first = template.primary
  let second = template.second
  if (paired && !second) {
    first = { ...first, y: height * .32 - first.height / 2, vertical: 'center' }
    second = { ...first, y: height * .71 - first.height / 2, bold: false, size: first.size * .76 }
  }
  const primary = fitText(first, piece.text, width)
  const additional = [...(source?.style?.composition?.additional ?? [])]
  if (paired && second) {
    additional[pair] = { ...fitText(second, piece.translation, width), text: piece.translation }
  }
  const composition: SongLayout = { width, height, primary, additional }
  const slide: Slide = {
    id: source?.id ?? '', title: source?.title.trim() || piece.text.split('\n')[0].slice(0, 100),
    section: piece.section, text: piece.text, reference: source?.reference ?? '', kind: 'song',
    // Старые локальные шаблоны могли содержать цвет раздела.
    style: { ...style, composition, section_color: undefined },
  }
  return slide
}
