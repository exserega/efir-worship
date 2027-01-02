import { numberLabel, uiText } from '../../i18n.ts'
import { Layers, Square, TriangleAlert } from 'lucide-react'
import type { useEditorHistory } from './useEditorHistory'

type History = ReturnType<typeof useEditorHistory>

export function SimilarControls({ history, saving }: { history: History; saving: boolean }) {
  const { similar, setLinked } = history
  const { enabled, pattern, peers, sessionOnly, skipped } = similar
  if (history.batchSelection.ids.size) return null
  const numbers = history.slides.flatMap((s, i) => peers.has(s.id) ? [i + 1] : [])
  const hint = uiText("Строки ") + pattern + '. ' + (numbers.length
    ? uiText('Оформление меняется вместе со слайдами ') + numberLabel + numbers.join(', ') + uiText(". Текст остаётся своим.")
    : uiText("Других подходящих слайдов нет."))
  const warning = sessionOnly ? uiText("Исключение действует до закрытия редактора") :
    skipped.length ? uiText('За краем кадра или перекрытие. Пропущены ') + numberLabel + skipped.join(', ') : ''
  return <div className="similar-controls" role="group" aria-label={uiText("Оформление слайдов")}>
    <span className="similar-pattern" title={hint}>{uiText("Строки ")}{pattern}</span>
    <button type="button" aria-pressed={enabled} disabled={saving} title={hint}
      onClick={() => setLinked(true)}>
      <Layers size={14}/>{uiText("Подобные · ")}{peers.size + 1}
    </button>
    <button type="button" aria-pressed={!enabled} disabled={saving}
      title={uiText("Редактировать отдельно и исключить из общей правки на этом пульте")}
      onClick={() => setLinked(false)}>
      <Square size={13}/>{uiText("Только этот")}
    </button>
    {warning && <span role="status" title={warning} aria-label={warning}>
      <TriangleAlert size={15}/>{sessionOnly ? uiText("До выхода") : uiText("Пропущено · ") + skipped.length}
    </span>}
  </div>
}

export function SimilarMark({ similar, id }: { similar: History['similar']; id: string }) {
  if (similar.separate.has(id)) return <span className="similar-mark solo" title={uiText("Отдельное оформление")}>
    <Square size={12} aria-label={uiText("Только этот слайд")}/>
  </span>
  if (!similar.enabled || !similar.peers.has(id)) return null
  return <span className="similar-mark" title={uiText("Оформление меняется вместе с текущим слайдом")}>
    <Layers size={14} aria-label={uiText("Подобный слайд")}/>
  </span>
}
