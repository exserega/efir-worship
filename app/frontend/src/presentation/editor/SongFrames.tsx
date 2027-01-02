import { closingQuote, countLabel, uiText } from '../../i18n.ts'
import { ArrowDown, ArrowUp, Combine, Scissors, TriangleAlert } from 'lucide-react'
import { memo, useLayoutEffect, useRef, useState } from 'react'
import { SlideContent } from '../../display/SlideContent'
import type { Slide } from '../../protocol'
import { slideRatio } from './songObjects'
import { useOverflow } from './useOverflow'
import { adjustPair, type Cut, type Move, type pieces } from './songBreaks'

function highlight(text: string, original: string, append: boolean) {
  if (text.length <= original.length) return text
  if (append) return <>{original}<mark>{text.slice(original.length)}</mark></>
  const split = text.length - original.length
  return <><mark>{text.slice(0, split)}</mark>{original}</>
}

const Frame = memo(function Frame({ original, index, sample, append, removedTo }: {
  removedTo?: number
  original: Slide
  index: number
  sample?: Slide
  append: boolean
}) {
  const slide = sample ?? original
  const ref = useRef<HTMLDivElement>(null)
  const warning = useOverflow(ref, slide, 100)
  const layout = slide.style!.composition!
  const blocks = [layout.primary, ...layout.additional]
  const overlap = blocks.some((b, i) => blocks.slice(0, i).some(a =>
    a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height))
  const incoming = sample && slide.text.length > original.text.length
  // Сохраняем место под исходным предупреждением, чтобы стрелка не уезжала из-под курсора.
  const [reserved, reserve] = useState(false)
  useLayoutEffect(() => {
    if (!sample) reserve(!!warning || overlap)
  }, [sample, warning, overlap])
  return <div className="song-card" data-preview={removedTo ? 'removed' : sample && (incoming ? 'target' : 'source')}>
    <div className="song-caption"><span>{index + 1}</span><strong>{slide.section}</strong>
      {sample && <em>{uiText("Предпросмотр")}</em>}
      <small>{countLabel(slide.text.split('\n').length, uiText('стр.', 'one'), uiText('стр.'))}</small>
    </div>
    <div ref={ref} className="song-sample" style={{ aspectRatio: slideRatio(slide) }}>
      <SlideContent material={slide} renderText={(value, i) => {
        if (!incoming && blocks[i]?.balanced) return undefined
        if (blocks[i]?.effects?.curve && !value.includes('\n')) return undefined
        const before = i ? original.style?.composition?.additional[i - 1]?.text ?? '' : original.text
        return <span className="canvas-copy">{incoming ? highlight(value, before, append) : value}</span>
      }} />
      {removedTo && <div className="song-merge-note" role="status">
        <Combine size={16}/>{uiText("Все строки войдут в слайд ")}{removedTo}
      </div>}
    </div>
    {(sample || removedTo) && reserved && <small className="song-warning-space" aria-hidden="true">&nbsp;</small>}
    {!removedTo && (warning || overlap) && <small className="song-warning"><TriangleAlert size={14}/>{warning || uiText("Рамки пересекаются")}</small>}
  </div>
})

interface Props {
  previewMove: (index: number, pair: Cut[]) => Slide[]
  slides: Slide[]
  credit?: Slide
  frames: ReturnType<typeof pieces>
  change: (cuts: Cut[]) => void
}

export function SongFrames({ slides, credit, frames, change, previewMove }: Props) {
  const [hint, setHint] = useState<{ index: number; action: Move; slides: Slide[] }>()
  const [drag, setDrag] = useState<{ index: number; y: number }>()
  const move = hint?.slides === slides ? hint : undefined
  const cuts = frames.map(({ start, heading }) => ({ start, heading }))
  const pairAt = (i: number, action: Move) => adjustPair(frames[i - 1], frames[i], action)
  const pair = move && previewMove(move.index, pairAt(move.index, move.action))
  const merged = move && pair?.length === 1
  const down = move?.action === -1
  const removed = merged ? move.index - (down ? 1 : 0) : -1
  const clear = () => setHint(undefined)

  function shift(i: number, action: Move) {
    clear()
    if (!action) return
    change([...cuts.slice(0, i - 1), ...pairAt(i, action), ...cuts.slice(i + 1)])
  }

  function control(i: number, action: Move) {
    const up = action === 1
    const combine = action === 'merge'
    const label = combine ? uiText("Объединить") : up ? uiText("Перенести первую строку со слайда ") + (i + 1) + uiText(" вверх")
      : uiText("Перенести последнюю строку со слайда ") + i + uiText(" вниз")
    const show = () => {
      if (!drag) setHint({ index: i, action, slides })
    }
    const Icon = combine ? Combine : up ? ArrowUp : ArrowDown
    return <button type="button" aria-label={label}
      title={combine ? uiText("Объединить под названием «") + frames[i - 1].section + closingQuote : label}
      data-preview={move?.index === i && move.action === action}
      onPointerEnter={e => { if (e.pointerType === 'mouse') show() }} onPointerLeave={clear}
      onFocus={e => { if (e.currentTarget.matches(':focus-visible')) show() }} onBlur={clear}
      onClick={() => shift(i, action)}>
      <Icon size={combine ? 14 : 16}/>{combine ? label : up ? uiText("Вверх") : uiText("Вниз")}
    </button>
  }

  return <div className="song-frames">
    {slides.map((slide, i) => {
      const f = frames[i]
      const previous = frames[i - 1]
      const inPair = move && (i === move.index || i === move.index - 1)
      const result = inPair && i !== removed
      const sample = result ? pair?.[merged ? 0 : i - move.index + 1] : undefined
      return <div key={i}>
        {previous && <div className="song-divider" role="group" aria-label={uiText("Слайды ") + i + uiText(" и ") + (i + 1)}
          data-drag={drag?.index === i} title={uiText("Тяните границу или используйте стрелки")}
          onPointerDown={e => {
            if (e.target !== e.currentTarget || e.button !== 0) return
            e.currentTarget.setPointerCapture(e.pointerId)
            setDrag({ index: i, y: e.clientY })
          }}
          onLostPointerCapture={() => setDrag(undefined)}
          onPointerUp={e => {
            if (!drag || drag.index !== i || !e.currentTarget.hasPointerCapture(e.pointerId)) return
            const delta = e.clientY - drag.y
            if (Math.abs(delta) < 28) return
            const n = Math.trunc(delta / 28)
            shift(i, Math.min(f.end - f.start - 1, Math.max(previous.start + 1 - f.start, n)))
          }}
          onKeyDown={e => {
            if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return
            e.preventDefault()
            shift(i, e.key === 'ArrowUp' ? 1 : -1)
          }}>
          {control(i, 1)}
          {control(i, 'merge')}
          {control(i, -1)}
        </div>}
        <Frame original={slide} index={result && merged ? move.index - 1 : i}
          sample={sample} append={!down} removedTo={i === removed ? move?.index : undefined}/>
        {f.end - f.start > 1 && <button type="button" className="song-split" title={uiText("Разделить пополам")}
          aria-label={uiText("Разделить слайд ") + (i + 1)}
          onClick={() => {
            const start = Math.floor((f.end + f.start) / 2)
            change([...cuts.slice(0, i + 1), { start, heading: start }, ...cuts.slice(i + 1)])
          }}>
          <Scissors size={13}/>{uiText("Разделить")}</button>}
      </div>
    })}
    {credit && <div>
      <p>{uiText("Последний слайд с авторами и лицензией пропускается при показе.")}</p>
      <Frame original={credit} index={slides.length} append={false}/>
    </div>}
  </div>
}
