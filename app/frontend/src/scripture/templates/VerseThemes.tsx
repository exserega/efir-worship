import { uiText } from '../../i18n.ts'
import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { BookmarkPlus, ChevronLeft, ChevronRight, Trash2 } from 'lucide-react'
import type { ScriptureText, Surface, VerseTemplate } from '../../protocol'
import { VerseCanvas } from '../../display/VerseCanvas'
import { versePresets } from './versePresets'
import { frameHeight } from '../../display/audienceShape'
import './themes.css'

type Saved = Record<string,VerseTemplate>

function read(key:string): Saved {
  try {
    const data = JSON.parse(localStorage.getItem(key) || '{}')
    return Object.fromEntries(Object.entries(data as Saved).filter(([,t]) =>
      t?.composition?.primary && Array.isArray(t.composition.additional)))
  } catch { return {} }
}

const ThemeCard = memo(function ThemeCard({theme,verse,surface}: {
  theme:VerseTemplate; verse:ScriptureText; surface:Surface
}) {
  const frame = theme.composition
  return <span className="vs-swatch" aria-hidden="true"
    style={{aspectRatio:frame ? frame.width / frame.height : 1920 / frameHeight(surface)}}>
    <VerseCanvas layout={theme} verse={verse} surface={surface}/>
  </span>
})

export function VerseThemes({value,verse,surface,apply,preview}: {
  preview:(sample?:{name:string;theme:VerseTemplate}) => void
  value:VerseTemplate; verse:ScriptureText; surface:Surface; apply:(template:VerseTemplate) => void
}) {
  const storage = 'efir.verse.styles.' + surface
  const presets = useMemo(() => versePresets(surface),[surface,frameHeight(surface)])
  const [styles, save] = useState(() => read(storage))
  const [name, rename] = useState('')
  const [warning, warn] = useState('')
  const [tab, switchList] = useState<'clear'|'solid'|'mine'>('clear')
  const mine = tab==='mine'
  const track = useRef<HTMLDivElement>(null)
  const key = name.trim()
  const exists = Object.hasOwn(styles,key)
  const saved = Object.keys(styles).length
  const items = useMemo(() => tab==='mine' ? styles : Object.fromEntries(
    Object.entries(presets).filter(([,t]) => (t.background_enabled===false)===(tab==='clear'))
  ),[tab,styles,presets])
  const [edges, setEdges] = useState({start:true,end:false})
  useLayoutEffect(() => {
    const row = track.current!
    function update() {
      const start = row.scrollLeft<1
      const end = row.scrollLeft+row.clientWidth >= row.scrollWidth-1
      setEdges(prev => prev.start===start && prev.end===end ? prev : {start,end})
    }
    const observer = new ResizeObserver(() => {
      const card = row.querySelector<HTMLElement>('[aria-pressed=true]')
      if (card && (card.offsetLeft < row.scrollLeft || card.offsetLeft+card.offsetWidth > row.scrollLeft+row.clientWidth)) {
        row.scrollLeft = card.offsetLeft
      }
      update()
    })
    observer.observe(row)
    row.addEventListener('scroll',update)
    update()
    return () => {
      observer.disconnect()
      row.removeEventListener('scroll',update)
    }
  },[items])
  function view(next:typeof tab) {
    preview(undefined)
    switchList(next)
    if (track.current) track.current.scrollLeft = 0
  }
  function persist(next:Saved) {
    try {
      localStorage.setItem(storage,JSON.stringify(next))
      save(next)
      warn('')
      window.dispatchEvent(new Event('efir-verse-themes'))
    }
    catch { warn(uiText("Не удалось записать тему на этом ПК.")); return false }
    return true
  }

  function store() {
    if (!key) return
    if (persist({[key]:value,...Object.fromEntries(Object.entries(styles).filter(([k]) => k!==key))})) view('mine')
  }
  function scroll(dir:number) {
    const row = track.current!
    row.scrollBy({left:dir*Math.max(160,row.clientWidth-120)})
  }
  const selected = JSON.stringify(value)
  return <section className="vs-themes" aria-label={uiText("Темы Писания")}>
    <div className="vs-theme-head">
      <strong>{uiText("Темы")}</strong>
      <div className="vt-group">
        <button aria-pressed={tab==='clear'} onClick={() => view('clear')}>{uiText("Без фона")}</button>
        <button aria-pressed={tab==='solid'} onClick={() => view('solid')}>{uiText("С фоном")}</button>
        <button aria-pressed={mine} disabled={!saved} onClick={() => view('mine')}>{uiText("Мои · ")}{saved}</button>
      </div>
      <div className="vs-store">
        <input placeholder={uiText("Название шаблона")} aria-label={uiText("Название темы")} maxLength={60}
          value={name} onChange={e => rename(e.target.value)}
          onKeyDown={e => {if (e.key==='Enter') store()}}/>
        <button disabled={!key} onClick={store}>
          <BookmarkPlus size={15}/>{exists ? uiText("Обновить на ПК") : uiText("Сохранить на ПК")}</button>
        {exists && <button aria-label={uiText("Удалить с ПК")} title={uiText("Удалить тему с ПК")} onClick={() => {
          if (!confirm(uiText("Удалить тему «")+key+uiText("» с этого ПК?"))) return
          const next = {...styles}
          delete next[key]
          if (!persist(next)) return
          if (saved===1) view('clear')
          rename('')
        }}><Trash2 size={15}/></button>}
      </div>
    </div>
    {warning && <span role="alert">{warning}</span>}
    <div className="vs-gallery">
      <button aria-label={uiText("Предыдущие темы")} disabled={edges.start} onClick={() => scroll(-1)}><ChevronLeft size={16}/></button>
      <div ref={track} className={'vs-strip'+(mine ? ' vs-saved' : '')}>
        {Object.entries(items).map(([label,theme]) =>
          <button key={label} title={label} aria-label={label} aria-pressed={selected===JSON.stringify(theme)}
            onPointerEnter={e => { if (e.pointerType==='mouse') preview({name:label,theme}) }}
            onPointerLeave={() => preview(undefined)}
            onFocus={e => {if (e.target.matches(':focus-visible')) preview({name:label,theme})}}
            onBlur={() => preview(undefined)}
            onClick={() => {rename(mine ? label : ''); apply(theme)}}>
            <ThemeCard theme={theme} verse={verse} surface={surface}/>
            <span className="vs-name">{label}</span>
          </button>)}
      </div>
      <button aria-label={uiText("Следующие темы")} disabled={edges.end} onClick={() => scroll(1)}><ChevronRight size={16}/></button>
    </div>
  </section>
}

export function AudienceTheme({disabled,apply}: {
  disabled:boolean; apply:(value:VerseTemplate,name:string)=>void
}) {
  const key = 'efir.verse.styles.audience'
  const [styles, refresh] = useState(() => read(key))
  useEffect(() => {
    const load = () => refresh(read(key))
    window.addEventListener('efir-verse-themes',load)
    window.addEventListener('storage',load)
    return () => {
      window.removeEventListener('efir-verse-themes',load)
      window.removeEventListener('storage',load)
    }
  },[])
  const names = Object.keys(styles)
  const ready = useMemo(() => versePresets('audience'),[frameHeight('audience')])
  return <select aria-label={uiText("Тема зала")} title={uiText("Применить тему к следующему показу Писания в зале")}
    disabled={disabled} value="" onChange={e => {
      const option = e.target.selectedOptions[0]
      apply(option.hasAttribute('data-preset') ? ready[option.label] : styles[option.value],option.label)
    }}>
    <option disabled value="">{uiText("Тема зала")}</option>
    {!!names.length && <optgroup label={uiText("Мои темы")}>
      {names.map(name => <option key={name} value={name}>{name}</option>)}
    </optgroup>}
    {[false,true].map(fill => <optgroup key={String(fill)} label={fill ? uiText("С фоном") : uiText("Без фона")}>
      {Object.keys(ready).filter(name => ready[name].background_enabled===fill)
        .map(name => <option key={name} value={'preset:'+name} data-preset>{name}</option>)}
    </optgroup>)}
  </select>
}
