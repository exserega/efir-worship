import { paragraphs, runStyle, styledRuns } from './textRuns'
import { CurvedText } from './CurvedText'
import { MotionCopy, isExtended } from './MotionCopy'
import { fontFamily } from './fonts'
import { effectStyle } from './effectStyle'
import type { CSSProperties, ReactNode } from 'react'
import type { SongLayout, TextBox } from '../protocol'

export function boxBounds(box: Pick<TextBox, 'x' | 'y' | 'width' | 'height' | 'rotation'>, layout: SongLayout): CSSProperties {
  return {
    rotate:box.rotation ? box.rotation+'deg' : undefined,
    left: `${100 * box.x / layout.width}%`, top: `${100 * box.y / layout.height}%`,
    width: `${100 * box.width / layout.width}%`, height: `${100 * box.height / layout.height}%`,
  }
}

export function textStyle(box: TextBox, layout: SongLayout, index: number): CSSProperties {
  return {
    zIndex: box.layer ?? index, visibility: box.hidden ? 'hidden' : undefined,
    ...boxBounds(box, layout), ...effectStyle(box.effects),
    justifyContent: { top: 'flex-start', center: 'center', bottom: 'flex-end' }[box.vertical],
    fontFamily: fontFamily(box.font), textWrapStyle: box.balanced ? 'balance' : undefined,
    fontStyle: box.italic ? 'italic' : 'normal', opacity: (box.opacity ?? 100) / 100,
    textDecorationLine: box.runs?.length ? undefined : [box.underline && 'underline', box.strike && 'line-through'].filter(Boolean).join(' ') || 'none',
    fontSize: `${100 * box.size / layout.width}cqw`, fontWeight: box.bold ? 700 : 400,
    letterSpacing: `${100 * box.tracking / layout.width}cqw`, lineHeight: box.line_height,
    color: box.color, textAlign: box.align, textTransform: box.caps ? 'uppercase' : 'none',
  }
}

export function copyText(box:TextBox, text:string) {
  const runs = styledRuns(box,text)
  function portion(start:number,end:number) {
    if (!box.runs?.length && !box.line_accent) return text.slice(start,end)
    return runs.filter(r => r.end>start && r.start<end).map(r =>
      <span key={r.start} style={runStyle(box,r)}>{text.slice(Math.max(start,r.start),Math.min(end,r.end))}</span>)
  }
  if (!box.balanced || !text.includes('\n')) return portion(0,text.length)
  return paragraphs(text).map(({start,end}) =>
    <span key={start} style={{display:'block'}}>{portion(start,end)}</span>)
}

export type RenderText = (text: string, index: number) => ReactNode

export function SongCanvas({ layout, text, renderText, children }: { layout: SongLayout; text: string; renderText?: RenderText; children?: ReactNode }) {
  function content(box: TextBox, value: string, index: number) {
    const entry = renderText?.(value, index)
    if (entry != null) return entry
    if (isExtended(box)) return <MotionCopy box={box} text={value} layout={layout}/>
    if (box.effects?.curve && value && !value.includes('\n')) return <CurvedText box={box} text={value} />
    if (box.balanced || box.runs?.length || box.line_accent) return <span className="canvas-copy">{copyText(box,value)}</span>
    return renderText ? <span className="canvas-copy">{value}</span> : value
  }
  function layer(box: TextBox, value: string, index: number) {
    const style = textStyle(box, layout, index)
    let copy = content(box, value, index)
    // Рамка отвечает за позицию. Подложка растёт вместе со строками в обе стороны
    // при центрировании и вверх при привязке к нижнему краю.
    const curved = box.effects?.curve && value && !value.includes('\n')
    if (style.backgroundColor && !isExtended(box) && !curved) {
      const {backgroundColor, borderRadius, boxShadow} = style
      delete style.backgroundColor
      delete style.borderRadius
      delete style.boxShadow
      copy = <div className="song-backdrop" style={{backgroundColor, borderRadius, boxShadow}}>{copy}</div>
    }
    return <div key={index} className="song-box" data-copy={index} data-entrance={box.entrance} style={style}>{copy}</div>
  }
  const ratio = layout.width / layout.height
  return <div className="song-viewport"><div className="song-canvas" style={{
    width: `min(100cqw, ${ratio * 100}cqh)`, aspectRatio: ratio,
  }}>
    {children}
    {layer(layout.primary, text, 0)}
    {layout.additional.map((box, index) => layer(box, box.text, index + 1))}
  </div></div>
}
