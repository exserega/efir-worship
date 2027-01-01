import { uiText } from '../i18n.ts'
import { showNow } from '../transport/showClock'
import { useState } from 'react'
import { ArrowLeft, ArrowRight } from 'lucide-react'
import type { Slide, SlideTicker } from '../protocol'
import { sampleTicker, TickerFrame } from '../display/SlideTicker'
import { basicView } from './slideTools'
import './slide-ticker-settings.css'

export function withTicker(slide:Slide):Slide {
  if (slide.view?.ticker) return slide
  return { ...slide,view:{ ...slide.view ?? basicView,
    ticker:{ direction:'left',speed:150,keep:true,backdrop:true } } }
}

export function SlideTickerSettings({ item, change }: {item:Slide;change:(next:Slide)=>void}) {
  // В образце сразу виден фрагмент строки. На выходе она входит с края кадра.
  const previewStart = (speed:number) => showNow()-1000*600/speed
  const [started, restart] = useState(() => previewStart(item.view?.ticker?.speed ?? 150))
  const effect = item.view?.ticker
  function adjust(patch:Partial<SlideTicker>) {
    if (!effect || !item.view) return
    if (patch.direction || patch.speed) restart(previewStart(patch.speed ?? effect.speed))
    change({...item,view:{...item.view,ticker:{...effect,...patch}}})
  }
  if (!effect) return <>
    <p>{uiText("При следующем показе слайд вернётся к обычному оформлению.")}</p>
    <button className="button" type="button" onClick={() => change(withTicker(item))}>{uiText("Включить эффект")}</button>
  </>
  return <>
    <div className="ticker-sample" aria-label={uiText("Предпросмотр бегущей строки")}>
      <TickerFrame settings={sampleTicker(item,effect,started)}/>
    </div>
    <div className="ticker-source"><small>{uiText("Текст слайда")}</small><p>{item.text}</p></div>
    <div className="ticker-direction" role="group" aria-label={uiText("Направление")}>
      <button type="button" aria-pressed={effect.direction==='left'} onClick={() => adjust({direction:'left'})}>
        <ArrowLeft size={16}/>{uiText("Справа налево")}</button>
      <button type="button" aria-pressed={effect.direction==='right'} onClick={() => adjust({direction:'right'})}>
        {uiText("Слева направо")}<ArrowRight size={16}/></button>
    </div>
    <label>{uiText("Скорость · ")}{effect.speed}{uiText(" пикс/с")}
      <input type="range" aria-label={uiText("Скорость строки")} min={40} max={400} step={5}
        value={effect.speed} onChange={e => adjust({speed:e.target.valueAsNumber})}/>
    </label>
    <label className="cue-check"><input type="checkbox" checked={effect.backdrop}
      onChange={e => adjust({backdrop:e.target.checked})}/>{uiText("Тёмная подложка")}</label>
    <label className="cue-check"><input type="checkbox" checked={effect.keep}
      onChange={e => adjust({keep:e.target.checked})}/>{uiText("Продолжать при смене слайдов")}</label>
    <small>{uiText("Эффект запустится при показе слайда. ")}{effect.keep
      ? uiText("Эти слова останутся внизу до команды «Снять строку» или запуска другой строки.")
      : uiText("На следующем слайде строка исчезнет.")}</small>
    <button type="button" className="button" onClick={() => change({...item,view:{...item.view!,ticker:undefined}})}>
      {uiText("Убрать эффект со слайда")}</button>
  </>
}
