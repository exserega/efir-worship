import { Layers, Square, TriangleAlert } from 'lucide-react'
import type { useEditorHistory } from './useEditorHistory'

type History = ReturnType<typeof useEditorHistory>

export function SimilarControls({ history, saving }: { history: History; saving: boolean }) {
  const { similar, setLinked } = history
  const { enabled, pattern, peers, sessionOnly, skipped } = similar
  if (history.batchSelection.ids.size) return null
  const numbers = history.slides.flatMap((s, i) => peers.has(s.id) ? [i + 1] : [])
  const hint = 'Строки ' + pattern + '. ' + (numbers.length
    ? 'Оформление меняется вместе со слайдами № ' + numbers.join(', ') + '. Текст остаётся своим.'
    : 'Других подходящих слайдов нет.')
  const warning = sessionOnly ? 'Исключение действует до закрытия редактора' :
    skipped.length ? 'За краем кадра или перекрытие. Пропущены № ' + skipped.join(', ') : ''
  return <div className="similar-controls" role="group" aria-label="Оформление слайдов">
    <span className="similar-pattern" title={hint}>Строки {pattern}</span>
    <button type="button" aria-pressed={enabled} disabled={saving} title={hint}
      onClick={() => setLinked(true)}>
      <Layers size={14}/>Подобные · {peers.size + 1}
    </button>
    <button type="button" aria-pressed={!enabled} disabled={saving}
      title="Редактировать отдельно и исключить из общей правки на этом пульте"
      onClick={() => setLinked(false)}>
      <Square size={13}/>Только этот
    </button>
    {warning && <span role="status" title={warning} aria-label={warning}>
      <TriangleAlert size={15}/>{sessionOnly ? 'До выхода' : 'Пропущено · ' + skipped.length}
    </span>}
  </div>
}

export function SimilarMark({ similar, id }: { similar: History['similar']; id: string }) {
  if (similar.separate.has(id)) return <span className="similar-mark solo" title="Отдельное оформление">
    <Square size={12} aria-label="Только этот слайд"/>
  </span>
  if (!similar.enabled || !similar.peers.has(id)) return null
  return <span className="similar-mark" title="Оформление меняется вместе с текущим слайдом">
    <Layers size={14} aria-label="Подобный слайд"/>
  </span>
}
