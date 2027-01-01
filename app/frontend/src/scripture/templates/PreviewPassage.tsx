import { uiText } from '../../i18n.ts'
import { useEffect, useState } from 'react'
import { combine, locate } from '../../bible/passage'
import { chapter } from '../../transport/bible'
import type { ScriptureText, VerseNeighbors } from '../../protocol'
import { api } from '../../transport/http'

export function usePreviewPassage(verse: ScriptureText) {
  const [rows, setRows] = useState<VerseNeighbors[]>([])
  const [mode, choose] = useState('current')
  useEffect(() => {
    const controller = new AbortController()
    const address = encodeURIComponent(uiText("Иоанна 1:1–7"))
    async function examples() {
      const place = locate({reference:verse.reference,translation:verse.translation ?? ''})
      if (place && verse.translation) {
        const load = (name:string) => chapter(name,place.book,place.chapter,controller.signal).catch(() => [])
        const [main,parallel] = await Promise.all([load(verse.translation),verse.parallel_translation
          ? load(verse.parallel_translation) : Promise.resolve([])])
        const other = new Map(parallel.map(v => [v.number,v.text]))
        const lines = verse.parallel_translation ? main.filter(v => other.has(v.number)).map(v => ({
          ...v,parallel_translation:verse.parallel_translation,parallel_text:other.get(v.number)
        })) : main
        const first = lines.find(line => line.number === place.first)
        const end = Math.min(place.first+59,place.last > place.first ? place.last : place.first + 2)
        if (first) {
          for (let last = end; last > place.first; last--) {
            const current = combine(lines,place.first,last)
            if (current) return [{current,first,previous:null,next:null}]
          }
          const previous = combine(lines,place.first-1,place.first)
          if (previous) return [{current:previous,first:lines.find(l => l.number===place.first-1),previous:null,next:null}]
        }
      }
      return api<VerseNeighbors[]>('/api/bible/neighbors?reference=' + address, {signal:controller.signal})
    }
    examples().then(data => { if (!controller.signal.aborted) setRows(data) })
      .catch(() => { /* Без импортированной главы остаётся исходный пример. */ })
    return () => controller.abort()
  }, [verse])
  const passage = rows.find(row => row.current.translation === verse.translation) ?? rows[0]
  const displayed = mode === 'range' ? passage?.current : mode === 'first' ? passage?.first : verse
  const options = passage && <div className="vt-group vt-examples" aria-label={uiText("Пример для проверки")}>
    <button type="button" aria-pressed={mode === 'current'} onClick={() => choose('current')}>{uiText("Текущий")}</button>
    <button type="button" aria-pressed={mode === 'range'} onClick={() => choose('range')}>{passage.current.reference}</button>
    {passage.first && <button type="button" aria-pressed={mode === 'first'}
      onClick={() => choose('first')}>{uiText("Первый стих")}</button>}
  </div>
  return {displayed:displayed ?? verse, options}
}
