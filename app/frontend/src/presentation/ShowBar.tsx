import { uiText } from '../i18n.ts'
import { ChevronLeft, ChevronRight, Undo2 } from 'lucide-react'
import { KeyCap } from './KeyCap'
import { keyName, useShowKeyChoice } from './showKeyChoice'
import type { ShowStep } from './useShowStep'
import type { SystemKeys } from './useSystemKeys'
import './show-bar.css'

// Главные действия показа. Подпись «Дальше» заранее называет то, что выйдет на экран.
// Клавиши подписаны, пока они действуют из любой программы.
export function ShowBar({ step, keys, enabled }: { step: ShowStep; keys?: SystemKeys; enabled: boolean }) {
  const { next, previous, restore, end } = step
  const chosen = useShowKeyChoice().keys
  function hint(key: string) {
    const name = keyName(key)
    if (!keys) return uiText(" или ") + name
    return keys.busy.includes(key) ? '. ' + name + uiText(" занята другой программой") : uiText(" или ") + name + uiText(" из любой программы")
  }
  function label(key: string) {
    return keys && <kbd aria-hidden="true" data-key={key} data-busy={keys.busy.includes(key) || undefined}><KeyCap name={key}/></kbd>
  }
  return <div className="show-bar" role="group" aria-label={uiText("Ход показа")}>
    <button type="button" className="show-restore" disabled={!enabled || !restore} onClick={restore?.run}
      title={restore ? uiText("Вернуть на экран · ") + restore.label + ' · Ctrl+Backspace' : uiText("Показ ещё не менялся")}>
      <Undo2 size={16}/><span>{uiText("Вернуть")}<br/>{uiText("как было")}</span></button>
    <button type="button" className="show-previous" disabled={!enabled || !previous} onClick={previous?.run}
      aria-label={previous ? uiText("Назад · ") + previous.label : uiText("Назад")}
      title={previous ? uiText("Назад · ") + previous.label + ' · ←, PageUp' + hint(chosen.previous) : uiText("Раньше ничего нет")}>
      <span className="show-key"><ChevronLeft size={20}/>{label(chosen.previous)}</span></button>
    <button type="button" className="show-next" disabled={!enabled || !next} onClick={next?.run}
      aria-label={next ? (next.prepared ? uiText("Показать · ") : uiText("Дальше · ")) + next.label : uiText("Дальше · ") + end}
      title={next ? uiText("Показать · ") + next.label + uiText(" · пробел, →, PageDown") + hint(chosen.next) : end}>
      <span className="show-label"><strong>{next?.prepared ? uiText("Показать") : uiText("Дальше")}</strong><small>{next?.label ?? end}</small></span><span className="show-key"><ChevronRight size={20}/>{label(chosen.next)}</span></button>
  </div>
}
