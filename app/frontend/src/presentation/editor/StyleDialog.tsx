import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { SlideContent } from '../../display/SlideContent'
import type { Slide, SongLayout } from '../../protocol'
import { editorFrame, outsideFrame } from './songStack'
import { slideRatio } from './songObjects'
import { increasesOverlap, styleSlide, type Changes } from './songStyles'
import { linePattern } from './textFit'

interface Props {
  width: (id: string) => number | undefined
  separate: Set<string>
  marked: Set<string>
  slides: Slide[]
  selected: string
  layout: SongLayout
  index: number
  close: () => void
  apply: (batch: Changes) => void
}

export function StyleDialog({ width, separate, marked, slides, selected, layout, index, close, apply }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  // Фиксируем состав предпросмотра. Если другой оператор изменит слайды, сохранение проверит их версии.
  const [size] = useState(() => width)
  const [pattern] = useState(() => linePattern(layout, slides.find(s => s.id === selected)!.text, size(selected)))
  const [similar, setSimilar] = useState(false)
  const [candidates] = useState(() => {
    const song = slides.find(s => s.id === selected)?.song_id
    return slides.flatMap((slide, i) => {
      if (slide.id === selected || slide.kind !== 'song' || slide.song_id !== song || (marked.size && !marked.has(slide.id))) return []
      const frame = editorFrame(slide)
      const layout = frame.style?.composition
      return [{ slide, frame, number: i + 1, lines: layout && linePattern(layout, frame.text, size(slide.id)) }]
    })
  })
  const matches = useMemo(() => candidates.filter(item => item.lines === pattern), [candidates, pattern])
  const targets = similar ? matches : candidates
  const [mode, setMode] = useState<'matching' | 'selected' | 'all'>('matching')
  const [adaptive, setAdaptive] = useState(true)
  const [position, setPosition] = useState(true)
  const [formatting, setFormatting] = useState(true)
  const [allowed, allow] = useState(new Set<string>())
  const [excluded, exclude] = useState(() => new Set([...separate].filter(id => !marked.has(id))))
  useLayoutEffect(() => {
    const node = dialog.current!
    node.showModal()
    return () => node.close()
  }, [])
  const auto = adaptive && position && mode !== 'selected'
  const previews = useMemo(() => targets.map(item => {
    const frame = auto ? item.frame : item.slide
    const preview = styleSlide(frame, layout, mode === 'selected' ? index : mode, position, formatting, auto)
    const result = preview?.style?.composition
    const outside = result && outsideFrame(result)
    const overlap = result && increasesOverlap(frame.style!.composition!, result)
    const after = result && linePattern(result, item.slide.text, size(item.slide.id))
    return { ...item, preview, overlap, outside, after }
  }), [targets, layout, mode, index, position, formatting, auto, size])
  const compatible = previews.filter(item => item.preview)
  const safe = compatible.filter(item => !item.overlap && !item.outside)
  const batch: Changes = new Map()
  for (const { slide, preview, overlap, outside } of previews) {
    if (preview && !outside && !excluded.has(slide.id) && (!overlap || allowed.has(slide.id))) batch.set(slide.id, { before: slide, after: preview })
  }
  return <dialog ref={dialog} className="style-dialog" aria-label="Оформление песни"
    onKeyDown={event => {
      event.stopPropagation()
      if ((event.ctrlKey || event.metaKey) && event.code === 'KeyS') event.preventDefault()
    }} onCancel={event => { event.preventDefault(); event.stopPropagation(); close() }}>
    <header><h3>Оформление песни</h3><span>Образец №{slides.findIndex(s => s.id === selected) + 1} · Предпросмотр</span></header>
    <div className="style-scope" role="group" aria-label="Какие слайды оформить">
      <button className="button" type="button" aria-pressed={!similar} onClick={() => setSimilar(false)}>
        {marked.size ? 'Выбранные' : 'Вся песня'} · {candidates.length}
      </button>
      <button className="button" type="button" aria-pressed={similar} onClick={() => setSimilar(true)}
        title="Столько же строк в каждом блоке по порядку">
        К подобным · {matches.length}
      </button>
      <span>Строк по блокам у образца <b>{pattern}</b></span>
    </div>
    <div className="style-options">
      <select aria-label="Какие блоки оформить" value={mode} onChange={e => { setMode(e.target.value as typeof mode); allow(new Set()) }}>
        <option value="matching">Совпадающие блоки</option>
        <option value="selected">Только блок «Текст {index + 1}»</option>
        <option value="all">Все блоки по порядку</option>
      </select>
      <label><input type="checkbox" checked={position} onChange={e => {
        setPosition(e.target.checked)
        if (!e.target.checked) setFormatting(true)
        allow(new Set())
      }} />Положение и размер</label>
      <label><input type="checkbox" checked={formatting} onChange={e => {
        setFormatting(e.target.checked)
        if (!e.target.checked) setPosition(true)
        allow(new Set())
      }} />Оформление текста</label>
      {position && mode !== 'selected' && <label><input type="checkbox" checked={adaptive} onChange={e => {
        setAdaptive(e.target.checked)
        allow(new Set())
      }}/>По высоте текста</label>}
    </div>
    <p>{auto ? 'Сохраняем центр группы и расстояния между блоками. Высота зависит от строк каждого слайда.' :
      mode === 'matching' ? 'Блоки сопоставляются по порядку. Лишние останутся на месте, недостающие не добавятся.' :
      mode === 'all' ? 'Только слайды с таким же числом блоков.' : 'На каждом слайде изменится блок с этим номером.'} Текст сохранится.</p>
    <div className="style-select">
      <label><input type="checkbox" checked={safe.length > 0 && safe.every(item => batch.has(item.slide.id))}
        disabled={!safe.length} onChange={e => {
          const next = new Set(excluded)
          for (const { slide } of safe) {
            if (e.target.checked) next.delete(slide.id)
            else next.add(slide.id)
          }
          exclude(next)
        }} />
        {safe.length !== compatible.length ? 'Все без предупреждений' : similar ? 'Подобные слайды' : marked.size ? 'Выбранные слайды' : 'Вся песня'} · {batch.size} из {targets.length}</label>
      {compatible.length < targets.length && <span>Пропущены слайды с другим макетом</span>}
    </div>
    <div className="style-previews" key={String(similar)}>
      {!targets.length && <p>{similar ? 'Других слайдов с таким числом строк в каждом блоке нет.' : 'В этой группе нет других слайдов песни.'}</p>}
      {previews.map(({ slide, preview, number, overlap, outside, lines, after }) => <label key={slide.id} data-checked={batch.has(slide.id)}>
        <span><input type="checkbox" disabled={!preview || outside} checked={batch.has(slide.id)}
          onChange={e => {
            const next = new Set(excluded)
            if (e.target.checked) next.delete(slide.id)
            else next.add(slide.id)
            if (overlap && e.target.checked) allow(new Set(allowed).add(slide.id))
            exclude(next)
          }} />{number}. {slide.title}{separate.has(slide.id) && ' · Отдельно'}</span>
        <div className="studio-slide-preview" style={{ aspectRatio: slideRatio(slide) }}>
          <SlideContent material={preview && (batch.has(slide.id) || overlap || outside) ? preview : slide} />
        </div>
        {!preview && <small>{slide.style?.composition ? 'Другой макет' : 'Слайд без текстовых блоков'}</small>}
        {outside && <small className="overlap-warning">За краем кадра. Уменьшите шрифт или интервал.</small>}
        {overlap && !outside && <small className="overlap-warning">Рамки перекрываются. Проверьте перед выбором.</small>}
        {preview && lines && <small>Строки {lines}{after !== lines && <strong> → {after}</strong>}</small>}
        {preview && mode === 'matching' && !similar && <small> · Совпало {1 + Math.min(layout.additional.length, preview.style!.composition!.additional.length)}
          {' из '}{1 + preview.style!.composition!.additional.length}</small>}
      </label>)}
    </div>
    <footer>
      <button type="button" className="button" onClick={close}>Отмена</button>
      <button type="button" className="button primary" disabled={!batch.size} onClick={() => apply(batch)}>
        Применить в черновике · {batch.size}
      </button>
    </footer>
  </dialog>
}
