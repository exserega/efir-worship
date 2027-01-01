import { uiText } from '../i18n.ts'
import type { CSSProperties } from 'react'
import type { SongLayout, TextBox } from '../protocol'
import { runStyle, styledRuns } from './textRuns'
import './text-motion.css'

export const scrollModes = {
  ticker_left:uiText("Справа налево"), ticker_right:uiText("Слева направо"), credits:uiText("Титры вверх"), crawl:uiText("В перспективу"),
}
export const revealModes = { messages:uiText("По строкам"), words:uiText("По словам") }
export const extended = { ...scrollModes,...revealModes }
export const isExtended = (box:TextBox) => box.entrance && box.entrance in extended
export function seconds(box:TextBox) {
  return box.motion_seconds ?? (box.entrance==='crawl' ? 20 : box.entrance && box.entrance in scrollModes ? 12 : 3)
}

export function MotionCopy({ box,text,layout }:{box:TextBox;text:string;layout:SongLayout}) {
  const kind = box.entrance!
  const duration = seconds(box)
  const runs = styledRuns(box,text)
  function portion(start:number,end:number) {
    return runs.filter(r => r.end>start && r.start<end).map(r =>
      <span key={r.start} style={runStyle(box,r)}>{text.slice(Math.max(start,r.start),Math.min(end,r.end))}</span>)
  }
  const style = {
    '--travel':duration+'s', '--repeat':box.motion_loop ? 'infinite' : 1,
    '--depth':(box.perspective_angle ?? 52)+'deg',
    '--frame-height':100*layout.height/layout.width+'cqw',
    '--from-top':-100*box.y/layout.width+'cqw',
    '--lane':(box.motion_bottom ? 100 : 100*box.width/layout.width)+'cqw',
  } as CSSProperties
  if (kind in scrollModes) return <span className="canvas-copy motion-copy" data-bottom={box.motion_bottom} style={style}>
    <span className="motion-track">{portion(0,text.length)}</span>
  </span>

  const pieces = [...text.matchAll(kind==='words' ? /\S+|\s+/g : /[^\n]+|\n/g)]
  const count = pieces.filter(m => m[0].trim()).length
  const time = Math.min(duration,.55)
  let n = 0
  return <span className="canvas-copy motion-copy" style={style}>{pieces.map(m => {
    if (!m[0].trim()) return m[0]
    const delay = n++*(duration-time)/Math.max(1,count-1)
    return <span className="motion-part" key={m.index} style={{ animationDelay:delay+'s',animationDuration:time+'s' }}>
      {portion(m.index,m.index+m[0].length)}
    </span>
  })}</span>
}
