import { uiText } from '../i18n.ts'
import type { CSSProperties } from 'react'
import type { ShowLayers } from '../protocol'

export const audience = '/display/audience'
export const stage = '/display/stage'
export const labels = {
  ready:uiText("Готов"), loading:uiText("Подключение…"), live:uiText("Кадр получен"), lost:uiText("Нет связи"),
  missing:uiText("Нет монитора"), error:uiText("Сбой окна"), preview:uiText("Репетиция"),
}
export type Slot = {
  slot: string; route: string; device?: string; label: string; saved: boolean
  status: keyof typeof labels; settings?: Settings
}
export type Device = {
  device: string; label: string; route: string | null; primary?: boolean
  x: number; y: number; width: number; height: number
}
export type Displays = {
  rehearsal: boolean; devices?: Device[]; labels: Record<string,string>; slots?: Slot[]; message?: string
}

export const zones = { full:uiText("Весь экран"), left:uiText("Левая половина"), right:uiText("Правая половина"),
  top:uiText("Верхняя половина"), bottom:uiText("Нижняя половина") }
export const layerNames = {
  media:uiText("Фон и видео"), slides:uiText("Слайды и стихи"), props:uiText("Оверлеи"), message:uiText("Сообщения"), timer:uiText("Таймер"),
}
export const defaults = {
  zone:'full' as keyof typeof zones, color:'#000000', brightness:100, contrast:100, saturation:100,
  media:true, slides:true, props:true, message:true, timer:true, corners:[0,0,0,0,0,0,0,0],
}
export type Settings = typeof defaults

export function screenCommand(action: string, fields: object = {}) {
  const host = (window as Window & {chrome?:{webview?:{postMessage:(data:string)=>void}}}).chrome?.webview
  host?.postMessage('displays:' + JSON.stringify({ action,...fields }))
}

export function visibleLayers(layers: ShowLayers | undefined, settings: Settings) {
  if (!layers) return
  return { ...layers, slide_ticker:settings.slides ? layers.slide_ticker : undefined, message:settings.message ? layers.message : '',
    timers:settings.timer ? layers.timers : {}, prop:settings.props ? layers.prop : null,
    props:settings.props ? layers.props : [] }
}

// Project the unit rectangle onto four inset corners, clockwise from the top left.
export function projection(corners: number[], w: number, h: number) {
  if (!w || !h || !corners.some(Boolean)) return
  const [a,b,c,d,e,f,g,i] = corners.map(n => n / 100)
  const x = [a, 1-c, 1-e, g], y = [b,d,1-f,1-i]
  const dx1=x[1]-x[2], dx2=x[3]-x[2], dx3=x[0]-x[1]+x[2]-x[3]
  const dy1=y[1]-y[2], dy2=y[3]-y[2], dy3=y[0]-y[1]+y[2]-y[3]
  const det=dx1*dy2-dx2*dy1
  if (!det) return
  const p=(dx3*dy2-dx2*dy3)/det, q=(dx1*dy3-dx3*dy1)/det
  return 'matrix3d('+[
    x[1]*(1+p)-a, (y[1]*(1+p)-b)*h/w, 0, p/w,
    (x[3]*(1+q)-a)*w/h, y[3]*(1+q)-b, 0, q/h,
    0,0,1,0, a*w,b*h,0,1,
  ].join(',')+')'
}

export function outputStyle(options: Settings, width:number, height:number): CSSProperties {
  const halfWidth = options.zone === 'left' || options.zone === 'right'
  const halfHeight = options.zone === 'top' || options.zone === 'bottom'
  return {
    width:halfWidth ? '50%' : '100%', height:halfHeight ? '50%' : '100%',
    left:options.zone === 'right' ? '50%' : 0, top:options.zone === 'bottom' ? '50%' : 0,
    position:'absolute', background:options.color, overflow:'hidden', transformOrigin:'0 0',
    transform:projection(options.corners, width/(halfWidth ? 2 : 1), height/(halfHeight ? 2 : 1)),
    filter:options.brightness === 100 && options.contrast === 100 && options.saturation === 100 ? undefined :
      'brightness('+options.brightness+'%) contrast('+options.contrast+'%) saturate('+options.saturation+'%)',
  }
}
