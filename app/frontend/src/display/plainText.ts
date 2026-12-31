import type { CSSProperties } from 'react'
import type { TextFormat } from '../protocol'
import { fontFamily } from './fonts'

// Для простых шаблонов сохраняем типографику темы у всех незаданных свойств.
export function plainText(format?: TextFormat): CSSProperties | undefined {
  if (!format) return
  const style: CSSProperties = {}
  if (format.font) style.fontFamily = fontFamily(format.font)
  if (format.size) style.fontSize = format.size / 19.2 + 'cqw'
  if (format.color) style.color = format.color
  if (format.bold != null) style.fontWeight = format.bold ? 700 : 400
  if (format.italic != null) style.fontStyle = format.italic ? 'italic' : 'normal'
  if (format.caps != null) style.textTransform = format.caps ? 'uppercase' : 'none'
  if (format.opacity != null) style.opacity = format.opacity / 100
  if (format.line_height) style.lineHeight = format.line_height
  if (format.tracking != null) style.letterSpacing = format.tracking / 19.2 + 'cqw'
  if (format.underline != null || format.strike != null) {
    style.textDecorationLine = [format.underline && 'underline',format.strike && 'line-through'].filter(Boolean).join(' ') || 'none'
  }
  if (format.align) {
    style.textAlign = format.align
    style.alignSelf = {left:'flex-start',center:'center',right:'flex-end'}[format.align]
  }
  return style
}
