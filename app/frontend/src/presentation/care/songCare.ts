import { uiText } from '../../i18n.ts'
import type { Slide } from '../../protocol'
import { checkSong, songStandards, type Issue } from '../editor/songCheck'
import { songOf } from '../editor/songEdit'
import { editObject } from '../editor/songObjects'
import { editorFrame, outsideFrame } from '../editor/songStack'
import { textsOf, withTexts } from '../editor/songText'
import type { CareSong, SongEdit } from '../libraryProtocol'

export const labels = {
  spaces: uiText("Пробелы"), letters: uiText("Буквы"), fonts: uiText("Шрифт"), sizes: uiText("Размер"), overflow: uiText("За краем"),
  translation: uiText("Перевод"), agape: 'Agape', manual: uiText("Вручную"),
}
export type Kind = keyof typeof labels
export interface Example { number: number; before: Slide; after?: Slide }
export interface Finding { kind: Kind; title: string; examples: Example[]; checked: boolean }
export interface Group {
  key: string
  title: string
  deck: CareSong
  numbers: number[]
}
export interface Review extends Group {
  findings: Finding[]
  changes: Map<number, Slide>
}

// Латинская i в казахском слове — это «і».
const doubles: Record<string, string> = {
  a:uiText("а"), c:uiText("с"), e:'е', i:'і', o:uiText("о"), p:uiText("р"), x:uiText("х"), y:uiText("у"),
  A:uiText("А"), B:uiText("В"), C:uiText("С"), E:uiText("Е"), H:uiText("Н"), I:'І', K:uiText("К"), M:uiText("М"), O:uiText("О"), P:uiText("Р"), T:uiText("Т"), X:uiText("Х"), Y:uiText("У"),
}
const twins = new Set(Object.values(doubles))
// Буква, которую с латинской не спутать. Строка с ней точно набрана кириллицей.
const own = (text: string) => (text.match(/\p{Script=Cyrillic}/gu) ?? []).some(c => !twins.has(c))

function correctLine(line: string) {
  if (!own(line)) return line
  return line.replace(/[\p{L}\p{M}]+/gu, word => {
    if (!/\p{Script=Cyrillic}/u.test(word)) return word
    const latin = word.match(/\p{Script=Latin}/gu)
    if (!latin?.every(c => doubles[c])) return word
    return word.replace(/[a-z]/gi, c => doubles[c])
  })
}
export const correctLetters = (text: string) => text.split('\n').map(correctLine).join('\n')

function hasTranslation(slide: Slide) {
  const phrase = slide.languages?.phrase
  if (phrase && Object.entries(phrase.texts).some(([code, text]) => code !== phrase.original && text.trim())) return true
  return slide.style?.composition?.additional.some(b => !b.hidden && !b.field && b.text.trim())
}

// Замена нескольких букв одним вызовом withTexts может растянуть начертание
// первой буквы на весь изменённый диапазон. Сохраняем границы каждого слова.
function keepRuns(before: Slide, after: Slide) {
  const frame = before.style?.composition
  if (!frame) return after
  const from = textsOf(before), to = textsOf(after)
  let result = after
  for (const [i, box] of [frame.primary, ...frame.additional].entries()) {
    if (!box.runs?.length || from[i] === to[i]) continue
    if (from[i].length === to[i].length) {
      result = { ...result, ...editObject(result, i, { runs:box.runs }) }
      continue
    }
    const offsets = [0]
    let dest = 0
    for (let j = 0; j < from[i].length; j++) {
      if (from[i][j] === to[i][dest] ||
          (from[i][j] === '\t' && to[i][dest] === ' ')) dest++
      offsets.push(dest)
    }
    const runs = box.runs.map(run => ({ ...run, start: offsets[run.start], end: offsets[run.end] ?? dest }))
      .filter(run => run.start < run.end)
    result = { ...result, ...editObject(result, i, { runs }) }
  }
  return result
}

export function groups(deck: CareSong): Group[] {
  const positions = new Map(deck.slides.map((s, i) => [s, i + 1]))
  const seen = new Set<Slide>()
  const result: Group[] = []
  for (const slide of deck.slides) {
    if (slide.kind !== 'song' || seen.has(slide)) continue
    const song = songOf(deck.slides, slide)
    song.forEach(s => seen.add(s))
    const numbers = song.map(s => positions.get(s)!)
    result.push({ deck, numbers, title: deck.title, key: deck.id + '/' + numbers[0] })
  }
  if (result.length < 2) return result
  for (const group of result) {
    const first = deck.slides[group.numbers[0] - 1]
    group.title += ' · ' + first.title + ' (№ ' + group.numbers[0] + ')'
  }
  return result
}

const order = ['spaces', 'letters', 'fonts', 'sizes', 'overflow'] as const
const defaults = new Set<Kind>(['spaces', 'letters'])

function letterIssue(slide: Slide) {
  if (textsOf(slide).some(text => correctLetters(text) !== text)) {
    return { title: uiText("Латинские буквы в кириллических словах"),
      fix: (slides: Slide[]) => slides.map(s => withTexts(s, correctLetters)) }
  }
}

// До последней операции меняются только слова и отклонения от образца.
// Преобладающие размер и шрифт при этом остаются прежними.
export function* inspect(group: Group, selected = defaults): Generator<void, Review> {
  const song = group.numbers.map(n => group.deck.slides[n - 1])
  const standards = songStandards(song)
  const measured = new WeakMap<Slide, Slide>()
  function read(slide: Slide) {
    const frame = measured.get(slide) ?? editorFrame(slide)
    measured.set(slide, frame)
    return frame
  }
  const changes = new Map<number, Slide>()
  const findings = new Map<Kind, Finding>()
  function add(kind: Kind, title: string, example: Example) {
    const item = findings.get(kind) ?? { kind, title, examples: [] as Example[], checked: selected.has(kind) }
    item.examples.push(example)
    findings.set(kind, item)
  }
  const words = song.filter(s => s.text.trim())
  const missing = words.filter(s => !hasTranslation(s))
  if (missing.length < words.length / 2) {
    for (const before of missing) add('translation', uiText("Нет второго текста"), {
      before, number: group.numbers[song.indexOf(before)],
    })
  }
  for (const [i, original] of song.entries()) {
    const number = group.numbers[i]
    let slide = original
    let issues: Issue[] | undefined
    for (const kind of order) {
      issues ??= checkSong([slide], read, standards)
      const issue = kind === 'letters' ? letterIssue(slide) : issues.find(v => v.kind === kind)
      if (!issue) continue
      if (slide.languages) {
        add('agape', uiText("Слова ведутся в Agape"), { number, before: slide })
        break
      }
      let after = issue.fix([slide])[0]
      if (kind === 'spaces' || kind === 'letters') after = keepRuns(slide, after)
      const layout = read(after).style?.composition
      if (after === slide || (layout && outsideFrame(layout))) {
        if (kind === 'overflow') add('manual', uiText("Текст за краем экрана. Впишите его вручную"), { number, before: slide })
        continue
      }
      add(kind, issue.title, { number, before: slide, after })
      if (selected.has(kind)) {
        slide = after
        issues = undefined
      }
      yield
    }
    if (slide !== original) changes.set(number, slide)
    yield
  }
  const kinds = Object.keys(labels) as Kind[]
  return { ...group, changes, findings: kinds.flatMap(kind => findings.get(kind) ?? []) }
}

export function batch(rows: Review[]): SongEdit[] {
  const edits = new Map<string, SongEdit>()
  for (const { deck, changes } of rows) {
    if (!changes.size) continue
    if (edits.size === 50 && !edits.has(deck.id)) break
    const edit = edits.get(deck.id) ?? { presentation_id: deck.id, before: deck.slides, slides: deck.slides.slice() }
    for (const [n, slide] of changes) edit.slides[n - 1] = slide
    edits.set(deck.id, edit)
  }
  return [...edits.values()]
}
