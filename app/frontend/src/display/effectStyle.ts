import type { CSSProperties } from 'react'
import type { TextEffects } from '../protocol'

function tint(color: string, percent: number) {
  return color + Math.round(percent * 255 / 100).toString(16).padStart(2, '0')
}

// SVG и обычный текст используют разные свойства для заливки и обводки.
export function letterInk(effects?: TextEffects | null) {
  const { accent, outline } = effects ?? {}
  if (accent?.kind === 'hollow' || accent?.kind === 'offset') {
    const width = accent.kind === 'hollow' ? accent.amount / 1150 : .022
    return { fill: 'transparent', stroke: accent.color, width: width + 'em' }
  }
  return {
    fill: accent?.kind === 'neon' ? '#fff' : undefined,
    stroke: outline?.enabled ? outline.color : undefined,
    width: outline?.enabled ? outline.amount / 700 + 'em' : undefined,
  }
}

// Пропорции общие для образцов, редактора, миниатюр и зала.
export function effectStyle(effects?: TextEffects | null): CSSProperties | undefined {
  if (!effects) return
  const { shadow, background, accent } = effects
  const style: CSSProperties = {}
  const shadows: string[] = []
  if (background.enabled) {
    const color = tint(background.color, background.amount)
    style.backgroundColor = color
    if (background.radius) style.borderRadius = background.radius / 100 + 'em'
    if (background.spread) style.boxShadow = '0 0 0 ' + background.spread / 240 + 'em ' + color
  }
  const ink = letterInk(effects)
  style.WebkitTextFillColor = ink.fill
  if (ink.stroke) {
    style.WebkitTextStroke = ink.width + ' ' + ink.stroke
    style.paintOrder = 'stroke fill'
  }
  if (accent) {
    const { color, amount, kind } = accent
    const distance = amount / 600
    const copy = (scale: number, ink: string) => {
      const offset = distance * scale + 'em'
      shadows.push(offset + ' ' + offset + ' 0 ' + ink)
    }
    if (kind === 'echo') {
      copy(1, tint(color, 68))
      copy(2, tint(color, 35))
    } else if (kind === 'glow' || kind === 'neon') {
      if (kind === 'neon') {
        shadows.push('0 0 .045em ' + color)
      }
      shadows.push('0 0 ' + amount / 450 + 'em ' + color, '0 0 ' + amount / 165 + 'em ' + color)
    } else if (kind === 'split') {
      const opposite = (0xffffff ^ parseInt(color.slice(1), 16)).toString(16).padStart(6, '0')
      shadows.push('-' + distance + 'em 0 ' + color, distance + 'em 0 #' + opposite)
    } else if (kind === 'offset') copy(1, 'currentColor')
  }
  if (shadow.enabled) {
    const angle = (shadow.angle ?? 0) * Math.PI / 180
    const offset = shadow.amount / 800
    shadows.push(Math.sin(angle) * offset + 'em ' + Math.cos(angle) * offset + 'em ' +
      (shadow.blur ?? shadow.amount) / 400 + 'em ' + shadow.color)
  }
  if (shadows.length) style.textShadow = shadows.join(', ')
  return style
}
