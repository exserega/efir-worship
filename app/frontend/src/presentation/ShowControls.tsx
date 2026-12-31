import { useState } from 'react'
import { protectionHint, useProtected } from './serviceGuard'
import { Play, Plus, Pencil, Trash2 } from 'lucide-react'
import { confirmRemoval } from '../transport/usage'
import type { ClearLayer, Command, ShowMacro, State } from '../protocol'

type Props = { state: State; enabled: boolean; command: (c: Command) => Promise<boolean> }
const names: Record<ClearLayer, string> = { slide: 'Слайд', scripture: 'Стих', media: 'Фон', message: 'Сообщение', stage_note: 'Подсказка сцене', prop: 'Оверлеи' }
const blankMacro = (): ShowMacro => ({ id: crypto.randomUUID(), name: '', layers: [] })

export function MacroPanel({ state, enabled, command }: Props) {
  const locked = useProtected()
  const [draft, edit] = useState<ShowMacro | null>(null)
  return <section className="show-palette"><h3>Макросы службы</h3>
    {state.macros?.map(m => <div className="preset-row" key={m.id}>
      <button className="button" disabled={!enabled} onClick={() => void command({ action: 'run_macro', macro_id: m.id })} title={'Снять слои · ' + m.layers.map(l => names[l]).join(', ')}><Play size={14}/>{m.name}</button>
      <button className="icon-button" disabled={!enabled} aria-label={'Изменить ' + m.name} onClick={() => edit(m)}><Pencil size={14}/></button>
      <button className="icon-button" disabled={!enabled || locked} title={locked ? protectionHint : undefined} aria-label={'Удалить ' + m.name} onClick={async () => { if (await confirmRemoval('Удалить макрос «' + m.name + '»?', 'macro', m.id)) void command({action:'delete_macro', macro_id:m.id}) }}><Trash2 size={14}/></button>
    </div>)}
    {draft ? <form onSubmit={async e => { e.preventDefault(); if (await command({ action: 'save_macro', macro: draft })) edit(null) }}>
      <label>Название<input autoFocus maxLength={100} required value={draft.name} onChange={e => edit({...draft, name:e.target.value})}/></label>
      <fieldset><legend>Какие слои снять</legend>{(Object.keys(names) as ClearLayer[]).map(l => <label key={l}><input type="checkbox" checked={draft.layers.includes(l)} onChange={e => edit({...draft, layers:e.target.checked ? [...draft.layers,l] : draft.layers.filter(x => x !== l)})}/>{names[l]}</label>)}</fieldset>
      <button className="button" disabled={!enabled || !draft.layers.length || !draft.name.trim()}>Сохранить макрос</button>
      <button type="button" className="button" onClick={() => edit(null)}>Отмена</button>
    </form> : <button className="add-show-macro" disabled={!enabled} onClick={() => edit(blankMacro())}><Plus size={28}/>Добавить макрос</button>}
  </section>
}

export function NotePanel({ stage, state, enabled, command }: Props & { stage: boolean }) {
  const layer = stage ? 'stage_note' : 'message'
  const active = state.program.layers?.[layer] ?? ''
  const [text, setText] = useState(active)
  return <section className="show-palette">{!stage && <h3>Сообщение залу и OBS</h3>}
    <label>{stage ? 'Общая подсказка для сцен' : 'Текст сообщения'}<textarea maxLength={240} value={text} onChange={e => setText(e.target.value)}/></label>
    <button className="button" disabled={!enabled || !text.trim()} onClick={() => void command({ action:'show_note',layer,text })}>Показать {stage ? 'на сцене':'сообщение'}</button>
    <button className="button" disabled={!enabled || !active} onClick={() => void command({ action:'show_note',layer,text:'' })}>Снять</button>
  </section>
}
