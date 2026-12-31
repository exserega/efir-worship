import type { CSSProperties } from 'react'
import type { Slide } from '../protocol'

// Смотрим на весь порядок песни до фильтрации, чтобы цвета не менялись при поиске.
const palette = ['alt', 'music', 'pre', 'bridge', 'tag', 'verse', 'chorus']
function category(label: string) {
  if (/предприпев|постприпев|прехорус|(?:pre|post)[ -]?chorus|передприспів/iu.test(label)) return 'pre'
  if (/припев|рефрен|хор|chorus|refrain|қайырма|приспів/iu.test(label)) return 'chorus'
  if (/бридж|мост|связка|bridge|көпір|міст|вставка/iu.test(label)) return 'bridge'
  if (/тег|тэг|tag|кода|coda|финал|окончание|завершение|outro|ending/iu.test(label)) return 'tag'
  if (/интр|вступ|проигрыш|соло|инструментал|intro|solo|instrumental|interlude/iu.test(label)) return 'music'
  return 'verse'
}

// У импортированных групп встречаются и чистые RGB, и почти белые цвета.
// Подмешиваем графит до контраста с белым с запасом на верхний блик.
function importedTone(color: string) {
  const rgb = [1, 3, 5].map(i => parseInt(color.slice(i, i + 2), 16))
  for (let weight = .78; weight > 0; weight -= .06) {
    const mixed = rgb.map(c => Math.round(c * weight + 45 * (1 - weight)))
    const [r, g, b] = mixed.map(c => {
      const v = c / 255
      return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4
    })
    if (.2126 * r + .7152 * g + .0722 * b < .13) return 'rgb(' + mixed.join(' ') + ')'
  }
  return 'var(--bar-graphite)'
}

export function sectionColors(slides: Slide[]) {
  const labels = slides.map(s => s.section).filter((s, i) => !i || s !== slides[i - 1].section)
  const neighbors = new Map<string, Set<string>>()
  labels.forEach((label, i) => {
    const adjacent = neighbors.get(label) ?? new Set<string>()
    if (i) adjacent.add(labels[i - 1])
    if (i + 1 < labels.length) adjacent.add(labels[i + 1])
    neighbors.set(label, adjacent)
  })
  const assigned = new Map<string, string>()
  for (const [label, adjacent] of neighbors) {
    const preferred = category(label)
    const busy = [...adjacent].map(s => assigned.get(s) ?? category(s))
    const used = [...adjacent].map(s => assigned.get(s))
    const tone = !used.includes(preferred) ? preferred : palette.find(c => !busy.includes(c))
      ?? palette.find(c => !used.includes(c)) ?? preferred
    assigned.set(label, tone)
  }
  // При импорте без метаданных у соседних разделов бывает один запасной цвет.
  const conflicts = new Set<string>()
  const tones = new Map<string, string>()
  slides.forEach((slide, i) => {
    const color = slide.style?.section_color?.toLowerCase()
    if (!color) return
    if (!tones.has(color)) tones.set(color, importedTone(color))
    const prev = slides[i - 1]
    if (prev && prev.section !== slide.section && prev.style?.section_color?.toLowerCase() === color) {
      conflicts.add(color)
    }
  })
  return new Map(slides.map(slide => {
    const color = slide.style?.section_color?.toLowerCase()
    const tone = color && !conflicts.has(color) ? tones.get(color) : 'var(--section-' + assigned.get(slide.section) + ')'
    return [slide.id, { '--section-color': tone } as CSSProperties]
  }))
}
