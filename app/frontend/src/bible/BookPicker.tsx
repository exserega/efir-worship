import { uiText } from '../i18n.ts'
import { useDropdown } from './useDropdown'
import { BookOpen, ChevronDown, ChevronLeft, X } from 'lucide-react'
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { chapter, type Book, type Line } from '../transport/bible'
import { Contents, Numbers } from './Contents'
import './book-picker.css'

type Props = {
  shelf:Book[]; book:string; number:number; verse?:number; translation:string
  rows:Line[]; problem:string; retry:()=>void
  request?:object; choose:(book:string,chapter:number,verse?:number)=>void
}
const clean = (s:string) => s.toLowerCase().replaceAll('ё','е').replace(/[.\s]/g,'')

export function BookPicker({shelf,book,number,verse,translation,rows,problem,retry,request,choose}:Props) {
  const [visible, toggle] = useState(false)
  const [filter, search] = useState('')
  const [name, select] = useState('')
  const [num, go] = useState(0)
  const [verses, fill] = useState<number[]>([])
  const [failure, fail] = useState('')
  const [attempt, reload] = useState(0)
  const {root,panel} = useDropdown(visible,() => toggle(false))
  const field = useRef<HTMLInputElement>(null)
  const id = useId()
  const selected = shelf.find(b => b.name===name)
  const matches = shelf.filter(b => [b.name,b.short].some(s => clean(s).includes(clean(filter))))
  const current = [book,number || ''].join(' ').trim() + (verse ? ':'+verse : '')

  function show() {
    search('')
    select('')
    go(0)
    toggle(true)
  }
  function back() {
    if (num) go(0)
    else { select(''); search(''); field.current?.focus() }
  }
  function forward(b:string) {
    select(b)
    search('')
    go(0)
  }
  function finish(n?:number) {
    toggle(false)
    choose(name,num,n)
  }
  useEffect(() => { if (request) show(); else toggle(false) },[request])

  useEffect(() => {
    if (!visible || !num) return
    if (book===name && number===num && rows.length) {
      fill(rows.map(v => v.number))
      return
    }
    const c = new AbortController()
    chapter(translation,name,num,c.signal).then(result => {
      if (c.signal.aborted) return
      if (result.length) fill(result.map(v => v.number))
      else fail(uiText("В главе нет стихов."))
    }).catch(() => { if (!c.signal.aborted) fail(uiText("Не удалось открыть главу.")) })
    return () => c.abort()
  },[visible,num,name,attempt,translation,book,number,rows])

  useLayoutEffect(() => {
    if (!visible) return
    if (!name) field.current?.focus()
    else {
      const buttons = panel.current?.querySelectorAll<HTMLButtonElement>('.bw-numbers button')
      if (buttons?.length) (Array.from(buttons).find(b => b.ariaPressed==='true') ?? buttons[0]).focus()
    }
  },[visible,name,num,verses])

  return <div ref={root} className="bw-picker" onKeyDown={e => {
    if (visible && e.target instanceof HTMLButtonElement && e.target.closest('.bw-scroll')) {
      const group = e.target.parentElement!
      const columns = getComputedStyle(group).gridTemplateColumns.split(' ').length
      const step = ({ArrowLeft:-1,ArrowRight:1,ArrowUp:-columns,ArrowDown:columns} as Record<string,number>)[e.key]
      if (step) {
        e.preventDefault()
        const buttons = Array.from(panel.current!.querySelectorAll<HTMLButtonElement>('.bw-scroll button'))
        buttons[buttons.indexOf(e.target)+step]?.focus()
      }
    }
    if (visible && e.key==='Escape') {
      e.preventDefault()
      e.stopPropagation()
      toggle(false)
      field.current?.focus()
    }
  }}>
    <BookOpen size={15}/>
    <input ref={field} aria-label={uiText("Поиск по книгам")} placeholder={visible ? uiText("Название книги") : uiText("Выберите книгу")}
      value={visible ? filter : current} aria-expanded={visible} aria-controls={id}
      role="combobox" aria-haspopup="dialog" autoComplete="off"
      onClick={() => { if (!visible || name) show() }}
      onFocus={e => e.currentTarget.select()}
      onChange={e => { if (!visible || name) show(); search(e.target.value) }}
      onKeyDown={e => {
        if (e.key==='ArrowDown') {
          e.preventDefault()
          if (!visible) show()
          else panel.current?.querySelector<HTMLButtonElement>('.bw-scroll button')?.focus()
        }
        if (e.key==='Enter' && !e.repeat) {
          e.preventDefault()
          if (!visible) show()
          else if (matches.length) forward((matches.find(b => clean(b.short)===clean(filter)) ?? matches[0]).name)
        }
      }}/>
    <button type="button" aria-label={uiText("Выбрать книгу")} aria-expanded={visible} title={uiText("Книги, главы и стихи")}
      onClick={() => visible ? toggle(false) : show()}><ChevronDown size={16}/></button>
    <div className="bw-pop" ref={panel} popover="manual" role="dialog" aria-label={uiText("Выбор места Писания")} id={id}>
      {visible && <>
        <div className="bw-line bw-path">
          {selected && <button onClick={back} aria-label={uiText("Назад к выбору")}><ChevronLeft size={16}/></button>}
          <strong>{selected ? name + (num ? uiText(" · Глава ")+num : '') : uiText("Книги")}</strong>
          {!!num && <button onClick={() => finish()}>{uiText("Вся глава")}</button>}
          <button onClick={() => toggle(false)} aria-label={uiText("Закрыть оглавление")}><X size={15}/></button>
        </div>
        {!shelf.length ? <p>{problem || uiText("Открываю…")} {problem && <button onClick={retry}>{uiText("Повторить")}</button>}</p>
          : !selected ? matches.length ? <Contents books={matches} selected={book} choose={forward}/>
            : <p>{uiText("Нет такой книги в переводе")}</p>
          : !num ? <Numbers title={uiText("Глава")} numbers={selected.chapters} selected={book===name ? number : undefined}
            choose={n => { fill([]); fail(''); go(n) }}/>
          : failure ? <p>{failure} <button onClick={() => { fail(''); reload(i => i+1) }}>{uiText("Повторить")}</button></p>
          : !verses.length ? <p>{uiText("Открываю…")}</p>
          : <Numbers title={uiText("Стих")} numbers={verses} selected={book===name && number===num ? verse : undefined} choose={n => finish(n)}/>}
      </>}
    </div>
  </div>
}
