import { closingQuote, uiText } from '../i18n.ts'
import { useState, useSyncExternalStore } from 'react'
import { Check, Pencil, X } from 'lucide-react'
import { surfaceNames, type Surface } from '../protocol'

const defaults = { audience: uiText("Экран для зала"), stage: uiText("Монитор сцены"), obs: 'OBS' }
const eventName = 'efir-output-names'
const key = (id: Surface) => 'efir-output-name-' + id

function subscribe(refresh: () => void) {
  window.addEventListener(eventName, refresh)
  window.addEventListener('storage', refresh)
  return () => {
    window.removeEventListener(eventName, refresh)
    window.removeEventListener('storage', refresh)
  }
}

function read(id: Surface) {
  return localStorage.getItem(key(id)) || defaults[id]
}

export function useOutputNames() {
  const audience = useSyncExternalStore(subscribe, () => read('audience'))
  const stage = useSyncExternalStore(subscribe, () => read('stage'))
  return { audience, stage, obs: defaults.obs }
}

export function useCompactNames() {
  const names = useOutputNames()
  return {
    audience: names.audience === defaults.audience ? surfaceNames.audience : names.audience,
    stage: names.stage === defaults.stage ? surfaceNames.stage : names.stage,
    obs: names.obs,
  }
}

export function OutputName({ id }: { id: 'stage' | 'audience' }) {
  const names = useOutputNames()
  const [draft, edit] = useState<string | null>(null)
  const [error, report] = useState('')
  const label = uiText("Подпись кнопки «") + surfaceNames[id] + closingQuote
  if (draft === null) return <button type="button" className="output-name" title={label}
    aria-label={label} onClick={() => { edit(names[id]); report('') }}>
    <Pencil size={13}/>{names[id]}
  </button>

  return <form className="output-name" onKeyDown={e => {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); edit(null) }
  }} onSubmit={e => {
    e.preventDefault()
    const value = draft.trim().replace(/\s+/g, ' ') || defaults[id]
    if (Object.keys(defaults).some(k => k !== id && read(k as Surface).toLowerCase() === value.toLowerCase())) {
      report(uiText("Подписи выходов должны отличаться."))
      return
    }
    localStorage.setItem(key(id), value)
    window.dispatchEvent(new Event(eventName))
    edit(null)
  }}>
    <input autoFocus maxLength={22} placeholder={defaults[id]} value={draft} aria-label={label}
      onChange={e => { edit(e.target.value); report('') }} onFocus={e => e.target.select()}/>
    <button type="submit" aria-label={uiText("Сохранить подпись")}><Check size={15}/></button>
    <button type="button" aria-label={uiText("Отмена подписи")} onClick={() => edit(null)}><X size={15}/></button>
    {error && <small role="alert">{error}</small>}
  </form>
}
