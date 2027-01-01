import { uiText } from '../../i18n.ts'
import { SlideContent, SurfaceContent } from '../../display/SlideContent'
import { SongCanvas } from '../../display/SongCanvas'
import type { Slide } from '../../protocol'
import { slideRatio } from '../editor/songObjects'
import type { Theme } from '../slideTools'
import type { Target } from './layouts'
import { lettering, looks, worship } from './worship'

export function sample(slide:Slide, target:Target) {
  // Образец не должен запускать видеовходы при просмотре темы выхода.
  if (slide.style?.feeds?.length) slide = { ...slide, style:{ ...slide.style, feeds:undefined } }
  return <span className="theme-sample" aria-hidden="true" style={{aspectRatio:slideRatio(slide)}}>
    {target === 'slides' ? <SlideContent material={slide}/> : <SurfaceContent surface={target} material={slide}/>}
  </span>
}

export function specimen(theme:Theme, slide:Slide, target:Target) {
  const look = looks[worship.indexOf(theme)]
  if (!look) return sample(slide,target)
  const primary = { ...lettering(look), x:65, y:45, width:1790, height:990,
    vertical:'center' as const, align:look.align ?? 'center', size:look.font==='Unbounded' ? 160 : 213,
    font:look.font!, color:look.color ?? '#ffffff', bold:look.bold ?? true, caps:!!look.caps,
    tracking:(look.tracking ?? 0)*2, line_height:1.18 }
  return <span className="theme-sample" aria-hidden="true">
    <SongCanvas layout={{ width:1920,height:1080,primary,additional:[] }} text={uiText("Свет\nнадежды")}/>
  </span>
}
