import { useMemo } from 'react'
import type { Slide } from '../../protocol'
import type { VersionHistory } from '../../transport/versions'
import { SlideContent } from '../../display/SlideContent'
import { slideRatio } from '../editor/songObjects'
import { sameSlide } from '../editor/songStyles'

function difference(text: string, other?: string) {
  if (!other || text === other) return text
  const a = Array.from(text), b = Array.from(other)
  let first = 0, last = 0
  const length = Math.min(a.length, b.length)
  while (first < length && a[first] === b[first]) first++
  while (last < length - first && a[a.length - 1 - last] === b[b.length - 1 - last]) last++
  const end = a.length - last
  return <>{a.slice(0, first).join('')}<mark>{a.slice(first, end).join('')}</mark>{a.slice(end).join('')}</>
}

function Sample({ slide, other, index }: { slide?: Slide; other?: Slide; index: number }) {
  if (!slide) return <div className="version-missing">Нет слайда</div>
  const box = slide.style?.composition
  const ctrl = [slide.hotkey && 'Клавиша ' + slide.hotkey, slide.disabled && 'Отключён',
    slide.label, slide.actions && 'Есть действия', slide.reprise && 'Связанный повтор']
  return <div className="version-sample">
    <strong>№ {index + 1} · {slide.section}</strong>
    <div className="song-sample" style={{aspectRatio:slideRatio(slide)}}><SlideContent material={slide}/></div>
    {slide.title !== other?.title && slide.title !== slide.text && <small>{slide.title}</small>}
    <p>{difference(slide.text, other?.text)}</p>
    {box?.additional.map((item, i) => <p key={i}>
      {difference(item.text, other?.style?.composition?.additional[i]?.text)}
    </p>)}
    {slide.reference && <small>{slide.reference}</small>}
    {box && <small>{[box.primary, ...box.additional].map(b =>
      b.font + ' ' + +b.size.toFixed(1) + (b.hidden ? ' (скрыт)' : '')).join(' · ')}</small>}
    {ctrl.some(Boolean) && <small>{ctrl.filter(Boolean).join(' · ')}</small>}
  </div>
}

export function VersionComparison({ data, previous }: { data: VersionHistory; previous: boolean }) {
  const { slides, selected, versions } = data
  const at = versions.findIndex(v => v.number === selected)
  const version = versions[at]
  const before = previous ? versions[at + 1] : versions[0]
  const left = previous ? data.previous ?? [] : data.current
  const first = !before || (!previous && selected === versions[0].number)
  const rows = useMemo(() => {
    const from = new Map(left.map((s, i) => [s.id, i]))
    const to = new Map(slides.map((s, i) => [s.id, i]))
    return [...new Set([...to.keys(), ...from.keys()])].flatMap(id => {
      const i = from.get(id) ?? -1, j = to.get(id) ?? -1
      if (!first && i === j && sameSlide(left[i], slides[j])) return []
      return [<div className="version-row" key={id}>
        {!first && <Sample slide={left[i]} index={i} other={slides[j]}/>}
        <Sample slide={slides[j]} index={j} other={left[i]}/>
      </div>]
    })
  }, [left, slides, first])
  return <section className="version-pages" tabIndex={0} data-single={first} aria-label="Сравнение версий">
    <div className="version-columns">
      {!first && <div><strong>{previous ? 'До правки' : 'Текущая'} · № {before.number}</strong>
        <span>{before.title} · Слайдов {left.length}</span></div>}
      <div><strong>{first ? 'Слайды' : previous ? 'После правки' : 'Выбранная'} · № {selected}</strong>
        <span>{version.title} · Слайдов {slides.length}</span></div>
    </div>
    {rows.length ? rows : <p>{first ? 'В этой версии нет слайдов.' :
      before.title !== version.title ? 'Изменилось только название.' : 'Слайды и название совпадают.'}</p>}
  </section>
}
