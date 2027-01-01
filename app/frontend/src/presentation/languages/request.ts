import { uiText } from '../../i18n.ts'
import type { State } from '../../protocol'

/** Команда открывает окно со словами на всех языках песни. */
export const askLanguage = uiText("Языки песни")

export function openLanguages(id:string | undefined, label=askLanguage) {
  window.dispatchEvent(new CustomEvent('efir-language',{ detail:{ id,label } }))
}

export function songLanguages({ library,plan }:Pick<State,'library' | 'plan'>) {
  const item = library?.items.find(i => i.id === library.item_id)
  const data = plan.find(s => s.languages)?.languages
  const pair = item?.song_pair || data?.pair || ''
  const codes = [...new Set([...plan.flatMap(s => Object.keys(s.languages?.phrase.texts ?? {})),...pair.split('-')])].filter(Boolean)
  return { item,data,pair,codes }
}
