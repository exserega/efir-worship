import { uiText } from '../../i18n.ts'
import { SlideContent } from '../../display/SlideContent'
import { slideRatio } from '../editor/songObjects'
import { textsOf } from '../editor/songText'
import { labels, type Example, type Finding, type Kind, type Review } from './songCare'

function numbers(item: Finding) {
  return item.examples.map(e => e.number).join(', ')
}

export function summary(item: Finding) {
  if (item.kind === 'translation') return uiText("Перевод: нет на ") + numbers(item)
  return labels[item.kind] + ' ' + item.examples.length
}

function highlight(line: string, other: string, spaces: boolean) {
  const parts = (value: string) => spaces ? value.split(/(\S+)/) : Array.from(value)
  const compare = parts(other)
  return parts(line).map((part, i) => {
    const visible = part.replaceAll(' ', '·').replaceAll('\t', '⇥')
    return part === compare[i] ? visible : <mark key={i}>{visible}</mark>
  })
}

function Words({ before, after, number, spaces }: Example & { spaces: boolean }) {
  const next = textsOf(after!)
  return textsOf(before).map((text, block) => {
    const lines = next[block].split('\n')
    return text.split('\n').map((line, i) => line === lines[i] ? null :
      <div className="care-example" key={block + '/' + i}>
        <small>{uiText("Слайд ")}{number}{block > 0 && uiText(" · Текст ") + (block + 1)}</small>
        <div className="care-words">
          <span>{uiText("Было")}</span><div>{highlight(line, lines[i], spaces)}</div>
          <span>{uiText("Станет")}</span><div>{highlight(lines[i], line, spaces)}</div>
        </div>
      </div>)
  })
}

function Frames({ before, after, number, kind }: Example & { kind: Kind }) {
  const from = before.style!.composition!, to = after!.style!.composition!
  const fonts = [from.primary, ...from.additional].flatMap((box, i) => {
    const font = (i ? to.additional[i - 1] : to.primary).font
    return font === box.font ? [] : [box.font + ' → ' + font]
  })
  const detail = kind === 'fonts' ? fonts.join(', ') : from.primary.size !== to.primary.size
    ? +from.primary.size.toFixed(1) + ' → ' + +to.primary.size.toFixed(1) + ' px' : uiText("Вернуть текст в кадр")
  return <div className="care-example">
    <small>{uiText("Слайд ")}{number}: {detail}</small>
    <div className="care-frames">{[before, after!].map((slide, i) =>
      <div key={i}>{i ? uiText("Станет") : uiText("Было")}
        <div className="song-sample" style={{ aspectRatio:slideRatio(slide) }}>
          <SlideContent material={slide}/>
        </div>
      </div>)}</div>
  </div>
}

interface Props {
  row: Review
  busy: boolean
  enabled: boolean
  toggle: (row: Review, kind: Kind) => void
  open: (id: string) => void
}

export function CareDetails({ row, busy, enabled, toggle, open }: Props) {
  return <section className="care-details" aria-label={uiText("Замечания")} tabIndex={0}>
    <div className="care-heading">
      <h3>{row.title}</h3>
      <button className="button" disabled={busy || !enabled} onClick={() => open(row.deck.id)}>{uiText("Открыть в сетке")}</button>
    </div>
    {row.findings.map(item => <article key={item.kind} data-kind={item.kind}>
      {item.examples[0].after ? <>
        <label><input type="checkbox" checked={item.checked} disabled={busy}
          onChange={() => toggle(row, item.kind)}/>{item.title}</label>
        {item.examples.map(example => item.kind === 'spaces' || item.kind === 'letters'
          ? <Words key={example.number} {...example} spaces={item.kind === 'spaces'}/>
          : <Frames key={example.number} {...example} kind={item.kind}/>)}
      </> : <>
        <strong>{item.title}</strong>
        <div>{uiText("Номера слайдов · ")}{numbers(item)}</div>
      </>}
    </article>)}
  </section>
}
