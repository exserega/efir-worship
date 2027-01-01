import { uiText } from '../../i18n.ts'
import { CopyPlus, ListChecks, MonitorPlay, Theater, Trash2, X } from 'lucide-react'
import type { Slide } from '../../protocol'
import type { Action } from './EditorMenu'
import { SectionMenu } from './SectionMenu'

export function StageTools({ hall, setHall, rehearse, check, issues, checking }: {
  hall: boolean
  setHall: (on: boolean) => void
  rehearse: () => void
  check?: () => void
  issues: number
  checking: boolean
}) {
  return <div className="stage-tools">
    <button type="button" className="button" aria-label={uiText("Как в зале")} aria-pressed={hall} title={uiText("Показать под текстом фон песни вместо клетки")}
      onClick={() => setHall(!hall)}><Theater size={16}/><span>{uiText("Как в зале")}</span></button>
    <button type="button" className="button" aria-label={uiText("Прогон")} title={uiText("Пролистать песню на весь экран. В зал ничего не выводится")}
      onClick={rehearse}><MonitorPlay size={16}/><span>{uiText("Прогон")}</span></button>
    {check && <button type="button" className="button" aria-label={uiText("Проверка")} aria-pressed={checking} title={issues ? uiText("Замечаний · ") + issues : uiText("Замечаний нет")}
      onClick={check}><ListChecks size={16}/><span>{uiText("Проверка")}</span>{issues > 0 && <b>{issues}</b>}</button>}
  </div>
}

export function SelectionBar({ slides, selected, ids, saving, bulk, section, clear }: {
  slides: Slide[]
  selected: Slide
  ids: Set<string>
  saving: boolean
  bulk: (key: string) => Action | undefined
  section: (ids: Set<string>, name: string) => void
  clear: () => void
}) {
  const all = new Set([selected.id, ...ids])
  const copy = bulk('Ctrl+D'), remove = bulk('Delete')
  return <div className="selection-bar" role="group" aria-label={uiText("Выбранные слайды")}>
    <strong>{uiText("Выбрано ")}{all.size}</strong>
    <SectionMenu slides={slides} at={slides.indexOf(selected)} marked={all} label={uiText("Раздел")} disabled={saving} choose={section}/>
    <button type="button" className="button" disabled={saving || !copy || copy.disabled} onClick={copy?.run}><CopyPlus size={15}/>{uiText("Дублировать")}</button>
    <button type="button" className="button" disabled={saving || !remove || remove.disabled} onClick={remove?.run}><Trash2 size={15}/>{uiText("Удалить")}</button>
    <button type="button" className="icon-button" aria-label={uiText("Сбросить выделение")} title={uiText("Сбросить выделение (Esc)")} onClick={clear}><X size={16}/></button>
  </div>
}
