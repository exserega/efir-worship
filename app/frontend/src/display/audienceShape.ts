import type { Surface } from '../protocol'

const heights = { '16:9':1080, '16:10':1200, '4:3':1440, '8:3':720 }
export type AudienceShape = keyof typeof heights
export const defaultShape: AudienceShape = '16:9'
let current: AudienceShape = defaultShape

export function frameHeight(surface: Surface) {
  return surface === 'audience' ? heights[current] : 1080
}

export function applyAudienceShape(shape: AudienceShape = defaultShape, style = document.documentElement.style) {
  current = shape
  style.setProperty('--audience-ratio', '1920 / ' + heights[shape])
}
