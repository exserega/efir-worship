import { useEffect, useMemo, useState } from 'react'
import type { Slide } from '../../protocol'
import { sameSlide } from './songStyles'
import { patternReader, similarGroup, styleDelta } from './similarStyles'

function readExceptions(key: string) {
  try {
    const ids = JSON.parse(localStorage.getItem(key) ?? '[]')
    if (Array.isArray(ids)) return new Set<string>(ids.filter(id => typeof id === 'string'))
  } catch { /* Настройки доступны в текущем окне. */ }
  return new Set<string>()
}

export function useSimilarSlides(slides: Slide[], selected: Slide, manual: boolean, presentationId?: string) {
  const key = 'efir.independentSlides.' + presentationId
  const [separate, setSeparate] = useState(() => presentationId ? readExceptions(key) : new Set<string>())
  const [sessionOnly, setSessionOnly] = useState(false)
  const [warning, warn] = useState<{ slide: Slide; numbers: number[] }>()
  const [reader, setReader] = useState(patternReader)
  const [widths, setWidths] = useState(() => new Map<string, number>())
  const width = useMemo(() => (id: string) => widths.get(id) ?? widths.get(''), [widths])
  useEffect(() => {
    if (!presentationId) return
    const reset = () => setReader(patternReader())
    document.fonts.addEventListener('loadingdone', reset)
    return () => document.fonts.removeEventListener('loadingdone', reset)
  }, [presentationId])
  const { peers, pattern } = useMemo(() => presentationId
    ? similarGroup(slides, selected, separate, reader, width)
    : { peers: new Map<string, Slide>(), pattern: '' }, [presentationId, slides, selected, separate, reader, width])
  const enabled = !!presentationId && !manual && !separate.has(selected.id)
  function toggle(active: boolean) {
    const next = new Set(separate)
    if (active) next.delete(selected.id)
    else next.add(selected.id)
    setSeparate(next)
    warn(undefined)
    try {
      localStorage.setItem(key, JSON.stringify([...next]))
      setSessionOnly(false)
    } catch { setSessionOnly(true) }
  }

  // Состав и исходные размеры берём до начала жеста, включая промежуточные
  // состояния, в которых длинная строка переносится или выходит за рамку.
  function sync(before: Slide, after: Slide, next: Slide[], base: Slide[], action?: string | object) {
    if (!enabled) return next
    const change = styleDelta(before, after, action)
    if (!change) {
      if (base !== slides && sameSlide(before, after)) {
        warn(undefined)
        return base
      }
      return next
    }
    const group = base === slides ? peers : similarGroup(base, base.find(s => s.id === selected.id)!, separate, reader, width).peers
    if (!change.measure) reader.remember(before, after)
    const skipped: number[] = []
    const result = next.map((slide, i) => {
      const target = group.get(slide.id)
      if (!target) return slide
      const updated = change.apply(target)
      if (!updated) skipped.push(i + 1)
      if (!updated || updated === target) return base[i]
      if (!change.measure) reader.remember(target, updated)
      return updated
    })
    warn(skipped.length ? { slide: result[slides.indexOf(selected)], numbers: skipped } : undefined)
    return result
  }
  return { enabled, peers, pattern, separate, toggle, sync, sessionOnly, read: reader.read, width, setWidths,
    skipped: warning?.slide === selected ? warning.numbers : [] }
}
