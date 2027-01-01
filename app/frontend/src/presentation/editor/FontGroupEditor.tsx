import { uiText } from '../../i18n.ts'
import { Check, ChevronDown, ChevronRight, Trash2, X } from 'lucide-react'
import { useState } from 'react'
import { families, familyCount, type Family } from './fontFamilies'
import { bundledFonts, fontFamily, fontLabel } from '../../display/fonts'
import { useEditorFonts, type FontGroup } from './EditorFonts'

function Member({ row, names, change }: {
  row: Family
  names: string[]
  change: (names: string[]) => void
}) {
  const [open, expand] = useState(row.expanded)
  const { faces } = useEditorFonts()

  function checkbox(items: string[], label: string, sample: string) {
    const count = items.filter(name => names.includes(name)).length
    const checked = count === items.length
    return <label>
      <input type="checkbox" checked={checked} aria-label={label}
        ref={node => { if (node) node.indeterminate = count > 0 && !checked }}
        onChange={() => change(checked ? names.filter(name => !items.includes(name)) : [...new Set([...names, ...items])])}/>
      <span>{label}</span>
      <span aria-hidden="true" style={{ fontFamily: fontFamily(sample) }}>{uiText("Аа")}</span>
    </label>
  }
  const main = checkbox(row.names, row.label, row.primary)
  if (row.names.length === 1 && !row.expanded) return main
  return <>
    <div className="font-family-head">
      {main}
      <button type="button" className="font-disclosure" aria-label={uiText("Начертания ") + row.label} aria-expanded={open}
        onClick={() => expand(!open)}>
        {row.names.length}{open ? <ChevronDown size={15}/> : <ChevronRight size={15}/>}
      </button>
    </div>
    {open && <div className="font-variants">{row.names.map(name =>
      <div key={name}>{checkbox([name], faces.get(name)?.style || fontLabel(name), name)}</div>)}</div>}
  </>
}

export function FontGroupEditor({ group, close }: { group?: FontGroup; close: (id?: string) => void }) {
  const { local, system, faces, collections, saveGroups } = useEditorFonts()
  const [title, setTitle] = useState(group?.title ?? '')
  const [query, search] = useState('')
  const [names, setNames] = useState(group?.names ?? [])
  const [remove, confirm] = useState(false)
  const [error, inform] = useState('')
  const sources = [
    { title: uiText("Добавленные"), fonts: local },
    { title: uiText("Встроенные"), fonts: bundledFonts },
    { title: uiText("На этом компьютере"), fonts: system },
  ]
  const filter = query.toLowerCase().trim()
  const matches = sources.map(source => ({
    ...source, rows: families(source.fonts, faces, filter),
  }))
  function submit() {
    const name = title.trim()
    const id = group?.id ?? crypto.randomUUID()
    if (!remove && !name) return inform(uiText("Введите название группы."))
    const taken = [uiText("Все шрифты"), uiText("Добавленные"), ...collections.filter(c => c.id !== id).map(c => c.title)]
    if (!remove && taken.some(v => v.toLowerCase() === name.toLowerCase())) return inform(uiText("Такое название уже есть."))
    const item = { id, title: name, names }
    const next = remove ? collections.filter(c => c.id !== id)
      : group ? collections.map(c => c.id === id ? item : c) : [...collections, item]
    if (!saveGroups(next)) return inform(uiText("Не удалось сохранить группу в этом браузере."))
    close(remove ? '' : id)
  }

  return <div className="font-group-editor" onKeyDown={e => {
    if (e.key === 'Escape') {
      e.preventDefault()
      e.stopPropagation()
      if (remove) confirm(false)
      else close()
    }
  }}>
    <div className="font-group-head">
      <strong>{group ? uiText("Изменить группу") : uiText("Новая группа")}</strong>
      <button type="button" className="icon-button" aria-label={uiText("Закрыть группу")} onClick={() => close()}><X size={16}/></button>
    </div>
    {remove ? <p>{uiText("Удалить группу «")}{group?.title}{uiText("»? Шрифты останутся в библиотеке.")}</p> : <>
      <input autoFocus value={title} maxLength={60} aria-label={uiText("Название группы")} placeholder={uiText("Название группы")}
        onChange={e => { setTitle(e.target.value); inform('') }}
        onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); submit() } }}/>
      <input type="search" value={query} aria-label={uiText("Поиск шрифта для группы")} placeholder={uiText("Найти шрифт")}
        onChange={e => search(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') e.preventDefault() }}/>
      <div className="font-members">
        {matches.every(s => !s.rows.length) && <p>{uiText("Шрифт не найден")}</p>}
        {matches.map(({ title, rows }) => rows.length > 0 && <section key={title + filter}>
          <h4>{title}</h4>
          {rows.map(row => <Member key={row.names[0]} row={row} names={names} change={setNames}/>)}
        </section>)}
      </div>
    </>}
    {error && <small role="alert">{error}</small>}
    <div className="font-group-actions">
      {group && !remove && <button type="button" className="icon-button" title={uiText("Удалить группу")} aria-label={uiText("Удалить группу")}
        onClick={() => confirm(true)}><Trash2 size={15}/></button>}
      {!remove && <small>{uiText("Выбрано · ")}{familyCount(names, faces)}</small>}
      <button type="button" className="button" onClick={() => remove ? confirm(false) : close()}>{uiText("Отмена")}</button>
      <button type="button" className="button primary" onClick={submit}><Check size={14}/>{remove ? uiText("Удалить") : group ? uiText("Сохранить") : uiText("Создать")}</button>
    </div>
  </div>
}
