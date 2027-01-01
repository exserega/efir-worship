import { uiText } from '../../i18n.ts'
import { useEffect, useRef, useState } from 'react'
import { ArrowDownUp } from 'lucide-react'
import type { Command, Output, State } from '../../protocol'
import { actualPair, label } from './types'
import { askLanguage, songLanguages } from './request'
import { TranslationEditor } from './TranslationEditor'
import './languages.css'

type Props = {state:State; enabled:boolean; command:(cmd:Command)=>Promise<boolean>; error:string}

function Picker({pair, codes, name, change, disabled, target}:{
  pair:string; codes:string[]; name:string; change:(value:string)=>void; disabled:boolean; target:string
}) {
  const [top,bottom] = pair.split('-')
  const select = (first:boolean) => <select aria-label={first?uiText("Основной язык"):uiText("Второй язык")}
    data-language={target+(first?'1':'2')} value={first?top:bottom||''}
    onChange={e=>change((first?[e.target.value,bottom]:[top,e.target.value]).filter(Boolean).join('-'))}>
    {!first && <option value="">{uiText("Нет")}</option>}
    {codes.map(c=><option key={c} value={c} disabled={c===(first?bottom:top)}>{label(c)}</option>)}
  </select>
  return <fieldset disabled={disabled} className="language-picker" aria-label={name} data-target={target}>
    <strong>{name}</strong>
    {select(true)}
    <button type="button" aria-label={uiText("Поменять местами")} disabled={!bottom}
      title={bottom ? uiText("Поменять местами")+(target==='program'?' · Alt+J':'') : uiText("Выберите второй язык")}
      onClick={()=>change(bottom+'-'+top)}><ArrowDownUp size={16}/></button>
    {select(false)}
    {bottom && <button type="button" onClick={()=>change(top)}>{uiText("Скрыть перевод")}</button>}
  </fieldset>
}

export function LanguageBar({state, enabled, command, error}:Props) {
  const {program, plan} = state
  const [edit, open] = useState(false)
  const [obs, showObs] = useState(false)
  const [notice, warn] = useState('')
  const root = useRef<HTMLDivElement>(null)
  const {item,data,pair,codes} = songLanguages(state)
  const several = codes.length>1
  const live = program.base?.languages
  const order = program.live_pair || program.base?.languages?.pair || ''
  const song = !!plan.length && plan.every(s=>s.kind==='song')
  function prepare(value:string) {
    if (item && enabled) void command({action:'library',operation:{kind:'item_languages',item_id:item.id,pair:value}})
  }
  function apply(surface:'program'|'obs', output:Output, value:string) {
    if (enabled && output.base_id) void command({action:'languages',surface,pair:value,slide_id:output.base_id,
      item_id:output.base_item_id??null,presentation_id:output.base_presentation_id??null})
  }
  useEffect(()=>{
    function shortcut(e:KeyboardEvent) {
      if (e.code!=='KeyJ' || !e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || e.repeat ||
          !live || !order.includes('-') || document.querySelector('dialog[open],[aria-modal="true"]') ||
          (e.target instanceof Element && e.target.closest('input,textarea,select,[contenteditable="true"]'))) return
      e.preventDefault()
      apply('program',program,order.split('-').reverse().join('-'))
    }
    function menu(e:Event) {
      const request = (e as CustomEvent).detail
      if (request.id!==item?.id) return
      if (!several || request.label===askLanguage) {open(true); return}
      if (request.label===uiText("Без перевода")) prepare(pair.split('-')[0])
      else if (request.label===uiText("Поменять местами")) {
        if (pair.includes('-')) prepare(pair.split('-').reverse().join('-'))
        else warn(uiText("Сначала выберите второй язык"))
      } else {
        const index = request.label===uiText("Основной язык")?1:2
        const select = root.current?.querySelector<HTMLSelectElement>('[data-language="item'+index+'"]')
        select?.focus()
        try { select?.showPicker?.() } catch { /* При потере активации остаётся фокус. */ }
      }
    }
    window.addEventListener('keydown',shortcut,true)
    window.addEventListener('efir-language',menu)
    return ()=>{window.removeEventListener('keydown',shortcut,true);window.removeEventListener('efir-language',menu)}
  })
  // Полоса нужна, когда языки можно переключать. Открыть окно всегда можно кнопкой в заголовке.
  const prepared = song && several && item
  if (!prepared && !live && !edit && !notice) return null
  function outputPicker(target:'program'|'obs', output:Output, name:string) {
    const lang = output.base?.languages
    if (!lang) return null
    const desired = output.live_pair || lang.pair
    const available = [...new Set([...desired.split('-'),...Object.keys(lang.phrase.texts)])]
    const actual = actualPair(lang,desired)
    return <>
      <Picker pair={desired} codes={available} target={target} name={name} disabled={!enabled}
        change={value=>apply(target,output,value)}/>
      {actual!==desired && <span role="status">{uiText("Неполная фраза · ")}{actual && label(actual)}</span>}
    </>
  }
  return <div className="language-bar" ref={root}>
    {live && outputPicker('program',program,state.armed?uiText("В эфире"):uiText("Программа"))}
    {live && state.armed && state.outputs.obs.enabled && state.outputs.obs.base?.languages &&
      <button type="button" aria-expanded={obs} onClick={()=>showObs(!obs)}>OBS</button>}
    {obs && state.armed && state.outputs.obs.enabled && outputPicker('obs',state.outputs.obs,'OBS')}
    {prepared && <Picker pair={pair} codes={codes}
      disabled={!enabled} target="item" name="Подготовка" change={prepare}/>}
    {notice && <button type="button" onClick={()=>warn('')}>{notice} ×</button>}
    {edit && <TranslationEditor state={state} command={command} error={error} close={()=>open(false)}/>}
  </div>
}
