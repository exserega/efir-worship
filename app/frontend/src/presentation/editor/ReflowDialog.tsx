import { numberLabel, uiText } from '../../i18n.ts'
import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Scissors, X } from 'lucide-react'
import { SlideContent } from '../../display/SlideContent'
import type { Slide } from '../../protocol'
import { removesSlides, useProtected } from '../serviceGuard'
import { slideRatio } from './songObjects'
import { reflowSong, songBounds } from './reflowSong'
import { defaultSongLines } from './songBreaks'
import { useOverflow } from './useOverflow'

function Sample({ slide, number }: { slide: Slide; number: number }) {
  const ref = useRef<HTMLDivElement>(null)
  const warning = useOverflow(ref, slide, 100)
  return <div className="song-card">
    <div className="song-caption"><span>{number}</span><strong>{slide.section}</strong></div>
    <div className="song-sample" style={{ aspectRatio: slideRatio(slide) }} ref={ref}>
      <SlideContent material={slide}/>
    </div>
    {warning && <small className="song-warning">{warning}</small>}
  </div>
}

export function ReflowDialog({ slides, index, close, apply }: {
  slides: Slide[]
  index: number
  close: () => void
  apply: (next: Slide[], id: string) => void
}) {
  const modal = useRef<HTMLDialogElement>(null)
  const locked = useProtected()
  const bounds = songBounds(slides, index)
  const [first, from] = useState(bounds.first)
  const [last, to] = useState(bounds.last)
  const [count, choose] = useState<number>(defaultSongLines)
  const [paired, pair] = useState(true)
  const { result, protectedAt } = useMemo(() => reflowSong(slides, first, last, count, paired),
    [slides, first, last, count, paired])
  const length = last - first + 1
  const unchanged = result.length === length && result.every((s, i) => s === slides[first + i])
  const tooMany = slides.length - length + result.length > 300
  const tooLong = result.some(s => s.text.length > 1600 || s.style?.composition?.additional.some(b => b.text.length > 1600))
  const error = slides.slice(first,last+1).some(s=>s.languages)
    ? uiText("Для общего разделения фраз откройте «Языки песни» над слайдами.")
    : locked && removesSlides(slides.slice(first, last + 1), result)
    ? uiText("Разбивка удалит слайды. Сначала выключите режим служения.")
    : tooMany ? uiText("В презентации получится больше 300 слайдов") : tooLong ? uiText("В кадре больше 1600 символов") :
    protectedAt.length === length ? uiText("Нет слайдов с однозначной разбивкой") : ''
  useLayoutEffect(() => {
    const node = modal.current!
    node.showModal()
    return () => node.close()
  }, [])
  function options(min: number, max: number) {
    return slides.slice(min, max + 1).map((s, i) =>
      <option key={s.id} value={min + i}>{min + i + 1} · {s.section} · {s.text.slice(0, 38)}</option>)
  }

  return <dialog ref={modal} className="song-dialog reflow-dialog" aria-label={uiText("Переразбить песню")}
    onCancel={e => { e.stopPropagation(); e.preventDefault(); close() }}>
    <header><Scissors size={18}/><h2>{uiText("Переразбить песню")}</h2>
      <button className="icon-button" aria-label={uiText("Закрыть разбивку")} onClick={close}><X size={16}/></button>
    </header>
    <div className="song-body">
      <div className="song-inputs">
        <div className="song-row"><strong>{uiText("Строк на слайде")}</strong>
          <div className="song-count">{[1, 2, 3, 4].map(n =>
            <button key={n} aria-pressed={n === count} onClick={() => choose(n)}>{n}</button>)}</div>
        </div>
        <label>{uiText("Со слайда")}<select value={first} onChange={e => from(+e.target.value)}>{options(bounds.first, last)}</select></label>
        <label>{uiText("По слайд включительно")}<select value={last} onChange={e => to(+e.target.value)}>{options(first, bounds.last)}</select></label>
        {!slides[index].song_id && <p>{uiText("В старом импорте нет границ песни. Проверьте диапазон соседних песенных слайдов.")}</p>}
        {slides.slice(first, last + 1).some(s => s.style?.composition?.additional.length) &&
          <label className="song-existing"><input type="checkbox" checked={paired} onChange={e => pair(e.target.checked)}/>
            {uiText("Второй блок — построчный перевод")}</label>}
        <p>{uiText("Каждый раздел и смена оформления начинают новый кадр. Связанные повторы сохраняют связь при одинаковой разбивке.")}</p>
        {!!protectedAt.length && <p role="status">{uiText('Без изменений — ') + numberLabel}{protectedAt.join(', ')}{uiText(". Проверьте пустые строки, блоки, перевод и повторы вне диапазона.")}</p>}
      </div>
      <div className="song-results"><strong>{uiText("Предпросмотр · ")}{result.length}</strong>
        <div className="reflow-preview">{result.slice(0, 300).map((s, i) => <Sample key={i} slide={s} number={first + i + 1}/>)}</div>
      </div>
    </div>
    <footer><span role={error ? 'alert' : 'status'}>{error || (unchanged ? uiText("Разбивка уже совпадает") : uiText("Слайдов в диапазоне · ") + length + ' → ' + result.length)}</span>
      <button className="button" onClick={close}>{uiText("Отмена")}</button>
      <button className="button primary" disabled={!!error || unchanged}
        onClick={() => apply([...slides.slice(0, first), ...result, ...slides.slice(last + 1)], result[0].id)}>{uiText("В черновик")}</button></footer>
  </dialog>
}
