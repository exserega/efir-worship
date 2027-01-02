import { numberLabel, uiText } from '../i18n.ts'
import { useLayoutEffect, useRef, useState } from 'react'
import { Plus, Trash2, X } from 'lucide-react'
import type { Slide, State } from '../protocol'
import { SlideTransitions, rememberTransition } from './SlideTransitions'
import { withTicker, SlideTickerSettings } from './SlideTickerSettings'
import { SlideLayouts } from './SlideLayouts'
import { useBackdrop } from './useBackdrop'
import { worship } from './themes/worship'
import './slide-show.css'
import { capture, songs } from './themes/layouts'
import { SlideActions } from './SlideActions'
import { assignGroup, basicView, builtins, sections, type Mark, type Theme, type Section, type Tool } from './slideTools'
import type { useSlideTools } from './useSlideTools'

type Tools = ReturnType<typeof useSlideTools>
const titles = { ticker:uiText("Бегущая строка"), layout:uiText("Макет и тема"), deckTransition:uiText("Переходы"), groups:uiText("Группы"), labels:uiText("Ярлыки"), themes:uiText("Мои темы"), hotkey:uiText("Горячая клавиша"), delay:uiText("Автопереход"), transition:uiText("Переходы"), group:uiText("Группа"),
  label:uiText("Ярлык"), theme:uiText("Создать тему из выбранного"), create:uiText("Создать тему") }

export function SlideSettings({ settings, tools, state, error, enabled }: {
  settings: { item:Slide; tool:Tool; before:Slide[] }; tools:Tools; state:State; error:string; enabled:boolean
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const { item:original, tool, before } = settings
  const [item, change] = useState(() => tool === 'ticker' ? withTicker(original) : original)
  const label = tool === 'label'
  const mark = tool === 'group' || label
  const theme = tool === 'theme'
  const [name, rename] = useState(label ? item.label ?? '' : tool === 'group' ? item.section : '')
  const [color, tint] = useState((label ? item.label_color : item.style?.section_color) || '#287bc2')
  const transition = tool === 'transition' || tool === 'deckTransition'
  const [all, scope] = useState(tool === 'deckTransition')
  const [reserved, warn] = useState('')
  const backdrop = useBackdrop(() => { if (!busy) tools.close() })
  const [delay, setDelay] = useState(String(item.actions?.delay || 5))
  const [busy, pending] = useState(false)
  const view = item.view ?? basicView
  const title = tool in sections ? uiText("Действия при показе") : titles[tool as keyof typeof titles]
  const index = before.findIndex(s => s.id === item.id)
  const presets = tools.presets
  const config = tool === 'groups' ? 'group' : tool === 'labels' ? 'label' : tool === 'themes' ? 'theme' : null
  const [entries, configure] = useState<Array<Mark | Theme>>(() => config ? presets[config] : [])
  const names = entries.map(e => e.name.trim().toLowerCase())
  const conflict = item.hotkey && before.findIndex(s => s.id !== item.id && s.hotkey === item.hotkey)
  const invalid = reserved || (config && (names.includes('') || new Set(names).size !== names.length) ?
    uiText("Введите разные названия без пустых строк") : tool === 'hotkey' && typeof conflict === 'number' && conflict >= 0 ? uiText('Эта клавиша назначена слайду ') + numberLabel + (conflict+1) :
    (theme || mark) && !name.trim() ? uiText("Введите название") :
    (theme ? [name] : config === 'theme' ? names : []).some(n =>
      [...builtins,...songs,...worship,...(theme ? presets.theme : [])].some(t => t.name.toLowerCase() === n.trim().toLowerCase()))
      ? uiText("Это название уже используется") : '')
  useLayoutEffect(() => {
    const node = dialog.current!
    node.showModal()
    node.querySelector<HTMLInputElement>('input:not([type=checkbox],[type=color])')?.focus()
    return () => node.close()
  }, [])

  async function submit() {
    if (!enabled || busy || invalid) return
    if (config) {
      if (tools.store({ ...presets, [config]:entries.map(e => ({ ...e,name:e.name.trim() })) })) tools.close()
      return
    }
    const value = name.trim()
    if (theme) {
      const next = { name:value, ...capture(item) }
      if (tools.store({ ...presets, theme:[...presets.theme, next] })) tools.close()
      return
    }
    const tag = { name:value, color }
    const updated = tool === 'delay' ? { ...item, actions:{ ...item.actions, delay:Number(delay) } } :
      label ? { ...item, label:value, label_color:color } : { ...item }
    if (tool === 'ticker' && updated.view?.ticker && updated.style?.composition) {
      const layout = updated.style.composition
      updated.style = { ...updated.style,composition:{ ...layout,primary:{...layout.primary,motion_keep:false},
        additional:layout.additional.map(box => ({...box,motion_keep:false})) } }
    }
    const list = transition && all ? before.map(s => ({ ...s, view:{ ...s.view ?? basicView,
      transition:view.transition, duration:view.duration || 500 } })) : tool === 'group' ? assignGroup(before,item,tag) : before.map(s => s.id === item.id ? updated : s)
    pending(true)
    try {
      const ok = await tools.save(list,before)
      if (ok && transition) rememberTransition(view.transition)
      if (ok && mark) {
        const items = presets[tool]
        const next = items.some(t => t.name === value) ? items.map(t => t.name === value ? tag : t) : [...items,tag]
        tools.store({ ...presets, [tool]:next })
      }
    } finally { pending(false) }
  }

  const hint = error || tools.notice || (!enabled && !busy ? uiText("Нет связи. Черновик сохранён в окне.") : invalid)
  return <dialog {...backdrop} data-tool={tool} ref={dialog} aria-label={title} className="slide-settings" onKeyDown={e => e.stopPropagation()}
    onCancel={e => { e.preventDefault(); if (!busy) tools.close() }}>
    <form onSubmit={e => { e.preventDefault(); void submit() }}>
      <header><strong>{title}</strong><span>{index+1} · {item.title}</span>
        <button className="icon-button" type="button" disabled={busy} aria-label={uiText("Закрыть")} onClick={tools.close}><X size={16}/></button>
      </header>
      <div className="slide-fields">
        {config && <>
          <small>{uiText("Настройки меню этого пульта. Уже оформленные слайды сохранят свой вид.")}</small>
          {entries.map((entry,i) => <div className="slide-preset" key={i}>
            {'color' in entry && <input type="color" aria-label={uiText("Цвет ") + (i+1)} value={entry.color}
              onChange={e => configure(entries.map((v,j) => i === j ? { ...v,color:e.target.value } : v))}/>}
            <input aria-label={uiText("Название ") + (i+1)} maxLength={config === 'label' ? 60 : 100} required value={entry.name}
              onChange={e => configure(entries.map((v,j) => i === j ? { ...v,name:e.target.value } : v))}/>
            <button type="button" className="button" aria-label={uiText("Удалить из меню ") + entry.name}
              onClick={() => configure(entries.filter((_,j) => i !== j))}><Trash2 size={14}/></button>
          </div>)}
          {config !== 'theme' ? <button type="button" className="button"
            onClick={() => configure([...entries,{ name:'',color:'#287bc2' }])}><Plus size={15}/>{uiText("Добавить")}</button> :
            !entries.length && <small>{uiText("Создайте тему из слайда через меню «Темы».")}</small>}
        </>}
        {tool in sections && <SlideActions item={item} initial={tool as Section} state={state} change={change}/>}
        {tool === 'hotkey' && <>
          <label className="key-capture">{uiText("Клавиша показа")}<input readOnly value={item.hotkey ?? ''} placeholder="—"
            onKeyDown={e => {
              if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || e.repeat) return
              const key = e.code.replace(/^(Key|Digit)/,'')
              if (['B','F','L'].includes(key)) {
                warn(key + uiText(" занята · ") + (key === 'B' ? uiText("Затемнение") : key === 'F' ? uiText("Удержание") : uiText("Логотип")))
                return
              }
              if (/^[A-Z0-9]$/.test(key) || ['Backspace','Delete'].includes(key)) warn('')
              if (/^[AC-EG-KM-Z0-9]$/.test(key)) change({ ...item,hotkey:key })
              if (['Backspace','Delete'].includes(key)) change({ ...item,hotkey:'' })
            }}/></label>
          <small>{uiText("Нажмите A–Z или 0–9 в любой раскладке.")}</small>
          <button type="button" className="button" onClick={() => { warn(''); change({ ...item,hotkey:'' }); dialog.current?.querySelector('input')?.focus() }}>{uiText("Снять назначение")}</button>
        </>}
        {tool === 'delay' && <>
          <label>{uiText("До следующего слайда, с")}<input type="number" required min={0} max={86400} value={delay}
            onChange={e => setDelay(e.target.value)}/></label>
          <div className="show-intervals">{[5,10,15,20].map(s => <button type="button" className="button"
            aria-pressed={delay === String(s)} key={s} onClick={() => setDelay(String(s))}>{s}{uiText(" с")}</button>)}</div>
          <small>{uiText("После показа программа сама перейдёт на следующий включённый слайд этой презентации. 0 отключает переход.")}</small>
          <button className="button" type="button" onClick={() => setDelay('0')}>{uiText("Отключить")}</button>
        </>}
        {tool === 'ticker' && <SlideTickerSettings item={item} change={change}/>}
        {transition && <SlideTransitions item={item} change={change} all={all} scope={scope}/>}
        {tool === 'layout' && <SlideLayouts item={item} original={original} change={change}
          presets={presets} store={tools.store}/>}
        {(theme || mark) && <>
          <label>{uiText("Название")}<input required maxLength={label ? 60 : 100} value={name} onChange={e => rename(e.target.value)}/></label>
          {mark && <><label>{uiText("Цвет")}<input type="color" value={color} onChange={e => tint(e.target.value)}/></label>
            <small>{label ? uiText("Подпись только на этой миниатюре.") : uiText("От выбранного слайда до следующей группы.")}{uiText(" Название и цвет останутся в меню этого пульта.")}</small></>}
          {theme && <small>{uiText("Тема останется на этом пульте. Для подбора макета откройте «Темы» на верхней панели.")}</small>}
        </>}
      </div>
      {hint && <p role="alert">{hint}</p>}
      <footer>
        <button className="button" type="button" disabled={busy} onClick={tools.close}>{uiText("Отмена")}</button>
        <button className="button primary" disabled={busy || !enabled || !!invalid}>{busy ? uiText("Сохраняем…") : theme ? uiText("Создать") : uiText("Сохранить")}</button>
      </footer>
    </form>
  </dialog>
}
