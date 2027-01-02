import { uiText } from '../../i18n.ts'
import { bundledFonts, fontName } from '../../display/fonts'

export const categories = {
  [uiText('Рукописные')]: ['Caveat', 'Pacifico', 'Marck Script', 'Lobster', 'Bad Script'],
  [uiText('Акцентные')]: ['Russo One', 'Rubik Mono One', 'Amatic SC', 'Unbounded', 'Press Start 2P'],
  [uiText('С засечками')]: ['Lora', 'Playfair Display', 'PT Serif', 'Merriweather', 'Bitter', 'Noto Serif Display'],
  [uiText('Узкие')]: ['Oswald', 'Roboto Condensed', 'Alumni Sans', 'Sofia Sans Extra Condensed', 'Yanone Kaffeesatz'],
}

export const recommended = ['Manrope', 'Lora', 'Oswald', 'Pacifico', 'Russo One', 'Montserrat', 'Golos Text', 'Caveat']
export const otherFonts = bundledFonts.filter(name => !recommended.includes(name))

// Отсутствующий символ будет отображён разными резервными гарнитурами.
// Для повторяющихся метрик оставляем одно имя. Поиск даёт доступ и к остальным.
export function systemSuggestions(names: string[], sample: string) {
  const ctx = document.createElement('canvas').getContext('2d')
  if (!ctx) return names
  const letters = [...new Set(sample.match(/\p{L}/gu) ?? [])].slice(0, 48).join('') || 'Свет'
  const probe = /\p{Script=Cyrillic}/u.test(letters) ? 'Живой шрифт ДдБб' : 'Hamburgefonts'
  const families = new Set<string>()
  const seen = new Set<string>()
  return names.filter(name => {
    if (bundledFonts.includes(fontName(name))) return false
    const base = name.toLowerCase().replace(/( (?:regular|thin|light|medium|bold|semibold|demibold|black|heavy|extralight|extrabold|variable|display|banner|heading|small|subheading|text))+$/, '')
    if (families.has(base)) return false
    const family = JSON.stringify(name)
    ctx.font = '36px ' + family + ', monospace'
    const width = ctx.measureText(letters).width
    ctx.font = '36px ' + family + ', serif'
    if (width !== ctx.measureText(letters).width) return false
    const metrics = ctx.measureText(probe)
    const key = [width, metrics.width, metrics.actualBoundingBoxAscent, metrics.actualBoundingBoxDescent,
      metrics.actualBoundingBoxLeft, metrics.actualBoundingBoxRight].join('/')
    if (seen.has(key)) return false
    seen.add(key)
    families.add(base)
    return true
  })
}
