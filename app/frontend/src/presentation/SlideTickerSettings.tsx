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
    <p>При следующем показе слайд вернётся к обычному оформлению.</p>
    <button className="button" type="button" onClick={() => change(withTicker(item))}>Включить эффект</button>
  </>
  return <>
    <div className="ticker-sample" aria-label="Предпросмотр бегущей строки">
      <TickerFrame settings={sampleTicker(item,effect,started)}/>
    </div>
    <div className="ticker-source"><small>Текст слайда</small><p>{item.text}</p></div>
    <div className="ticker-direction" role="group" aria-label="Направление">
      <button type="button" aria-pressed={effect.direction==='left'} onClick={() => adjust({direction:'left'})}>
        <ArrowLeft size={16}/>Справа налево</button>
      <button type="button" aria-pressed={effect.direction==='right'} onClick={() => adjust({direction:'right'})}>
        Слева направо<ArrowRight size={16}/></button>
    </div>
    <label>Скорость · {effect.speed} пикс/с
      <input type="range" aria-label="Скорость строки" min={40} max={400} step={5}
        value={effect.speed} onChange={e => adjust({speed:e.target.valueAsNumber})}/>
    </label>
    <label className="cue-check"><input type="checkbox" checked={effect.backdrop}
      onChange={e => adjust({backdrop:e.target.checked})}/>Тёмная подложка</label>
    <label className="cue-check"><input type="checkbox" checked={effect.keep}
      onChange={e => adjust({keep:e.target.checked})}/>Продолжать при смене слайдов</label>
    <small>Эффект запустится при показе слайда. {effect.keep
      ? 'Эти слова останутся внизу до команды «Снять строку» или запуска другой строки.'
      : 'На следующем слайде строка исчезнет.'}</small>
    <button type="button" className="button" onClick={() => change({...item,view:{...item.view!,ticker:undefined}})}>
      Убрать эффект со слайда</button>
  </>
}
