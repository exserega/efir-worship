import { uiText } from '../../i18n.ts'
import { fontFamily } from '../../display/fonts'
import type { Slide, SongLayout, TextBox } from '../../protocol'
import { fitText } from '../editor/textFit'
import { outsideFrame, stack } from '../editor/songStack'
import { standard } from '../editor/songTemplate'
import { actualPair, defaultPair, withPair } from './types'
import type { LanguageSlide, Phrase, PhrasesV1 } from './types'

function template(slide?: Slide): SongLayout {
  const current = slide?.style?.composition
  if (current) {
    if (current.primary.hidden || current.additional.length > 1 ||
        current.additional.some(box => box.hidden || box.field))
      throw new Error(uiText("Проверьте скрытые и служебные блоки в редакторе слайдов."))
    return current
  }
  const height = slide?.style?.layout ? 720 : 1080
  const { primary, width } = standard(height, true)
  return { width, height, primary: { ...primary, caps: true, size: 88 }, additional: [] }
}

async function loadFonts(frames: SongLayout[], phrases: Phrase[]) {
  const fonts = frames.flatMap(layout =>
    [layout.primary, ...layout.additional].map(box =>
      (box.italic ? 'italic ' : '') + (box.bold ? 700 : 400) + ' ' + box.size + 'px ' + fontFamily(box.font)))
  const sample = phrases.flatMap(p => Object.values(p.texts)).join('')
  await Promise.all([...new Set(fonts)].map(font => document.fonts.load(font, sample).catch(() => [])))
}

// У каждой области свой стиль. Измеряем каждый текст в обеих областях один раз,
// без предположений о числе строк и о длине перевода.
function variants(phrase: Phrase, frame: SongLayout, oldText = '') {
  const { width, height } = frame
  const primary = frame.primary
  const lower = frame.additional[0]
  const secondary = lower ?? {
    ...primary, bold: false, caps: false, size: primary.size * .72, color: '#e1e7ee', runs: undefined,
  }
  const result: LanguageSlide['variants'] = {}
  const entries = Object.entries(phrase.texts)
  if (!phrase.texts[phrase.original]?.trim()) throw new Error(uiText("Заполните оригинал фразы."))
  if (entries.length > 10) throw new Error(uiText("У фразы может быть до 10 языков."))
  const measures = entries.map(([lang, text]) => {
    if (!text.trim() || text.length > 1600) throw new Error(uiText("Допустимо от 1 до 1600 символов на язык."))
    function measure(box: TextBox, before?: string) {
      const runs = before === text ? box.runs : undefined
      const limit = box.sizing === 'auto' ? width * .91 : width
      return fitText({ ...box, sizing: box.sizing ?? 'wrap', runs }, text, limit)
    }
    return { lang, text, top: measure(primary, oldText), bottom: measure(secondary, lower?.text) }
  })
  const reference = lower ? frame : {
    ...frame, primary: { ...primary, y: (height - primary.height) / 2 },
  }
  for (const a of measures) {
    for (const b of measures) {
      const paired = a !== b
      const key = paired ? a.lang + '-' + b.lang : a.lang
      const layout = {
        width, height, primary: a.top,
        additional: paired ? [{ ...b.bottom, text: b.text }] : [],
      }
      const composition = stack(layout, reference, lower ? undefined : 24)
      const second = composition.additional[0]
      if (outsideFrame(composition) || (second && composition.primary.y + composition.primary.height > second.y))
        throw new Error(uiText("Текст не помещается (") + key + uiText("). Разделите фразу на два кадра."))
      result[key] = { text: a.text, composition }
    }
  }
  return result
}

function checked<T>(index: number, build: () => T): T {
  try { return build() }
  catch (err) {
    throw new Error(uiText("Кадр ") + (index + 1) + ' · ' + (err instanceof Error ? err.message : uiText("Проверьте текст.")))
  }
}

export async function languageSlides(source: PhrasesV1, title: string, existing: (Slide | undefined)[] = [],
  pair = defaultPair(source.phrases)): Promise<Slide[]> {
  const { sourceHash, revision, phrases } = source
  if (!phrases.length || phrases.length > 300) throw new Error(uiText("Допустимо от 1 до 300 кадров."))
  const song = existing.find(s => s?.song_id)?.song_id ?? crypto.randomUUID()
  const frames = phrases.map((_, i) => checked(i, () => template(existing[i])))
  await loadFonts(frames, phrases)
  const groups = new Map<string, string>()
  return phrases.map((phrase, i) => checked(i, () => {
    const before = existing[i]
    const languages: LanguageSlide = {
      sourceHash, revision, phrase, source: phrase, pair, variants: variants(phrase, frames[i], before?.text),
    }
    const group = groups.get(phrase.id) ?? crypto.randomUUID()
    groups.set(phrase.id, group)
    const repeats = phrases.some((other, j) => j !== i && other.id === phrase.id)
    const slide: Slide = {
      id: crypto.randomUUID(), title: title.trim().slice(0, 100), kind: 'song', text: '', reference: '',
      song_id: song, reprise: repeats ? group : undefined,
      ...before, section: phrase.section, languages,
      style: before?.style ?? { theme: 'black', align: 'center', scale: 'normal' },
    }
    return withPair(slide, pair)
  }))
}

// Правка обычными инструментами не должна вернуть прежние слова при следующем ⇅.
// Изменённое вручную оформление становится шаблоном для этого кадра.
export async function refreshLanguages(slides: Slide[]): Promise<Slide[]> {
  const changes = slides.flatMap((slide, i) => {
    const data = slide.languages
    const key = data && actualPair(data, data.pair)
    if (!data || !key) return []
    const old = data.variants[key]
    const current = slide.style?.composition
    if (old.text === slide.text && JSON.stringify(current) === JSON.stringify(old.composition)) return []
    const [first, second] = key.split('-')
    if (slide.kind !== 'song' || !current || Boolean(second) !== Boolean(current.additional.length))
      throw new Error(uiText("Кадр ") + (i + 1) + uiText(" · Добавляйте и убирайте языки через «Языки песни»."))
    const texts = { ...data.phrase.texts, [first]: slide.text.trim() }
    if (second) texts[second] = current.additional[0].text.trim()
    const phrase = { ...data.phrase, texts }
    return [{ i, data, phrase, frame: checked(i, () => template(slide)) }]
  })
  if (!changes.length) return slides
  await loadFonts(changes.map(c => c.frame), changes.map(c => c.phrase))
  const result = [...slides]
  for (const { i, data, phrase, frame } of changes) {
    const options = checked(i, () => variants(phrase, frame, slides[i].text))
    result[i] = withPair({ ...slides[i], languages: { ...data, phrase, variants: options } }, data.pair)
  }
  return result
}
