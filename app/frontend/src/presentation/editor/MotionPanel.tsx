import { uiText } from '../../i18n.ts'
import { showNow } from '../../transport/showClock'
import { ArrowLeft, ArrowRight, ArrowUp, Check, MessagesSquare, Play, Pyramid, Square, WholeWord } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { TextBox } from '../../protocol'
import { extended, isExtended, scrollModes, seconds } from '../../display/MotionCopy'
import { Metric } from './ObjectInspector'
import './motion-panel.css'

const classic = {
  fade: uiText("Появление"), rise: uiText("Снизу вверх"), slide: uiText("Сдвиг"), pop: uiText("Прыжок"),
  zoom: uiText("Масштаб"), blur: uiText("Резкость"), wipe: uiText("Раскрытие"), type: uiText("Печать"), turn: uiText("Поворот"),
}
const icons = { ticker_left:ArrowLeft, ticker_right:ArrowRight, credits:ArrowUp, crawl:Pyramid, messages:MessagesSquare, words:WholeWord }

interface Props {
  box:TextBox
  target:string
  slideBlock?:boolean
  change:(patch:Partial<TextBox>,group?:string)=>void
}

export function MotionPanel({ box,target,change,slideBlock }:Props) {
  const root = useRef<HTMLDivElement>(null)
  const [preview,play] = useState(0)
  const [reduced,reduce] = useState(() => matchMedia('(prefers-reduced-motion: reduce)').matches)
  const kind = box.entrance
  const duration = seconds(box)
  useEffect(() => {
    const query = matchMedia('(prefers-reduced-motion: reduce)')
    const update = () => reduce(query.matches)
    query.addEventListener('change',update)
    return () => query.removeEventListener('change',update)
  },[])
  useEffect(() => {
    if (!preview || !kind || reduced) return
    const editor = root.current?.closest('.studio-layout')
    const canvas = editor?.querySelector('.grid-card[data-current=true] .studio-canvas') ??
      editor?.querySelector('.studio-canvas')
    const node = canvas?.querySelector<HTMLElement>('[data-copy="'+target+'"]')
    if (!node) { play(0); return }
    if (node.closest('.grid-card')) node.scrollIntoView({block:'nearest'})
    void node.offsetWidth
    node.dataset.play=kind
    const timer = window.setTimeout(() => play(0),(kind in extended ? duration : .8)*1000+100)
    return () => { delete node.dataset.play; clearTimeout(timer) }
  },[preview,kind,target,duration,box.perspective_angle,reduced])

  function choose(entrance:TextBox['entrance']) {
    const ticker = entrance?.startsWith('ticker_')
    change({ entrance, motion_seconds:undefined, motion_loop:!!entrance && entrance in scrollModes,
      motion_bottom:ticker && !!box.motion_bottom, motion_keep:ticker && !!box.motion_keep })
    play(entrance && !reduced ? showNow() : 0)
  }
  return <div className="motion-panel" ref={root}>
    <div className="fx-heading">
      <strong>{kind ? {...classic,...extended}[kind] : uiText("Без анимации")}</strong>
      <button type="button" disabled={!kind || reduced} onClick={() => play(preview ? 0 : showNow())}>
        {preview ? <><Square size={12}/>{uiText("Стоп")}</> : <><Play size={13}/>{uiText('Повторить', 'play')}</>}
      </button>
    </div>
    {reduced && <small>{uiText("В системе включено уменьшение движения. Текст виден сразу.")}</small>}
    <strong className="motion-label">{uiText("Бегущая строка и титры")}</strong>
    <div className="motion-choices" role="group" aria-label={uiText("Бегущая строка, титры и появление")}>
      {(Object.keys(extended) as (keyof typeof extended)[]).map(id => {
        const Icon = icons[id]
        return <button type="button" key={id} aria-pressed={id===kind} onClick={() => choose(id)}>
          <Icon size={18}/>{extended[id]}
        </button>
      })}
    </div>
    {kind && isExtended(box) && <div className="motion-options">
      <Metric label={uiText("Длительность, с")} value={duration} min={.5} max={180}
        onChange={motion_seconds => change({motion_seconds},'duration')}/>
      {kind==='crawl' && <label>{uiText("Наклон · ")}{box.perspective_angle ?? 52}°
        <input type="range" min={10} max={75} aria-label={uiText("Наклон")} value={box.perspective_angle ?? 52}
          onChange={e => change({perspective_angle:e.target.valueAsNumber},'tilt')}/>
      </label>}
      {kind in scrollModes && <label className="motion-repeat"><input type="checkbox" checked={!!box.motion_loop}
        onChange={e => change({motion_loop:e.target.checked, motion_keep:e.target.checked && box.motion_keep})}/>{uiText("Повторять в эфире")}</label>}
      {kind.startsWith('ticker') && <>
        <label className="motion-repeat"><input type="checkbox" checked={!!box.motion_bottom}
          onChange={e => { change({motion_bottom:e.target.checked}); play(showNow()) }}/>{uiText("Внизу на всю ширину")}</label>
        {slideBlock && <label className="motion-repeat"><input type="checkbox" checked={!!box.motion_keep}
          onChange={e => change({motion_keep:e.target.checked, motion_loop:e.target.checked || box.motion_loop})}/>
          {uiText("Продолжать при смене слайдов")}</label>}
      </>}
      <small>{kind.startsWith('ticker') ? box.motion_keep ? uiText("Эта строка останется на следующих кадрах. Для остановки нажмите «Снять строку» под сеткой пульта.") : uiText("При показе строки текста соединяются пробелами.") :
        kind in scrollModes ? uiText("Текст проходит от нижнего края кадра до верхнего.") :
        uiText("Время до полного появления текста.")}</small>
    </div>}
    <button type="button" className="button fx-clear" disabled={!kind} onClick={() => choose(undefined)}>{uiText("Без анимации")}</button>
    <strong className="motion-label">{uiText("Появление текста")}</strong>
    <div className="design-grid">
      {(Object.keys(classic) as (keyof typeof classic)[]).map(id =>
        <button type="button" key={id} aria-label={classic[id]} aria-pressed={kind === id}
          data-current={kind === id} onClick={() => choose(id)}>
          <span><b data-play={id}>{uiText("АБВ")}</b>{kind === id && <Check size={14}/>}</span>{classic[id]}
        </button>)}
    </div>
  </div>
}
