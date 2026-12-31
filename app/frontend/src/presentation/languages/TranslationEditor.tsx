import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { SongCanvas } from '../../display/SongCanvas'
import { readPhrases, sendPhrases, type Source } from '../../transport/phrases'
import type { Command, Slide, State } from '../../protocol'
import { combine, compare, rowsFrom, setText, split, type Row } from './draft'
import { languageSlides } from './layout'
import { defaultPair, label, type Phrase } from './types'

type Props = {state:State; command:(cmd:Command)=>Promise<boolean>; error:string; close:()=>void}
const words = (p:Phrase)=>Object.entries(p.texts).map(([code,text])=>label(code)+' · '+text).join('\n')

export function TranslationEditor({state,command,error,close}:Props) {
  const modal=useRef<HTMLDialogElement>(null)
  const [start]=useState(state)
  const pid=start.library!.presentation_id!
  const key='efir.phrases.v1.'+start.library_id+'.'+pid
  const [source,load]=useState<Source>()
  const [rows,update]=useState(()=>rowsFrom(start.plan))
  const [undo,remember]=useState<Row[][]>([])
  const [recovery,recover]=useState<Row[]>()
  const [index,select]=useState(0)
  const [order,prefer]=useState(start.plan[0].languages?.pair||'')
  const [notice,report]=useState('')
  const [preview,show]=useState<Slide>()
  const [problem,fail]=useState('')
  const [busy,wait]=useState(false)
  const [sending,review]=useState(false)
  const [verified,verify]=useState(false)
  const [leaving,leave]=useState(false)
  const offsets=useRef<Record<string,number>>({})
  const row=rows[index], phrase=row.phrase
  const original=phrase.original
  const langs=[...new Set(['ru','kk','en','ky', ...rows.flatMap(r=>Object.keys(r.phrase.texts))])]
  const pair=order||defaultPair(rows.map(r=>r.phrase))
  const remote=source?.phrases?.find(p=>p.id===phrase.id)
  const {merged,conflicts,base}=compare(row,remote)
  const changed=JSON.stringify(base)!==JSON.stringify(remote) && !!remote
  const needsCheck=!!source?.stale || rows.some(r=>!r.slide?.languages || r.origins?.length)
  const draft={sourceHash:source?.sourceHash||start.plan[0].languages?.sourceHash||'',
    revision:source?.revision??start.plan[0].languages?.revision??0, phrases:rows.map(r=>r.phrase)}
  useLayoutEffect(()=>{
    const dialog=modal.current!
    dialog.showModal()
    return ()=>dialog.close()
  },[])
  useEffect(()=>{
    void readPhrases(pid).then(load).catch(()=>report('Источник недоступен. Можно сохранить локально.'))
    try {
      const saved=JSON.parse(localStorage.getItem(key)||'null')
      if (saved && JSON.stringify(saved.before)===JSON.stringify(start.plan)) recover(saved.rows)
      else if (saved) report('Презентация менялась. Восстановление поверх новых слайдов отключено.')
    } catch {report('Не удалось прочитать местный черновик.')}
  },[])
  useEffect(()=>{
    let active=true
    const timer=setTimeout(()=>{
      languageSlides({...draft,phrases:[phrase]},start.title,[row.slide],pair).then(([s])=>{
        if (active) { show(s);fail('') }
      }).catch(e=>{if(active){show(undefined);fail(e.message)}})
    },100)
    return ()=>{active=false;clearTimeout(timer)}
  },[row,pair])
  function change(next:Row[],back=false) {
    remember(back?undo.slice(0,-1):[...undo.slice(-39),rows])
    update(next)
    verify(false)
    recover(undefined)
    select(Math.min(index,next.length-1))
    report('')
    try {localStorage.setItem(key,JSON.stringify({before:start.plan,rows:next}))}
    catch {report('Черновик не записан. Сохраните перед выходом.')}
  }
  function applyArrangement(upstream:Phrase[]) {
    const remaining=[...rows]
    const ordered=upstream.map(p=>{
      const found=remaining.findIndex(r=>r.phrase.id===p.id)
      if (found<0) return {phrase:p}
      return remaining.splice(found,1)[0]
    })
    // Не теряем продолжения и действия, которые могли быть добавлены только на этом ПК.
    change([...ordered,...remaining])
    select(0)
    report('Порядок взят из Agape. Несопоставленные местные кадры оставлены в конце. Проверьте результат.')
  }
  function patch(value:Phrase) {
    change(rows.map(r=>r.phrase.id===phrase.id ? {...r,phrase:value}:r))
  }
  function structural(fn:()=>Row[]) {
    try {change(fn());offsets.current={}}
    catch (e) {report((e as Error).message)}
  }
  function discard() {
    try {localStorage.removeItem(key)} catch { /* Сохранение не зависит от браузера. */ }
    close()
  }
  function exit() {
    if (!undo.length && !order) close()
    else leave(true)
  }
  async function save(send=false) {
    wait(true)
    try {
      const slides=await languageSlides(draft,start.title,rows.map(r=>r.slide),pair)
      if (send) {
        await sendPhrases(pid,draft)
        review(false)
        report('Перевод отправлен. Обновите Agape перед следующей отправкой.')
        load({...source,writable:false})
        return
      }
      slides.forEach((s,i)=>{
        s.languages!.origins=rows[i].origins
        s.languages!.source=source?.phrases?.find(p=>p.id===rows[i].phrase.id) || rows[i].slide?.languages?.source
      })
      if (await command({action:'save_deck',presentation_id:pid,before:start.plan,slides})) discard()
      else report('Не удалось сохранить. Черновик оставлен в этом окне.')
    } catch (e) {report((e as Error).message)}
    finally {wait(false)}
  }
  const upstream=source?.phrases
  const unreviewed=!!upstream?.length && (upstream.length!==rows.length || rows.some((r,i)=>
    r.phrase.id!==upstream[i].id || JSON.stringify(r.slide?.languages?.source)!==JSON.stringify(upstream[i])))
  const locked=busy || ((needsCheck || unreviewed) && !verified)
  return <dialog className="phrase-dialog" aria-label="Языки песни" ref={modal}
    onCancel={e=>{e.preventDefault(); if (!busy) sending?review(false):exit()}} onKeyDown={e=>e.stopPropagation()}>
    <header><strong>{start.title} · {sending?'Отправка в Agape':'Языки песни'}</strong>
      <button type="button" disabled={busy} onClick={()=>sending?review(false):exit()}>Закрыть</button></header>
    {recovery && <button type="button" onClick={()=>change(recovery)}>Восстановить черновик</button>}
    {sending ? <><p>Общий каталог · {source?.songId} · версия {draft.revision}. Оформление останется на пульте.</p>
      {rows.map(({phrase:p},i)=><pre key={i}>{i+1}. {p.section}{'\n'}{words(p)}</pre>)}
      <button type="button" disabled={busy} onClick={()=>save(true)}>Подтвердить отправку</button></> : <>
      <div className="phrase-tools">
        <select aria-label="Кадр" value={index} onChange={e=>{select(+e.target.value);offsets.current={}}}>
          {rows.map(({phrase:p},i)=><option key={i} value={i}>{i+1} · {p.section} · {Object.keys(p.texts).map(label).join('/')}</option>)}
        </select>
        <label>Оригинал <select value={original} onChange={e=>patch({...phrase,original:e.target.value})}>
          {langs.map(c=><option key={c} value={c}>{label(c)}</option>)}</select></label>
        <label>Песня <select value={pair} onChange={e=>prefer(e.target.value)}>
          {langs.flatMap(a=>['',...langs.filter(b=>a!==b)].map(b=>{
            const code=b?a+'-'+b:a
            return <option key={code} value={code}>{[a,b].filter(Boolean).map(label).join(' / ')}</option>
          }))}</select></label>
        <button type="button" disabled={!undo.length} onClick={()=>change(undo.at(-1)!,true)}>Отменить</button>
      </div>
      <div className="phrase-work">
        <div className="phrase-fields">{langs.map(c=><div key={c}>
          <label>{label(c)}<textarea aria-label={label(c)} rows={4} value={phrase.texts[c]||''} maxLength={1600}
            onSelect={e=>{offsets.current[c]=e.currentTarget.selectionStart}}
            onChange={e=>patch(setText(phrase,c,e.target.value))}/></label>
          {rows[index+1]?.phrase.texts[c] && rows[index+1].phrase.original!==c &&
            <button type="button" onClick={()=>structural(()=>combine(rows,index,c))}>Присоединить {label(c)} из следующей</button>}
        </div>)}</div>
        <div>
          <div className="phrase-preview">{preview?.style?.composition &&
            <SongCanvas layout={preview.style.composition} text={preview.text}/>}</div>
          {problem && <p role="alert">{problem}</p>}
          {phrase.id && rows.filter(r=>r.phrase.id===phrase.id).length>1 && <p>Правка затронет все повторы этой фразы.</p>}
        </div>
      </div>
      <div className="phrase-tools">
        <button type="button" onClick={()=>structural(()=>split(rows,index,offsets.current))}>Разделить по курсорам</button>
        <button type="button" disabled={!rows[index+1]} onClick={()=>structural(()=>combine(rows,index))}>Объединить со следующей</button>
        {base && <button type="button" onClick={()=>patch(base)}>Восстановить исходную фразу</button>}
      </div>
      {unreviewed && <details><summary>Изменился состав или текст фраз Agape · сверить порядок</summary>
        <button type="button" onClick={()=>applyArrangement(upstream!)}>Взять порядок и новые фразы, сохранить местные</button>
        {upstream?.map((p,i)=><pre key={i}>{i+1}. {p.section}{'\n'}{words(p)}</pre>)}
      </details>}
      {source?.text && <details open={changed || !!source.stale}><summary>Сравнить с Agape · версия {source.revision}</summary>
        {base && <pre>Было{'\n'}{words(base)}</pre>}
        <pre>{remote ? words(remote) : source.text}</pre>
        {conflicts.length>0 && <p role="alert">Оба автора изменили {conflicts.map(label).join(', ')}. Сравните оба текста.</p>}
        {!remote && !!upstream?.length && <label>Привязать к фразе Agape <select value="" onChange={e=>{
          const p=upstream[+e.target.value]
          if (p) patch({...phrase,id:p.id,section:p.section,sectionId:p.sectionId})
        }}>
          <option value="" disabled>Выберите после сверки</option>
          {upstream.map((p,i)=><option key={i} value={i}>{i+1} · {p.texts[p.original].slice(0,48)}</option>)}
        </select></label>}
        {remote && <button type="button" onClick={()=>patch(remote)}>Взять фразу Agape</button>}
        {merged!==phrase && <button type="button" onClick={()=>patch(merged)}>Применить независимые правки</button>}
      </details>}
      {(needsCheck || unreviewed) && <p><label><input type="checkbox" checked={verified} onChange={e=>verify(e.target.checked)}/>
        Проверены языки, слова и соответствие всех фраз</label></p>}
      {leaving && <p>Сохранить изменения перед выходом? <button onClick={discard}>Выйти без сохранения</button>
        <button onClick={()=>leave(false)}>Продолжить правку</button></p>}
      <footer>
        <button type="button" className="primary" disabled={locked} onClick={()=>save()}>Сохранить на пульте</button>
        {source?.writable && <button type="button" disabled={locked} onClick={()=>review(true)}>Отправить перевод в Agape</button>}
      </footer>
    </>}
    {(notice||error) && <p role="alert">{notice} {error}</p>}
  </dialog>
}
