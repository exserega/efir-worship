import { fontFamily } from '../../display/fonts'
import type { Slide } from '../../protocol'
import { inspect, type Group, type Kind, type Review } from './songCare'

async function loadFonts(slides: Slide[], loaded: Set<string>) {
  const fonts = new Set<string>()
  for (const slide of slides) {
    const layout = slide.style?.composition
    if (!layout) continue
    for (const box of [layout.primary, ...layout.additional]) {
      const parts = [box, ...(box.runs ?? []), ...(box.line_accent ? [box.line_accent] : [])]
      for (const part of parts) {
        const italic = (part.italic ?? box.italic) ? 'italic ' : ''
        const weight = (part.bold ?? box.bold) ? '700' : '400'
        const font = italic + weight + ' 40px ' + fontFamily(part.font ?? box.font)
        if (!loaded.has(font)) fonts.add(font)
      }
    }
  }
  if (fonts.size) {
    await Promise.all([...fonts].map(font => document.fonts.load(font, 'Слова Әңі Үұқғө Aa').catch(() => [])))
    await document.fonts.ready
    fonts.forEach(font => loaded.add(font))
  }
}

export async function scan(songs: Group[], signal: AbortSignal, selected?: Set<Kind>,
  progress?: (done: number, rows: Review[]) => void) {
  const loaded = new Set<string>()
  const rows: Review[] = []
  let deadline = performance.now() + 16
  for (const [i, song] of songs.entries()) {
    signal.throwIfAborted()
    await loadFonts(song.numbers.map(n => song.deck.slides[n - 1]), loaded)
    const steps = inspect(song, selected)
    for (;;) {
      if (performance.now() >= deadline) {
        progress?.(i, rows.slice())
        await new Promise(resolve => setTimeout(resolve, 0))
        deadline = performance.now() + 16
      }
      signal.throwIfAborted()
      const step = steps.next()
      if (step.done) {
        if (step.value.findings.length) rows.push(step.value)
        break
      }
    }
  }
  progress?.(songs.length, rows)
  return rows
}
