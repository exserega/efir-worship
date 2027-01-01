import { uiText } from '../../i18n.ts'
import { TriangleAlert, ChevronDown, FolderPlus, Pencil, Search, Upload } from 'lucide-react'
import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { bundledFonts, fontLabel, fontName, localFace } from '../../display/fonts'
import { hasKazakh, lacksKazakh } from '../../display/kazakh'
import { categories, otherFonts, recommended, systemSuggestions } from './fontCatalog'
import { families, familyCount } from './fontFamilies'
import { FontFamilyRow } from './FontFamilyRow'
import { useEditorFonts } from './EditorFonts'
import { FontGroupEditor } from './FontGroupEditor'

interface Props {
  value?: string | null
  onChange: (font: string) => void
  sample?: string
  preview?: (font?: string) => void
  allowDefault?: boolean
}

export function SongFontButton({ font, apply, disabled }: {
  font?: string | null
  apply: (font: string) => void
  disabled?: boolean
}) {
  const name = font && fontLabel(fontName(font))
  return <button className="button song-font" type="button" disabled={disabled || !font}
    aria-label={uiText("Шрифт на все слайды песни")}
    title={name ? uiText("Применить «") + name + uiText("» ко всему тексту этой песни, включая перевод. Размеры и цвета сохранятся.")
      : uiText("Сначала выберите шрифт")}
    onClick={() => font && apply(font)}>{uiText("Шрифт на все")}<span>{uiText(" слайды песни")}</span></button>
}

export function FontPicker({ value, onChange, allowDefault, sample = '', preview = () => {} }: Props) {
  const id = useId()
  const trigger = useRef<HTMLButtonElement>(null)
  const menu = useRef<HTMLDivElement>(null)
  const search = useRef<HTMLInputElement>(null)
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const { used, system, local, faces, collections, busy, message, errors, importFiles } = useEditorFonts()
  const [scope, setScope] = useState('')
  const [editing, setEditing] = useState('')
  const group = collections.find(g => g.id === scope)
  const [category, setCategory] = useState('')
  const file = useRef<HTMLInputElement>(null)
  const suggested = useMemo(() => open ? systemSuggestions(system, sample) : [], [open, system, sample])
  const selected = fontName(value ?? '')
  const label = fontLabel(selected) || uiText("По типу слайда")

  const [missing, setMissing] = useState('')
  useEffect(() => {
    if (!selected || bundledFonts.includes(selected) || system.includes(selected)) return
    let active = true
    const source = selected === 'Druk Wide Cyr'
      ? 'local("DrukWideCyr-Medium"), local("Druk Wide Cyr Medium"), local("Druk Wide Cyr")'
      : 'local(' + JSON.stringify(selected) + ')'
    const face = localFace(selected) ?? new FontFace('EfirFontProbe', source)
    face.load().then(() => {
      if (active) setMissing('')
    }).catch(() => {
      if (active) setMissing(selected)
    })
    return () => { active = false }
  }, [selected, system, local])

  useEffect(() => {
    if (!open) return
    const popup = menu.current!
    function place() {
      const rect = trigger.current!.getBoundingClientRect()
      const above = rect.top > window.innerHeight - rect.bottom
      const height = above ? rect.top : window.innerHeight - rect.bottom
      Object.assign(popup.style, {
        right: Math.max(8, Math.min(window.innerWidth - popup.offsetWidth - 8, window.innerWidth - rect.right)) + 'px',
        maxHeight: Math.max(120, height - 12) + 'px',
        top: above ? 'auto' : (rect.bottom + 4) + 'px',
        bottom: above ? (window.innerHeight - rect.top + 4) + 'px' : 'auto',
      })
    }
    place()
    search.current?.focus({ preventScroll: true })
    window.addEventListener('resize', place)
    const panel = trigger.current!.closest('.studio-fields')
    const dialog = trigger.current!.closest('dialog')
    panel?.addEventListener('scroll', place)
    dialog?.addEventListener('scroll', place)
    return () => {
      window.removeEventListener('resize', place)
      panel?.removeEventListener('scroll', place)
      dialog?.removeEventListener('scroll', place)
    }
  }, [open])

  const filter = query.trim().toLocaleLowerCase()
  const available = new Set([...bundledFonts, ...system, ...local])
  const inUse = used.filter(name => available.has(name))
  const added = { title: uiText("Добавленные"), names: local }
  const groups = (!open || editing ? [] : group ? [
    { title: group.title, names: group.names.filter(n => available.has(n)) },
  ] : scope === 'local' ? [added] : category ? [
    { title: category, names: categories[category as keyof typeof categories] },
  ] : [
    { title: uiText("В презентации"), names: inUse },
    { title: uiText("Рекомендуемые"), names: allowDefault ? ['', ...recommended] : recommended },
    { title: uiText("Встроенные"), names: otherFonts },
    { title: uiText("На этом компьютере"), names: filter ? system : suggested },
    added,
  ]).map(g => {
    const names = scope || category || g === added || g.title === uiText("В презентации")
      ? g.names : g.names.filter(name => !inUse.includes(name))
    return { title: g.title, rows: families(names, faces, filter, selected) }
  })

  function switchScope(id: string) {
    preview()
    setScope(id)
    setCategory('')
    setQuery('')
  }

  function choose(name: string) {
    preview()
    onChange(name)
    menu.current?.hidePopover()
    trigger.current?.focus()
  }

  const absent = !!selected && missing === selected && !system.includes(selected)
  const warning = absent ? uiText("Шрифт не найден на этом ПК. Используется замена.")
    : lacksKazakh(selected) && hasKazakh(sample) ? uiText("В этом шрифте нет казахских букв. Они покажутся другим шрифтом.") : ''

  return <div className="font-picker">
    <span>{uiText("Шрифт")}</span>
    <button ref={trigger} type="button" className="font-current" popoverTarget={id}
      title={warning ? label + '. ' + warning : label} aria-label={uiText("Шрифт · ") + label}>
      <span>{label}</span>
      {warning && <TriangleAlert className="font-warning" size={14} aria-label={warning}/>}
      <ChevronDown size={14} />
    </button>
    <div id={id} ref={menu} className="font-menu" popover="auto" onToggle={event => {
      if (event.newState !== 'open') preview()
      setOpen(event.newState === 'open')
      setQuery('')
      setCategory('')
      setEditing('')
    }} onKeyDown={event => {
      event.stopPropagation()
      if (editing) return
      if (event.key === 'Escape') {
        event.preventDefault()
        menu.current?.hidePopover()
        trigger.current?.focus()
      }
      if (event.key === 'Enter' && event.target === search.current) {
        event.preventDefault()
        const first = groups.find(group => group.rows.length)?.rows[0].primary
        if (first !== undefined) choose(first)
      }
      if ((event.key === 'ArrowDown' || event.key === 'ArrowUp') &&
          (event.target === search.current || (event.target as HTMLElement).closest('.font-list'))) {
        event.preventDefault()
        const items = [...menu.current!.querySelectorAll<HTMLElement>('.font-search input, .font-list button')]
        const i = items.indexOf(event.target as HTMLElement)
        items[i + (event.key === 'ArrowDown' ? 1 : -1)]?.focus()
      }
    }}>
      {open && (editing ? <FontGroupEditor group={collections.find(g => g.id === editing)} close={id => {
        setEditing('')
        if (id !== undefined) switchScope(id)
        requestAnimationFrame(() => search.current?.focus({ preventScroll: true }))
      }}/> : <>
        <label className="font-search"><Search size={15} /><input ref={search} aria-label={uiText("Поиск шрифта")} placeholder={uiText("Найти шрифт")}
          value={query} onChange={event => { preview(); setCategory(''); setQuery(event.target.value) }} /></label>
        <div className="font-groups">
          <select aria-label={uiText("Группа шрифтов")} value={scope} onChange={e => switchScope(e.target.value)}>
            <option value="">{uiText("Все шрифты")}</option>
            {!!local.length && <option value="local">{uiText("Добавленные · ")}{familyCount(local, faces)}</option>}
            {!!collections.length && <optgroup label={uiText("Мои группы")}>
              {collections.map(g => <option value={g.id} key={g.id}>{g.title} · {familyCount(g.names, faces)}</option>)}
            </optgroup>}
          </select>
          {group && <button type="button" className="icon-button" title={uiText("Изменить группу")} aria-label={uiText("Изменить группу")}
            disabled={busy} onClick={() => { preview(); setEditing(group.id) }}><Pencil size={15}/></button>}
          <button type="button" className="button" disabled={busy} onClick={() => { preview(); setEditing('new') }}>
            <FolderPlus size={15}/>{uiText("Новая группа")}
          </button>
        </div>
        {!scope && <div className="font-categories">
          {Object.keys(categories).map(key => <button key={key} type="button" aria-pressed={category === key}
            onClick={() => { preview(); setQuery(''); setCategory(category === key ? '' : key) }}>{key}</button>)}
        </div>}
        <div className="font-list" key={scope + filter + category} onMouseLeave={() => preview()}>
          {groups.map(({ title, rows }) => rows.length > 0 && <section key={title}>
            <h4>{title}</h4>
            {rows.map(row => <FontFamilyRow key={row.names[0]} row={row} sample={sample}
              selected={selected} preview={preview} choose={choose}/>)}
          </section>)}
          {groups.every(group => !group.rows.length) && <p>{group && !filter ? uiText("Загрузите файлы или выберите шрифты через «Изменить группу».") : uiText("Шрифт не найден")}</p>}
        </div>
        <div className="font-import">
          <input type="file" multiple hidden ref={file} accept=".ttf,.otf,.woff,.woff2" onChange={event => {
            const files = Array.from(event.target.files ?? [])
            event.target.value = ''
            void importFiles(files, group).then(saved => {
              if (!saved) return
              switchScope(group?.id ?? 'local')
              menu.current?.querySelector('.font-list')?.scrollTo(0, 0)
            })
          }} />
          <button className="button" type="button" disabled={busy} onClick={() => file.current?.click()}>
            <Upload size={15} />{busy ? uiText("Загрузка…") : group ? uiText("Загрузить в группу") : uiText("Загрузить шрифты")}
          </button>
          <small role="status">{message || uiText("TTF, OTF, WOFF, WOFF2 · до 12 МиБ на файл")}</small>
          {!!errors.length && <details open={errors.length === 1}>
            <summary>{uiText("Ошибки · ")}{errors.length}</summary>
            {errors.map((error, i) => <p key={i}>{error}</p>)}
          </details>}
        </div>
      </>)}
    </div>
  </div>
}
