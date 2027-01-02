import { openingQuote, closingQuote, numberLabel, uiText } from '../../i18n.ts'
import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Plus, RotateCcw, Search, X } from 'lucide-react'
import { surfaceNames, surfaces, type Slide } from '../../protocol'
import { builtins, type Presets, type Theme } from '../slideTools'
import type { useSlideTools } from '../useSlideTools'
import { useBackdrop } from '../useBackdrop'
import { looks, worship } from './worship'
import type { MediaAsset } from '../../media/types'
import { ThemeEditor } from './ThemeEditor'
import { sample } from './ThemeSample'
import { freeName, saveTheme } from './library'
import { RemoveTheme } from './RemoveTheme'
import { RenameTheme, ThemeTile, type TileAction } from './ThemeTile'
import { applyTheme, songs, type Target } from './layouts'
import './theme-gallery.css'

interface Props {
  mediaAsset?:MediaAsset
  create?:boolean
  slides:Slide[]
  selected:Slide
  presentation?:string | null
  tools:ReturnType<typeof useSlideTools>
  enabled:boolean
  error:string
  close:()=>void
}

// Пока окно не закрыто и команда не завершена, слайд не примет фокус, а Ctrl+Z не найдёт правку.
function focusSlide(id:string, frames=40) {
  requestAnimationFrame(() => {
    const tile = document.getElementById('deck-slide-' + id) as HTMLButtonElement | null
    if (tile && frames && (tile.disabled || document.querySelector('dialog[open]'))) focusSlide(id,frames-1)
    else tile?.focus({ preventScroll:true })
  })
}

export function ThemeGallery({ mediaAsset, create, tools, enabled, slides, selected, presentation, error, close }:Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [{ before, item, id }] = useState(() => ({before:slides, item:selected, id:presentation}))
  const [editor, edit] = useState<Theme | true | undefined>(create ? true : undefined)
  const [busy, pending] = useState(false)
  const [fonts, remeasure] = useState(0)
  const [scope, choose] = useState('all')
  const [checked, check] = useState([item.id])
  const [target, assign] = useState<Target>('slides')
  const [hover, preview] = useState<Theme | null>()
  const [warning, warn] = useState('')
  const [query, search] = useState('')
  const [saved, highlight] = useState<string>()
  const [managed, manage] = useState<{ theme:Theme; action:'rename' | 'remove' }>()
  const { presets } = tools
  const [media, include] = useState(presets.withMedia)
  const [confirm, request] = useState<{theme:Theme; slides:Slide[]; skipped:number[]}>()
  const changed = useMemo(() => id !== presentation || (slides !== before && JSON.stringify(slides) !== JSON.stringify(before)),
    [id,presentation,slides,before])
  const indices = before.flatMap((s,i) => scope === 'all' || (scope === 'one' ? s.id === item.id :
    scope === 'section' ? s.section === item.section : checked.includes(s.id)) ? [i] : [])
  const anchor = indices.includes(before.indexOf(item)) || !indices.length ? item : before[indices[0]]
  const canApply = enabled && !busy && !changed && !!indices.length
  function leave() {
    if (busy) return
    if (confirm) request(undefined)
    else if (editor || managed) return
    else close()
  }
  const backdrop = useBackdrop(leave)
  useLayoutEffect(() => {
    const node = dialog.current!
    const loaded = () => remeasure(n => n+1)
    document.fonts.addEventListener('loadingdone',loaded)
    node.showModal()
    node.focus()
    return () => {
      document.fonts.removeEventListener('loadingdone',loaded)
      node.close()
    }
  }, [])
  const { groups, recent } = useMemo(() => {
    const list = [...presets.theme,...worship,...builtins]
    const recent = (presets.recentThemes ?? []).flatMap(name => list.filter(t => t.name === name))
    const rows = new Map<string, Theme[]>()
    for (const theme of presets.theme) {
      const folder = theme.folder || uiText("Мои темы")
      if (!rows.has(folder)) rows.set(folder,[])
      rows.get(folder)!.push(theme)
    }
    const groups: [string,Theme[]][] = [[uiText("Стандартные"),songs], [uiText("Недавние"),recent], ...rows, [uiText("Прославление"),worship], [uiText("Цвет фона"),builtins]]
    return { groups, recent }
  }, [presets])
  const examples = useMemo(() => {
    const options = [...new Set(groups.flatMap(([,list]) => list))]
    return new Map(options.map(t => [t,applyTheme(anchor,t,target,media)]))
  },[anchor,groups,target,media,fonts])
  const look = hover ? examples.get(hover) : hover === null ? applyTheme(anchor,null,target,false) : anchor

  async function save(theme:Theme | null, next:Slide[]) {
    if (!canApply) return
    pending(true)
    try {
      if (!await tools.save(next,before)) return
      const recentThemes = theme ? [theme.name, ...(presets.recentThemes ?? []).filter(n => n !== theme.name)].slice(0,3)
        : presets.recentThemes
      const stored = tools.store({ ...presets, withMedia:media, recentThemes })
      if (stored) tools.notify('')
      close()
      focusSlide(item.id)
    } finally { pending(false) }
  }
  function select(theme:Theme | null) {
    if (!canApply) return
    const skipped:number[] = []
    const next = before.slice()
    for (const i of indices) {
      const slide = applyTheme(before[i],theme,target,media)
      if (!slide) skipped.push(i+1)
      else next[i] = slide
    }
    if (theme && skipped.length) {
      if (skipped.length === indices.length) warn(uiText("Нет подходящего макета. Проверьте тип слайда, блоки и длину текста."))
      else { preview(theme); request({theme,slides:next,skipped}) }
    } else void save(theme,next)
  }
  function write(next:Presets, name?:string) {
    if (!tools.store(next)) return
    warn('')
    preview(undefined)
    highlight(name)
  }
  function run(theme:Theme, action:TileAction) {
    warn('')
    highlight(undefined)
    if (action === 'edit') edit(theme)
    else if (action === 'copy') {
      const name = freeName(presets,theme.name+uiText(" · копия"))
      write(saveTheme(presets,{ ...theme,name }),name)
    } else manage({ theme,action })
  }
  const wanted = query.trim().toLowerCase()
  const visible = groups.flatMap(([heading,list]):typeof groups => {
    if (!list.length || ((list === songs || list === worship) && anchor.kind !== 'song')) return []
    if (!wanted) return [[heading,list]]
    const found = list === recent ? [] : heading.toLowerCase().includes(wanted) ? list : list.filter(t => t.name.toLowerCase().includes(wanted))
    return found.length ? [[heading,found]] : []
  })
  const hint = changed && !busy ? uiText("Презентация изменилась. Откройте темы заново.") :
    !enabled && !busy ? uiText("Нет связи. Применение временно недоступно.") : error || tools.notice || warning

  return <><dialog ref={dialog} tabIndex={-1} className="theme-gallery" aria-label={uiText("Темы")} {...backdrop}
    onCancel={e => { if (e.target !== e.currentTarget) return; e.preventDefault(); leave() }} onKeyDown={e => e.stopPropagation()}>
    <header><strong>{uiText("Темы")}</strong>
      {!confirm && <label className="theme-search"><Search size={15}/><input type="search" aria-label={uiText("Найти тему")} placeholder={uiText("Найти тему")}
        value={query} onChange={e => search(e.target.value)}/></label>}
      {!confirm && <button className="button" disabled={busy || item.kind==='scripture'} onClick={() => {
        preview(undefined); warn(''); highlight(undefined); edit(true)
      }}><Plus size={16}/>{uiText("Создать тему")}</button>}
      <button className="icon-button" disabled={busy} aria-label={uiText("Закрыть")} onClick={leave}><X size={18}/></button>
    </header>
    <div className="theme-workspace">
      {confirm ? <section className="theme-confirm">
          <strong>{openingQuote}{confirm.theme.name}{uiText("» подходит не всем слайдам")}</strong>
          <p>{uiText('Нет макета или текст не помещается. Останутся без изменений слайды ') + numberLabel}{confirm.skipped.join(', ')}.</p>
          <button className="button" disabled={busy} onClick={leave}>{uiText("Назад")}</button>
          <button className="button primary" disabled={!canApply} onClick={() => void save(confirm.theme,confirm.slides)}>
            {uiText("Применить к остальным (")}{indices.length-confirm.skipped.length})
          </button>
        </section> :
        <div className="theme-options-list" onMouseLeave={() => preview(undefined)} onBlur={() => preview(undefined)}>
          {visible.map(([heading,list],i) => <section key={i}>
            <h3>{heading}</h3>
            <div className="theme-grid">{list.map(t => {
              const example = examples.get(t)
              const own = presets.theme.includes(t)
              return <ThemeTile key={t.name} theme={t} example={example} target={target} own={own} enabled={canApply} busy={busy}
                editable={list !== recent && (own || worship.includes(t) && !!example)} saved={list !== recent && t.name === saved}
                hover={() => preview(t)} select={() => select(t)} run={action => run(t,action)}/>
            })}</div>
          </section>)}
          {!visible.length && <p className="theme-nothing">{uiText("Темы «")}{query.trim()}{uiText("» нет. Измените запрос или создайте свою.")}</p>}
        </div>}
      <aside onChange={() => { warn(''); preview(undefined) }}>
        <strong>{uiText('Предпросмотр · ', 'slide') + numberLabel}{before.indexOf(anchor)+1}</strong>
        {sample(look ?? anchor,target)}
        <span className="theme-caption">{!look ? uiText("Нет подходящего макета") : hover?.name ?? anchor.title}</span>
        {!confirm && <>
          <label>{uiText("Применить к")}<select value={scope} disabled={busy} onChange={e => choose(e.target.value)}>
            <option value="all">{uiText("Всей презентации (")}{before.length})</option>
            <option value="one">{uiText('Текущему слайду (') + numberLabel}{before.indexOf(item)+1})</option>
            {item.section && <option value="section">{uiText("Группа «")}{item.section}{closingQuote}</option>}
            <option value="some">{uiText("Выбранным слайдам (")}{checked.length})</option>
          </select></label>
          {scope === 'some' && <div className="theme-selection">
            {before.map((s,i) => <label key={s.id} title={s.title}><input type="checkbox"
              checked={checked.includes(s.id)} disabled={busy} onChange={e => check(e.target.checked ?
                [...checked,s.id] : checked.filter(id => id !== s.id))}/>{i+1} · {s.title}</label>)}
          </div>}
          <label>{uiText("Оформление")}<select value={target} disabled={busy} onChange={e => assign(e.target.value as Target)}>
            <option value="slides">{uiText("Слайды")}</option>
            {surfaces.map(s => <option key={s} value={s}>{uiText("Только ")}{surfaceNames[s]}</option>)}
          </select></label>
          {target === 'slides' ? <label className="theme-media">
            <input type="checkbox" checked={media} disabled={busy} onChange={e => include(e.target.checked)}/>{uiText("Применить медиа темы")}
          </label> : <button className="button" onMouseEnter={() => preview(null)} onMouseLeave={() => preview(undefined)}
            disabled={!canApply || !indices.some(i => before[i].style?.outputs?.[target])} onClick={() => select(null)}>
            <RotateCcw size={14}/>{uiText("Снять тему выхода")}</button>}
          <small>{hover && looks[worship.indexOf(hover)]?.entrance === 'ticker_left' ? uiText("Для продолжения на следующих слайдах нажмите правой кнопкой на слайде и выберите «Бегущая строка…».") : target === 'stage' ? uiText("Для блока слайда. Режимы текста и таймера сохранятся.") :
            uiText("Выберите тему для применения. В эфире оформление изменится при следующем показе.")}{uiText(" Отмена — Ctrl+Z.")}</small>
        </>}
      </aside>
    </div>
    {hint && <div role="alert">{hint}</div>}
  </dialog>
  {editor && <ThemeEditor slide={item} slides={before} media={mediaAsset} fonts={fonts} theme={editor === true ? undefined : editor}
    presets={presets} store={tools.store} back={name => { tools.notify(''); preview(undefined); search(''); highlight(name); edit(undefined) }}/>}
  {managed?.action === 'rename' && <RenameTheme theme={managed.theme} presets={presets} cancel={() => manage(undefined)} save={(name,folder) => {
    write(saveTheme(presets,{ ...managed.theme,name,folder },managed.theme.name),name)
    manage(undefined)
  }}/>}
  {managed?.action === 'remove' && <RemoveTheme name={managed.theme.name} cancel={() => manage(undefined)} remove={() => {
    write(saveTheme(presets,undefined,managed.theme.name))
    manage(undefined)
  }}/>}
  </>
}
