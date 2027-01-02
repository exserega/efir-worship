import { uiText } from '../../i18n.ts'
import type { Slide, TextBox } from '../../protocol'
import { fontName } from '../../display/fonts'
import { hasKazakh, lacksKazakh } from '../../display/kazakh'
import { splitSlide } from './songEdit'
import { editObject } from './songObjects'
import { editorFrame, fitPreset, outsideFrame, withBoxes } from './songStack'
import { textsOf, withTexts } from './songText'

export type IssueKind = 'sections' | 'spaces' | 'punctuation' | 'long' | 'fonts' | 'glyphs' | 'sizes' | 'overlap' | 'overflow'
export interface Issue {
  kind: IssueKind
  title: string
  detail: string
  slides: string[]
  fix: (slides: Slide[]) => Slide[]
}
type Read = (slide: Slide) => Slide

const longest = 4
const names: [string, RegExp][] = [
  [uiText("Куплет"), /^(?:куплет|verse|vers)$/], [uiText("Припев"), /^(?:припев|chorus|хорус|рефрен|refrain)$/],
  [uiText("Бридж"), /^(?:бридж|bridge|мост|мостик)$/], [uiText("Предприпев"), /^(?:предприпев|прехорус|pre ?chorus)$/],
  [uiText("Вступление"), /^(?:вступление|интро|intro)$/], [uiText("Концовка"), /^(?:концовка|окончание|финал|аутро|outro|ending)$/],
  [uiText("Проигрыш"), /^(?:проигрыш|инструментал|instrumental|interlude)$/], [uiText("Тег"), /^(?:тег|тэг|tag)$/],
  [uiText("Группа"), /^(?:группа|group)$/],
]

// Возвращаем общее название и исходное написание без номера.
export function sectionName(section: string) {
  const number = section.match(/\d+/)?.[0]
  const spelled = section.replace(/\d+/g, ' ').replace(/[^\p{L}]+/gu, ' ').trim()
  const base = names.find(([, pattern]) => pattern.test(spelled.toLowerCase()))?.[0]
  return base ? { base, spelled, name: base + (number ? ' ' + Number(number) : '') } : undefined
}

function mixedSections(song: Slide[]) {
  const known = song.flatMap(s => sectionName(s.section) ?? [])
  const spellings = new Map<string, Set<string>>()
  for (const { base, spelled } of known) spellings.set(base, (spellings.get(base) ?? new Set()).add(spelled))
  const latin = known.some(n => /[a-z]/i.test(n.spelled)), cyrillic = known.some(n => /[а-я]/i.test(n.spelled))
  return latin && cyrillic || [...spellings.values()].some(set => set.size > 1) ||
    known.some(n => n.spelled.length > 3 && n.spelled === n.spelled.toUpperCase())
}

export const tidySpaces = (text: string) => text.replace(/[ \t]+$|^[ \t]+/gm, '').replace(/[ \t]{2,}/g, ' ').replace(/[ \t]+(?=[,.!?;:])/g, '')
// Многоточие, вопрос и восклицание задают интонацию, поэтому остаются.
export const tidyEnds = (text: string) => text.replace(/(?<![.,;])[.,;][ \t]*$/gm, '')

function common<T>(values: T[]) {
  const counts = new Map<T, number>()
  for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1)
  return [...counts].sort((a, b) => b[1] - a[1])[0]?.[0]
}

function boxesOf(slide: Slide): TextBox[] {
  const layout = slide.style?.composition
  return layout ? [layout.primary, ...layout.additional] : []
}

// Движущийся текст специально выходит за кадр.
function crowded(slide: Slide, read: Read) {
  if (boxesOf(slide).some(b => b.entrance?.startsWith('ticker') || b.entrance === 'crawl' || b.entrance === 'credits')) return false
  const layout = read(slide).style?.composition
  return !!layout && outsideFrame(layout)
}

// Небольшое пересечение рамок бывает из-за запаса над строкой. Замечаем только закрытые строки.
function covered(slide: Slide, read: Read) {
  const boxes = boxesOf(read(slide)).filter(b => !b.hidden && !b.entrance?.startsWith('ticker'))
  return boxes.some((a, i) => boxes.slice(i + 1).some(b => {
    const width = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x)
    const height = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y)
    return width > 0 && height > Math.min(a.size, b.size) * .45
  }))
}

// Раздвигаем рамки сверху вниз, сохраняя порядок и привычный промежуток.
function spread(slide: Slide): Slide {
  const framed = editorFrame(slide)
  const layout = framed.style?.composition
  if (!layout) return slide
  const boxes = boxesOf(framed).slice()
  const order = boxes.map((_, i) => i).filter(i => !boxes[i].hidden).sort((a, b) => boxes[a].y - boxes[b].y)
  let bottom = -Infinity
  for (const i of order) {
    boxes[i] = { ...boxes[i], y: Math.max(boxes[i].y, bottom) }
    bottom = boxes[i].y + boxes[i].height + layout.height * .025
  }
  return fitInside({ ...framed, style: { ...framed.style!, composition: withBoxes(layout, boxes) } })
}

export function fitInside(slide: Slide): Slide {
  const layout = editorFrame(slide).style?.composition
  if (!layout) return slide
  const limit = layout.width * .92
  const boxes = [layout.primary, ...layout.additional]
  const visible = boxes.filter(b => !b.hidden)
  const top = Math.min(...visible.map(b => b.y)), bottom = Math.max(...visible.map(b => b.y + b.height))
  const wrapped = withBoxes(layout, boxes.map(box => {
    if (box.hidden) return box
    const width = Math.min(box.width, limit)
    return { ...box, sizing: 'wrap' as const, width, x: Math.max((layout.width - limit) / 2, Math.min(box.x, layout.width - (layout.width - limit) / 2 - width)) }
  }))
  const composition = fitPreset(slide, wrapped, (top + bottom) / 2 / layout.height)
  return composition ? { ...slide, style: { ...slide.style!, composition } } : slide
}

// Для проверки по одному слайду образец всё равно выбираем по всей песне.
export function songStandards(song: Slide[]) {
  const fonts = [0, 1].map(i => common(song.flatMap(s => boxesOf(s)[i]?.font ?? [])))
  const size = common(song.flatMap(s => boxesOf(s)[0] ? Math.round(boxesOf(s)[0].size) : []))
  return { fonts, size }
}

export function checkSong(deck: Slide[], read: Read, standards?: ReturnType<typeof songStandards>): Issue[] {
  // Слайд с авторами на экран не выходит, замечания к нему только мешают.
  const song = deck.filter(slide => !slide.disabled)
  const { fonts, size } = standards ?? songStandards(song)
  const issues: Issue[] = []
  function add(kind: IssueKind, title: string, detail: string, found: Slide[], fix: (slide: Slide) => Slide) {
    if (!found.length) return
    const targets = new Set(found.map(s => s.id))
    issues.push({ kind, title, detail, slides: [...targets], fix: slides => slides.map(s => targets.has(s.id) ? fix(s) : s) })
  }
  if (mixedSections(song)) {
    const other = song.filter(s => { const n = sectionName(s.section); return n && n.name !== s.section })
    add('sections', uiText("Разделы названы по-разному"), [...new Set(other.map(s => s.section))].slice(0, 4).join(', '), other,
      s => ({ ...s, section: sectionName(s.section)!.name }))
  }
  const wrong = (tidy: (text: string) => string) => song.filter(s => textsOf(s).some(text => tidy(text) !== text))
  // Пробел в конце строки на экране не виден. Убираем его попутно, отдельным замечанием не считаем.
  const spaced = song.filter(s => textsOf(s).some(text => /\S[ \t]{2,}\S|^[ \t]+\S|\S[ \t]+[,.!?;:]/m.test(text)))
  add('spaces', uiText("Лишние пробелы"), uiText("Двойные, перед запятой и в начале строк"), spaced, s => withTexts(s, tidySpaces))
  add('punctuation', uiText("Запятые и точки в конце строк"), uiText("На экране они отвлекают от пения"), wrong(tidyEnds), s => withTexts(s, tidyEnds))

  const long = song.filter(s => !s.languages && s.text.split('\n').length > longest)
  if (long.length) {
    issues.push({ kind: 'long', title: uiText("Длинные слайды"), detail: uiText("Больше ") + longest + uiText(" строк. Разделим пополам"), slides: long.map(s => s.id),
      fix: slides => {
        const ids = new Set(long.map(s => s.id))
        let next = slides
        for (let i = 0; i < next.length; i++) {
          while (ids.has(next[i].id) && next[i].text.split('\n').length > longest) {
            const pair = splitSlide(next, i)
            if (typeof pair === 'string') break
            // Второй половине тоже может понадобиться деление.
            ids.add(pair.active)
            next = pair.slides
          }
        }
        return next
      } })
  }
  const strange = song.filter(s => fonts.some((font, i) => { const box = boxesOf(s)[i]; return box && box.font !== font }))
  add('fonts', uiText("Разные шрифты"), uiText("Основной — ") + fonts[0], strange, s => fonts.reduce<Slide>((slide, font, i) =>
    boxesOf(slide)[i] && boxesOf(slide)[i].font !== font ? { ...slide, ...editObject(slide, i, { font }) } : slide, s))

  const unreadable = (s: Slide) => boxesOf(s).flatMap((box, i) =>
    lacksKazakh(fontName(box.font)) && hasKazakh(textsOf(s)[i] ?? '') ? i : [])
  add('glyphs', uiText("В шрифте нет казахских букв"), uiText("Они покажутся другим шрифтом. Заменим на Montserrat"),
    song.filter(s => unreadable(s).length), s => unreadable(s).reduce<Slide>((slide, i) =>
      ({ ...slide, ...editObject(slide, i, { font: 'Montserrat' }) }), s))

  const resize = (s: Slide) => ({ ...s, ...editObject(s, 0, { size }) })
  // Мельче набранный слайд оставляем, если общий размер на нём не помещается.
  const uneven = size ? song.filter(s => {
    const box = boxesOf(s)[0]
    return box && Math.abs(box.size - size) > size * .03 && !crowded(resize(s), editorFrame) && !covered(resize(s), editorFrame)
  }) : []
  add('sizes', uiText("Разный размер текста"), uiText("Основной — ") + size + ' px', uneven, resize)
  add('overlap', uiText("Тексты накладываются"), uiText("Раздвинем блоки по высоте"), song.filter(s => covered(s, read)), spread)
  add('overflow', uiText("Текст за краем экрана"), uiText("Уменьшим и вернём в кадр"), song.filter(s => crowded(s, read)), fitInside)
  return issues
}

// Каждое исправление меняет слова или рамки, поэтому следующую проверку строим заново.
export function fixSong(slides: Slide[], pick: (slides: Slide[]) => Slide[], kinds: IssueKind[]) {
  let next = slides
  for (const kind of kinds) {
    const issue = checkSong(pick(next), editorFrame).find(i => i.kind === kind)
    if (issue) next = issue.fix(next)
  }
  return next
}
