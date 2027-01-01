import { uiText } from '../../i18n.ts'
import { Languages } from 'lucide-react'
import type { State } from '../../protocol'
import { askLanguage, openLanguages, songLanguages } from './request'
import { label } from './types'

export function LanguageButton({ state,enabled }:{ state:State; enabled:boolean }) {
  if (!state.plan.length || state.plan.some(s => s.kind !== 'song')) return null
  const { item,codes } = songLanguages(state)
  const several = codes.length > 1
  return <button type="button" className="icon-button language-entry" aria-label={askLanguage} disabled={!enabled}
    title={several ? uiText("Языки песни · ")+codes.map(label).join(', ')+uiText(". Открыть слова и перевод") : uiText("Языки песни · добавить перевод")}
    onClick={() => openLanguages(item?.id)}><Languages size={16}/>{several && <span>{codes.length}</span>}</button>
}
