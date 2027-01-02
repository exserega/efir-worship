import { openingQuote, uiText } from '../../i18n.ts'
import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Check, X } from 'lucide-react'
import { fontLabel, fontName } from '../../display/fonts'
import { SlideContent } from '../../display/SlideContent'
import { plainText } from '../../display/plainText'
import { effectStyle } from '../../display/effectStyle'
import type { Slide, State, TextBox, TextEffects, TextFormat } from '../../protocol'
import type { FormatText } from '../libraryProtocol'
import { EditorFonts } from './EditorFonts'
import { defaults, Effects } from './Effects'
import { TextAlignment } from './ObjectInspector'
import { slideRatio } from './songObjects'
import { changeEffect, formatSample, sampleBlocks, type Edits, type EffectName } from './formatSample'
import { formatDifference, transferFormat, type FormatKey, type FormatValues } from './formatDifference'
import { useOverflow } from './useOverflow'
import { TextTools } from './TextTools'
import './quick-format.css'

type Props = {
  initial: Slide
  state: State
  enabled: boolean
  error: string
  close: () => void
  save: (operation: FormatText) => Promise<boolean>
}

const labels = {outline:uiText("Контур"),shadow:uiText("Тень"),background:uiText("Подложка")}

function differenceLabels(box:FormatValues) {
  return {
    font:uiText("Шрифт ") + fontLabel(fontName(box.font)), size:uiText("Кегль ") + box.size, color:uiText("Цвет"),
    bold:box.bold ? uiText("Жирный") : uiText("Без жирного"), italic:box.italic ? uiText("Курсив") : uiText("Без курсива"),
    caps:box.caps ? uiText("Прописные") : uiText("Исходный регистр"),
    underline:box.underline ? uiText("Подчёркнутый") : uiText("Без подчёркивания"),
    strike:box.strike ? uiText("Зачёркнутый") : uiText("Без зачёркивания"),
    opacity:uiText("Непрозрачность ") + box.opacity + '%',
    line_height:uiText("Между строками ") + box.line_height, tracking:uiText("Между буквами ") + box.tracking,
    align:{left:uiText("Влево"),center:uiText("По центру"),right:uiText("Вправо")}[box.align],
    vertical:{top:uiText("Сверху"),center:uiText("Посередине"),bottom:uiText("Снизу")}[box.vertical],
    outline:box.outline.enabled ? uiText("Контур") : uiText("Без контура"),
    shadow:box.shadow.enabled ? uiText("Тень") : uiText("Без тени"),
    background:box.background.enabled ? uiText("Подложка") : uiText("Без подложки"),
  }
}

function EffectSample({box, active}: {box:TextBox & {text:string}; active?:EffectName}) {
  const effects = box.effects ?? defaults
  const single = active && effects[active].enabled ? active : undefined
  const ink = single ? {...defaults,[single]:effects[single]} : effects
  const words = box.text.trim().split(/\s+/)
  const pair = words.slice(0,2).join(' ')
  const text = pair.length <= 8 && pair ? pair : words.find(word => word.length >= 3 && word.length <= 8) || uiText("Текст")
  const style = plainText({...box,size:undefined,tracking:undefined,align:undefined,line_height:undefined})
  return <div className="effect-sample">
    <small>{single ? labels[single] : uiText("Вместе")}<br/>{uiText("крупно")}</small>
    <div><span style={{...style,...effectStyle(ink)}}>{text}</span></div>
  </div>
}

export function QuickFormat({initial, state, enabled, error, close, save}: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [before] = useState(state)
  const library = before.library!
  const ids = [...new Set(library.items.flatMap(item => item.presentation_id ? [item.presentation_id] : []))]
  const [patch, setPatch] = useState<Edits>({properties:{}})
  const [target, select] = useState(() => Math.max(0,sampleBlocks(initial).findIndex(b => !b.hidden)))
  const [scope, setScope] = useState<FormatText['scope']>('deck')
  const [chosen, choose] = useState<FormatKey[]>()
  const [whole, setWhole] = useState(false)
  const [active, inspect] = useState<EffectName>()
  const [font, previewFont] = useState<string>()
  const [busy, wait] = useState(false)
  const sample = formatSample(initial,target,font ? {...patch,properties:{...patch.properties,font}} : patch)
  const blocks = sampleBlocks(sample)
  const box = blocks[target] ?? blocks.find(b => !b.hidden) ?? blocks[0]
  const dirty = !!(Object.keys(patch.properties).length || patch.outline || patch.shadow || patch.background)
  const {count, first, common, differences} = useMemo(() => {
    const deck = before.plan.map(s => ({id:s.id,kind:s.kind,blocks:sampleBlocks(s)}))
    return formatDifference({...initial,blocks:sampleBlocks(initial)},deck,target)
  }, [before,initial,target])
  const names = first && differenceLabels(first)
  const tags = differences.filter(key => !(key in patch.properties || key in patch))
  // Без правок песня получает вид слайда. Своя правка уходит одна, чтобы не захватить кегль длинного куплета.
  const picked = chosen ?? (dirty ? [] : tags)
  const transfer = scope === 'deck' ? tags.filter(key => picked.includes(key))
    : scope === 'playlist' && whole ? common : []
  const canApply = enabled && !busy && (dirty || transfer.length > 0)
  const frame = useRef<HTMLDivElement>(null)
  const warning = useOverflow(frame,sample,100,true)
  const playlist = library.plans.find(p => p.id === library.plan_id)?.title
  const inPlan = ids.includes(library.presentation_id!)
  const song = before.plan.every(s => s.kind === 'song')
  const scopes = [
    ['deck',(song ? uiText("Песня") : uiText("Презентация")) + ' · ' + count],
    ['playlist',uiText("Плейлист · ") + ids.length], ['slide',uiText("Слайд")],
  ] as const

  useLayoutEffect(() => {
    const node = dialog.current!
    const trigger = document.querySelector('.text-quick')?.getBoundingClientRect()
    node.style.left = Math.max(4,Math.min((trigger?.left ?? 8)-12,window.innerWidth-384))+'px'
    node.style.top = (trigger?.bottom ?? 52) + 4 + 'px'
    node.showModal()
    return () => node.close()
  }, [])

  function change(next:TextFormat) {
    setPatch({...patch,properties:{...patch.properties,...next}})
  }
  function changeEffects(next:TextEffects) {
    const previous = box.effects ?? defaults
    for (const key of ['outline','shadow','background'] as const) {
      if (next[key] === previous[key]) continue
      inspect(key)
      setPatch({...patch,[key]:changeEffect(previous[key],next[key],patch[key])})
    }
  }
  function reset() {
    setPatch({properties:{}})
    choose(undefined)
    setWhole(false)
  }
  async function submit() {
    if (!canApply || !library.presentation_id) return
    const edits = transferFormat(first,transfer,patch)
    wait(true)
    try {
      if (await save({kind:'format_text',scope,target,...edits,slide_id:initial.id,
        library_id:before.library_id,plan_id:library.plan_id,presentation_id:library.presentation_id,
        catalog_version:library.catalog_version ?? 0,expected:scope === 'playlist' ? ids : []})) close()
    } finally { wait(false) }
  }
  return <dialog ref={dialog} className="quick-format studio-editor" aria-label={uiText("Оформление текста")}
    onCancel={e => { e.preventDefault(); if (!busy) close() }}>
    <EditorFonts slides={before.plan}>
      <header><strong>{uiText("Текст · слайд ")}{before.plan.findIndex(s => s.id === initial.id)+1}</strong>
        <button className="icon-button" aria-label={uiText("Закрыть без сохранения")} disabled={busy} onClick={close}><X size={16}/></button>
      </header>
      <fieldset disabled={busy}>
        <select aria-label={uiText("Текстовый блок")} value={target} onChange={e => select(+e.target.value)}>
          {blocks.map((b,i) => <option key={i} value={i} disabled={b.hidden}>
            {i ? uiText("Блок ")+(i+1) : uiText("Основной текст")} · {b.text.slice(0,32)}</option>)}
          <option value="-1">{uiText("Все текстовые блоки")}</option>
        </select>
        <div ref={frame} className="format-preview" style={{aspectRatio:slideRatio(sample)}}
          onClick={e => {
            const copy = (e.target as HTMLElement).closest<HTMLElement>('[data-copy]')
            if (!busy && copy) select(Number(copy.dataset.copy))
          }}>
          <SlideContent material={sample}/>
        </div>
        <div className="canvas-toolbar">
          <TextTools box={box} text={box.text} disabled={busy} change={change}
            previewFont={previewFont} readOnlyText painting={false}/>
        </div>
        <TextAlignment box={box} change={change}/>
        <div onPointerLeave={() => inspect(undefined)} onPointerOver={e =>
          inspect((e.target as HTMLElement).closest<HTMLElement>('[data-effect]')?.dataset.effect as EffectName)}>
          <Effects value={box.effects} change={changeEffects}>
            <EffectSample box={box} active={active}/>
          </Effects>
        </div>
        <div className="format-scope" role="group" aria-label={uiText("Применить к")}>
          {scopes.map(([value,label]) => <button key={value} aria-pressed={scope === value}
            disabled={value === 'playlist' && !inPlan} onClick={() => setScope(value)}>{label}</button>)}
        </div>
        {scope === 'deck' && first && names && tags.length > 0 && <div className="format-differences" role="group"
          aria-label={uiText("Отличия этого слайда")}>
          <small>{uiText("Отличия этого слайда")}</small>
          {tags.map(key => {
            const checked = picked.includes(key)
            return <button key={key} aria-pressed={checked} title={key === 'color' ? first.color : names[key]}
              onClick={() => choose(checked ? picked.filter(k => k !== key) : [...picked,key])}>
              <Check size={14} aria-hidden="true"/>
              {key === 'color' && <i style={{backgroundColor:first.color}}/>}
              <span>{names[key]}</span>
            </button>
          })}
        </div>}
        {scope === 'playlist' && <>
          <label className="format-whole">
            <input type="checkbox" checked={whole} onChange={e => setWhole(e.target.checked)}
              aria-labelledby="format-whole-label" aria-describedby="format-whole-details"/>
            <span><span id="format-whole-label">{uiText("Перенести весь вид этого слайда")}</span>
              <small id="format-whole-details">{uiText("шрифт, кегль, цвет, начертание, выравнивание, эффекты")}</small>
            </span>
          </label>
          <small>{openingQuote}{playlist}{uiText("» · Общие оригиналы изменятся во всех планах. Без слайдов Писания.")}</small>
        </>}
        {!inPlan && <small>{uiText("Чтобы выбрать плейлист, откройте материал из плана.")}</small>}
      </fieldset>
      {warning && <p role="status">{warning}</p>}
      {error && <p role="alert">{error}</p>}
      {!enabled && !busy && <p role="status">{uiText("Сохранение недоступно. Проверьте связь.")}</p>}
      <footer>
        <button className="button" disabled={busy || !(dirty || chosen || whole)} onClick={reset}>{uiText("Сбросить")}</button>
        <button className="button primary" disabled={!canApply} onClick={submit}>
          {scope === 'slide' ? uiText("К слайду") : scope === 'deck' ? song ? uiText("К песне") : uiText("К презентации") : uiText("К плейлисту")}</button>
      </footer>
    </EditorFonts>
  </dialog>
}
