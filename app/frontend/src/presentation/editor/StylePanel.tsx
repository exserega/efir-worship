import { uiText } from '../../i18n.ts'
import { Trash2, X } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import type { Slide } from '../../protocol'
import { builtins, readPresets, storePresets, type Theme } from '../slideTools'
import { applyTheme, capture, songs } from '../themes/layouts'
import { sample, specimen } from '../themes/ThemeSample'
import { worship } from '../themes/worship'
import { songOf } from './songEdit'
import '../themes/theme-gallery.css'

type Scope = 'song' | 'one' | 'marked'

interface Props {
  slides: Slide[]
  selected: Slide
  marked: Set<string>
  saving: boolean
  preview: (slides?: Map<string, Slide>) => void
  apply: (slides: Slide[], name: string, skipped: number[]) => void
  fail: (text: string) => void
  close: () => void
}

export function StylePanel({ slides, selected, marked, saving, preview, apply, fail, close }: Props) {
  const [presets, setPresets] = useState(readPresets)
  const [choice, choose] = useState<Scope>('song')
  const [name, write] = useState<string>()
  const [removing, ask] = useState<string>()
  const [fonts, remeasure] = useState(0)
  useEffect(() => {
    // Ширина текста меняется после загрузки шрифта. Образцы рассчитываем повторно.
    const loaded = () => remeasure(n => n + 1)
    document.fonts.addEventListener('loadingdone', loaded)
    return () => document.fonts.removeEventListener('loadingdone', loaded)
  }, [])
  useEffect(() => () => preview(undefined), [])
  const song = useMemo(() => songOf(slides, selected), [slides, selected])
  const scope = marked.size ? choice === 'one' ? 'one' : 'marked' : choice === 'marked' ? 'song' : choice
  const targets = scope === 'one' ? [selected] : scope === 'marked' ? slides.filter(s => s === selected || marked.has(s.id)) : song
  const lyrics = selected.kind === 'song'
  const groups: [string, Theme[]][] = [[uiText("Мои стили"), presets.theme], ...lyrics ? [[uiText("Положение"), songs], [uiText("Прославление"), worship]] as [string, Theme[]][]
    : [[uiText("Цвет фона"), builtins]] as [string, Theme[]][]]
  const examples = useMemo(() => new Map(groups.flatMap(([, list]) => list).map(t => [t, applyTheme(selected, t, 'slides', false)])),
    [selected, presets, fonts])

  function dress(theme: Theme) {
    const result = new Map<string, Slide>()
    const skipped: number[] = []
    for (const slide of targets) {
      const next = applyTheme(slide, theme, 'slides', false)
      if (next) result.set(slide.id, next)
      else skipped.push(slides.indexOf(slide) + 1)
    }
    return { result, skipped }
  }
  async function pick(theme: Theme) {
    // Шрифт образца мог ещё не прийти. Ждём его, чтобы размер строк в слайде был точным.
    const fonts = new Set([...dress(theme).result.values()].flatMap(s => s.style?.composition?.primary.font ?? []))
    await Promise.all([...fonts].map(font => document.fonts.load('700 40px "' + font + '"').catch(() => [])))
    const { result, skipped } = dress(theme)
    preview(undefined)
    if (!result.size) return fail(uiText("Стиль «") + theme.name + uiText("» сюда не подходит. Проверьте число блоков и длину текста."))
    apply(slides.map(s => result.get(s.id) ?? s), theme.name, skipped)
  }
  function store(theme: Theme[]) {
    try {
      const next = { ...readPresets(), theme }
      storePresets(next)
      setPresets(next)
      return true
    } catch {
      fail(uiText("Не удалось сохранить стиль на этом компьютере."))
      return false
    }
  }
  const title = name?.trim() ?? ''
  const taken = [...readPresets().theme, ...songs, ...worship, ...builtins].some(t => t.name.toLowerCase() === title.toLowerCase())
  function save() {
    if (title && !taken && store([{ name: title, folder: '', ...capture(selected) }, ...readPresets().theme])) write(undefined)
  }

  return <section className="design-panel style-panel" aria-label={uiText("Стили")} onMouseLeave={() => preview(undefined)}>
    <header className="studio-pane-heading"><h3>{uiText("Стили")}</h3>
      <button type="button" className="icon-button" aria-label={uiText("Закрыть панель")} onClick={close}><X size={17}/></button></header>
    <div className="scope-switch" role="group" aria-label={uiText("Куда применить")}>
      {marked.size ? <button type="button" aria-pressed={scope === 'marked'} onClick={() => choose('marked')}>{uiText("Выбранные · ")}{marked.size + 1}</button>
        : lyrics && <button type="button" aria-pressed={scope === 'song'} onClick={() => choose('song')}>{uiText("Вся песня · ")}{song.length}</button>}
      <button type="button" aria-pressed={scope === 'one' || !lyrics && !marked.size} onClick={() => choose('one')}>{uiText("Этот слайд")}</button>
    </div>
    <div className="style-list">
      {groups.map(([heading, list]) => (list.length > 0 || heading === uiText("Мои стили")) && <section key={heading}>
        <h4>{heading}</h4>
        {!list.length && <p>{uiText("Оформите слайд и сохраните его вид. Здесь появится образец.")}</p>}
        <div className="style-grid">{list.map(theme => {
          const example = examples.get(theme)
          return <div key={theme.name}>
            <button type="button" aria-label={theme.name} disabled={saving || !example} title={example ? uiText("Применить") : uiText("Не подходит этому слайду")}
              onPointerEnter={() => preview(dress(theme).result)} onFocus={() => preview(dress(theme).result)} onBlur={() => preview(undefined)}
              onClick={() => void pick(theme)}>
              {example ? specimen(theme, example, 'slides') : <span className="theme-missing">{uiText("Нет макета")}</span>}
              <span>{theme.name}</span></button>
            {presets.theme.includes(theme) && (removing === theme.name
              ? <button type="button" className="button style-remove" autoFocus onBlur={() => ask(undefined)}
                onClick={() => store(readPresets().theme.filter(t => t.name !== theme.name))}>{uiText("Удалить стиль?")}</button>
              : <button type="button" className="icon-button" aria-label={uiText("Удалить стиль ") + theme.name} title={uiText("Удалить стиль")}
                onClick={() => ask(theme.name)}><Trash2 size={13}/></button>)}
          </div>
        })}</div>
      </section>)}
    </div>
    <footer>
      {name === undefined ? <button type="button" className="button" disabled={selected.kind === 'scripture'} onClick={() => write('')}>{uiText("Сохранить мой стиль")}</button> : <>
        <div className="style-save">{sample(selected, 'slides')}
          <input autoFocus aria-label={uiText("Название стиля")} placeholder={uiText("Название стиля")} maxLength={60} value={name} onChange={e => write(e.target.value)}
            onKeyDown={e => {
              if (e.key === 'Enter') { e.preventDefault(); save() }
              if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); write(undefined) }
            }}/></div>
        {taken && title && <small role="alert">{uiText("Это название уже занято")}</small>}
        <button type="button" className="button" onClick={() => write(undefined)}>{uiText("Отмена")}</button>
        <button type="button" className="button primary" disabled={!title || taken} onClick={save}>{uiText("Сохранить")}</button></>}
    </footer>
  </section>
}
