import { uiText } from '../../i18n.ts'
import type { SongInput } from './draftStore'
import { Check, Languages, Music2, Redo2, Undo2, X } from 'lucide-react'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { Slide } from '../../protocol'
import { FontPicker } from './FontPicker'
import { allCredits, automatic, defaultSongLines, parseSong, pieces, translated, type Cut } from './songBreaks'
import { compose, remember, remembered, standard, templateOf } from './songTemplate'
import { SongFrames } from './SongFrames'
import { fitInside } from './songCheck'

interface Props {
  restored?: SongInput
  backup: (data?: SongInput) => void
  failure: string
  slides: Slide[]
  index: number
  fresh: boolean
  apply: (slides: Slide[], id: string) => void
  close: () => void
}

export function SongDialog({ restored, backup, failure, slides, index, fresh, apply, close }: Props) {
  const source = slides[index]
  const blank = fresh && !source.text && !source.style?.composition
  const layout = source.kind === 'song' ? source.style?.composition : null
  const modal = useRef<HTMLDialogElement>(null)
  const field = useRef<HTMLTextAreaElement>(null)
  const [preset, setPreset] = useState(() => restored ? restored.preset : remembered())
  const [mode, setMode] = useState(restored?.mode ?? (preset ? 'preset' : layout ? 'current' : 'plain'))
  const [replace, setReplace] = useState(restored?.replace ?? blank)
  const [input, setInput] = useState(restored?.input ?? '')
  const [pair, setPair] = useState(restored?.pair ?? 0)
  const [paired, setPaired] = useState(restored?.paired ?? false)
  const [translation, setTranslation] = useState(restored?.translation ?? '')
  const [count, setCount] = useState<number>(restored?.count ?? defaultSongLines)
  const [font, setFont] = useState(restored?.font ?? '')
  const [hoverFont, previewFont] = useState<string>()
  const [size, setSize] = useState(restored?.size ?? '')
  const [message, inform] = useState('')
  const [steps, setSteps] = useState<Cut[][]>(() => restored?.cuts ? [restored.cuts] : [])
  const [cursor, setCursor] = useState(0)
  const [revision, refresh] = useState(0)
  const [discard, ask] = useState(false)
  useLayoutEffect(() => {
    const node = modal.current!
    node.showModal()
    field.current?.focus()
    return () => node.close()
  }, [])
  useEffect(() => {
    const loaded = () => refresh(n => n + 1)
    document.fonts.addEventListener('loadingdone', loaded)
    return () => document.fonts.removeEventListener('loadingdone', loaded)
  }, [])
  useEffect(() => {
    if (!input && !translation) return
    const warn = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [input, translation])

  const parsed = useMemo(() => parseSong(input, replace && !blank ? source.section : uiText("Куплет 1")), [input, replace, blank, source])
  const second = useMemo(() => paired ? translated(translation) : [], [paired, translation])
  const credits = useMemo(() => allCredits(parsed.credits, paired ? translation : ''), [parsed, paired, translation])
  const structure = parsed.lines.map(line => line.start ? 's' : line.hard ? 'h' : '.').join('')
  const [shape, setShape] = useState(restored?.cuts?.every(c => c.start < structure.length && c.heading < structure.length) ? structure : '')
  const cuts = useMemo(() => shape === structure && steps[cursor] || automatic(parsed.lines, count),
    [shape, structure, steps, cursor, parsed, count])
  const manualCuts = shape === structure ? steps[cursor] : undefined
  useLayoutEffect(() => {
    backup(input || translation ? { input, translation, paired, pair, count, replace, mode, font, size,
      preset, cuts:manualCuts } : undefined)
  }, [input, translation, paired, pair, count, replace, mode, font, size, preset, manualCuts, backup])
  const frames = useMemo(() => pieces(parsed.lines, cuts, second), [parsed, cuts, second])
  const limit = 300 - slides.length + Number(replace)
  const total = frames.length + Number(!!credits)
  const problem = parsed.error || (total > limit ? uiText("Превышен лимит в 300 слайдов") :
    (credits && credits.text.length > 1600) ||
      frames.some(f => f.text.length > 1600 || f.translation.length > 1600 || f.section.length > 100) ? uiText("Слишком длинный кадр или раздел") :
    paired && second.length !== parsed.pairs ? uiText("Строк перевода ") + second.length + uiText(" из ") + parsed.pairs :
    size && (+size < 1 || +size > 1024) ? uiText("Размер шрифта от 1 до 1024") : '')
  const template = useMemo(() => {
    const base = (mode === 'current' ? templateOf(source, pair) : mode === 'preset' ? preset : null)
      ?? standard(mode === 'wide' ? 720 : 1080, paired)
    return { ...base, primary: { ...base.primary, font: font || base.primary.font,
      size: +size > 0 && +size <= 1024 ? +size : base.primary.size } }
  }, [mode, source, pair, preset, paired, font, size])
  const preview = useMemo(() => {
    const sample = hoverFont ? { ...template, primary: { ...template.primary, font: hoverFont } } : template
    return frames.slice(0, 300).map((row, i) => {
      const keep = replace && !blank && i === 0
      return compose(sample, row, paired, keep ? source : undefined, keep ? pair : 0)
    })
  }, [frames, template, paired, replace, blank, source, pair, revision, hoverFont])

  const credit = useMemo(() => credits && fitInside(compose(template, {...credits, translation:''}, false)),
    [credits, template, revision])

  // Пересчитываем только две соседние миниатюры. Вставка и история используют исходную разбивку.
  function previewMove(i: number, pairCuts: Cut[]) {
    const rows = pieces(parsed.lines, pairCuts, second, frames[i].end)
    return rows.map((row, j) => {
      const keep = replace && !blank && i === 1 && j === 0
      return compose(template, row, paired, keep ? source : undefined, keep ? pair : 0)
    })
  }

  function change(next: Cut[]) {
    const all = shape === structure && steps.length ? steps.slice(0, cursor + 1) : [cuts]
    setShape(structure)
    setSteps([...all, next])
    setCursor(all.length)
  }
  function reset() {
    setSteps([])
    setCursor(0)
  }
  function switchTemplate(value: string) {
    setMode(value)
    setFont('')
    setSize('')
    inform('')
  }
  function cancel() {
    if ((input || translation) && !discard) ask(true)
    else close()
  }
  function insert() {
    if (!preview.length || problem || hoverFont) return
    const next = [...slides]
    const song_id = replace && source.song_id || crypto.randomUUID()
    const links = new Map<string, string>()
    // Связываем только явно повторённые фразы с одинаковой разбивкой и без посторонних блоков.
    if (!replace || blank) {
      for (const { signature } of frames) {
        links.set(signature, links.has(signature) ? crypto.randomUUID() : '')
      }
    }
    const additions: Slide[] = preview.map((slide, i) => ({ ...slide, song_id,
      title: blank && !i && source.title.trim() ? source.title : slide.title,
      style: replace && !blank && slide.section === source.section && source.style?.section_color
        ? { ...slide.style!, section_color: source.style.section_color } : slide.style,
      reprise: links.get(frames[i].signature) || undefined,
      id: replace && i === 0 ? source.id : crypto.randomUUID() }))
    if (credit) additions.push({ ...credit, id:crypto.randomUUID(), song_id, disabled:true })
    next.splice(index + Number(!replace), Number(replace), ...additions)
    apply(next, additions[0].id)
  }
  const manual = shape === structure && steps.length > 0
  return <dialog ref={modal} className="song-dialog" aria-labelledby="song-heading"
    onCancel={e => { e.preventDefault(); e.stopPropagation(); discard ? ask(false) : cancel() }}
    onKeyDown={e => {
      e.stopPropagation()
      if (!e.ctrlKey && !e.metaKey) return
      if (e.code === 'KeyS') e.preventDefault()
      if (e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLInputElement) return
      if (manual && ['KeyZ', 'KeyY'].includes(e.code)) {
        e.preventDefault()
        setCursor(i => Math.max(0, Math.min(steps.length - 1, i + (e.shiftKey || e.code === 'KeyY' ? 1 : -1))))
      }
    }}>
    <header><Music2 size={20}/><h2 id="song-heading">{uiText("Разбивка песни")}</h2>
      <button type="button" className="icon-button" aria-label={uiText("Закрыть разбивку")} onClick={cancel}><X size={18}/></button>
    </header>
    <div className="song-body">
      <div className="song-inputs">
        <div className="song-row">
          <strong>{uiText("Строк на слайде")}</strong>
          <div className="song-count">{[1, 2, 3, 4].map(n => <button type="button" key={n} aria-pressed={count === n}
            onClick={() => { setCount(n); reset() }}>{n}</button>)}</div>
          <button type="button" className="button pair-toggle" aria-pressed={paired} onClick={() => {
            if (!paired && replace && !translation) setTranslation(layout?.additional[pair]?.text ?? '')
            setPaired(!paired)
          }}>
            <Languages size={16}/>{uiText("Перевод")}</button>
        </div>
        {!blank && source.kind === 'song' && <label className="song-existing">
          <input type="checkbox" checked={replace} onChange={e => {
            const use = e.target.checked
            setReplace(use)
            if (use) {
              switchTemplate(layout ? 'current' : 'plain')
              if (!input) setInput(source.text)
              if (paired && !translation) setTranslation(layout?.additional[pair]?.text ?? '')
            }
          }}/>{uiText("Разбить текущий слайд вместо добавления")}
        </label>}
        {replace && !blank && layout && layout.additional.length > Number(paired) &&
          <p>{uiText("Дополнительные блоки останутся на первом кадре. Для синхронной разбивки включите «Перевод».")}</p>}
        {failure && <p role="alert">{failure}</p>}
        <div className="song-lyrics">
          <label>{uiText("Текст песни")}<textarea ref={field} aria-label={uiText("Текст песни")} maxLength={100000} value={input}
            placeholder={uiText("Куплет 1\nВставьте сюда всю песню\nпо одной строке\n\nПрипев\n…")}
            onChange={e => setInput(e.target.value)} onKeyDown={e => {
              if (!(e.ctrlKey || e.metaKey) || e.key !== 'Enter') return
              e.preventDefault()
              const t = e.currentTarget
              t.setRangeText('\n\n', t.selectionStart, t.selectionEnd, 'end')
              setInput(t.value)
            }}/></label>
          {paired && <label>{uiText("Перевод")}<textarea aria-label={uiText("Перевод песни")} maxLength={100000} value={translation}
            placeholder={uiText("По одной строке на каждую строку песни")} onChange={e => setTranslation(e.target.value)}/></label>}
        </div>
        <p>{paired ? uiText("Пропуск обозначьте тире. Две строки на одну фразу разделите знаком |.") :
          uiText("Пустая строка начинает новый кадр. Для связанного повтора напишите [Припев] без текста.")}</p>
        <div className="song-settings">
          <label>{uiText("Оформление")}<select disabled={replace && !blank && !!layout} value={mode} onChange={e => switchTemplate(e.target.value)}>
            {layout && <option value="current">{uiText("С текущего слайда")}</option>}
            {preset && <option value="preset">{uiText("Мой шаблон")}</option>}
            <option value="plain">{uiText("По центру · 16∶9")}</option>
            <option value="wide">{uiText("Широкий · 1920 × 720")}</option>
          </select></label>
          <FontPicker value={template.primary.font} onChange={setFont} preview={previewFont} sample={frames[0]?.text} />
          <label>{uiText("Размер")}<input type="number" min={1} max={1024} step="any" onFocus={e => e.currentTarget.select()}
            value={size || +template.primary.size.toFixed(2)}
            onChange={e => { setSize(e.target.value); inform('') }}/></label>
        </div>
        {paired && mode === 'current' && !!layout?.additional.length && <label>{uiText("Стиль перевода")}
          <select value={pair} onChange={e => {
            if (replace && translation === layout.additional[pair]?.text) setTranslation(layout.additional[+e.target.value].text)
            setPair(+e.target.value)
          }}>
            {layout.additional.map((box, i) => <option key={i} value={i}>{uiText("Блок ")}{i + 2} · {box.text.slice(0, 32)}</option>)}
          </select></label>}
        <div className="song-row">
          <button className="remember-song" type="button" onClick={() => {
            if (remember(template)) { setPreset(template); inform(uiText("Шаблон сохранён")) }
            else inform(uiText("Не удалось сохранить шаблон"))
          }}>{uiText("Запомнить оформление")}</button><small role="status">{message}</small>
        </div>
      </div>
      <div className="song-results">
        <div className="song-row"><strong>{uiText("Слайды · ")}{total}</strong>
          <button type="button" className="icon-button" aria-label={uiText("Отменить разбивку")} disabled={!manual || !cursor}
            onClick={() => setCursor(cursor - 1)}><Undo2 size={16}/></button>
          <button type="button" className="icon-button" aria-label={uiText("Повторить разбивку")} disabled={!manual || cursor === steps.length - 1}
            onClick={() => setCursor(cursor + 1)}><Redo2 size={16}/></button>
        </div>
        {preview.length ? <SongFrames credit={credit} slides={preview} frames={frames} previewMove={previewMove} change={change}/> :
          <div className="song-empty"><Music2 size={32}/><strong>{uiText("Здесь появятся слайды")}</strong>
            <p>{uiText("Вставьте текст. Куплеты и припевы начнутся с нового кадра.")}</p></div>}
      </div>
    </div>
    <footer>
      {discard ? <><strong>{uiText("Отменить ввод песни?")}</strong><button type="button" className="button" onClick={close}>{uiText("Отбросить текст")}</button>
        <button className="button primary" type="button" onClick={() => ask(false)}>{uiText("Продолжить")}</button></> : <>
        <span role={problem ? "alert" : "status"}>{problem || (blank ? uiText("Вместо нового пустого слайда") : replace ? uiText("Вместо слайда ") + (index + 1) : uiText("После слайда ") + (index + 1) + uiText(" · в черновик"))}</span>
        <button type="button" className="button" onClick={cancel}>{uiText("Отмена")}</button>
        <button type="button" className="button primary" disabled={!!problem || !preview.length} onClick={insert}>
          <Check size={16}/>{replace && !blank ? uiText("Заменить слайд") : uiText("Добавить слайды")}</button></>}
    </footer>
  </dialog>
}
