import { uiText } from '../i18n.ts'
import { Effects } from './editor/Effects'
import { FontPicker, SongFontButton } from './editor/FontPicker'
import { newLayout } from './editor/songObjects'
import { AlignCenter, AlignLeft, AlignRight, Bold } from 'lucide-react'
import type { SlideStyle, TextFormat } from '../protocol'

export const themes: { id: SlideStyle['theme']; label: string }[] = [
  { id: 'original', label: uiText("Без фона") },
  { id: 'black', label: uiText("Чёрный") },
  { id: 'charcoal', label: uiText("Уголь") },
  { id: 'ink', label: uiText("Тёмно-синий") },
]
// Прежние цвета больше не предлагаются. Слайды, где они уже выбраны, выглядят как раньше.
const retired: typeof themes = [
  { id: 'pine', label: uiText("Хвоя") },
  { id: 'sand', label: uiText("Светлый песок") },
]

const alignments = [
  { id: 'left', label: uiText("По левому краю"), Icon: AlignLeft },
  { id: 'center', label: uiText("По центру"), Icon: AlignCenter },
  { id: 'right', label: uiText("По правому краю"), Icon: AlignRight },
] as const

export const defaultStyle: SlideStyle = { theme: 'original', align: 'center', scale: 'normal' }

export function ThemeControl({ style, choose }: { style: SlideStyle; choose: (theme: SlideStyle['theme']) => void }) {
  return <div className="appearance-control">
    <span id="slide-theme-label">{uiText("Фон")}</span>
    <div className="theme-options" role="group" aria-labelledby="slide-theme-label">
      {[...themes, ...retired.filter(t => t.id === style.theme)].map(({ id, label }) => <button className="theme-choice" data-theme={id} key={id} type="button"
        aria-pressed={style.theme === id} aria-label={label} title={label}
        onClick={() => choose(id)} />)}
    </div>
    <small>{[...themes, ...retired].find((theme) => theme.id === style.theme)?.label}</small>
  </div>
}

interface AppearanceProps {
  sample: string
  previewFont: (font?: string) => void
  allFonts?: (font: string) => void
  style: SlideStyle
  song: boolean
  disabled: boolean
  onChange: (next: SlideStyle, group?: string) => void
}

export function SlideAppearance({ style, disabled, song, onChange, sample, previewFont, allFonts }: AppearanceProps) {
  const body = style.body_format
  const size = body?.size ?? style.text_size
  const bold = body?.bold ?? style.bold
  const font = body?.font ?? style.font
  function edit<K extends keyof TextFormat>(key:K, value:TextFormat[K], legacy:Partial<SlideStyle>) {
    if (body?.[key] === undefined) onChange({...style,...legacy})
    else onChange({...style,body_format:{...body,[key]:value}})
  }
  return <fieldset className="slide-appearance" disabled={disabled}>
    <legend>{uiText("Оформление")}</legend>
    {song && <label>{uiText("Макет песни")}<select value={style.layout ?? ''} onChange={(event) =>
      onChange({ ...style, layout: event.target.value === 'lyrics_1920x720' ? 'lyrics_1920x720' : null })}>
      <option value="">{uiText("Обычный")}</option>
      <option value="lyrics_1920x720">{uiText("Широкий · 1920 × 720")}</option>
    </select></label>}
    {song && <button type="button" className="button" onClick={() => onChange({ ...style, composition: newLayout(style, sample) })}>
      {uiText("Создать текстовый блок на холсте")}
    </button>}
    {song && style.layout === 'lyrics_1920x720' ? <small>{uiText("Druk Wide Cyr · 60 px · прописные")}</small> : <>
      <ThemeControl style={style} choose={theme => onChange({ ...style, theme })}/>
      <FontPicker sample={sample} preview={previewFont} allowDefault value={font}
        onChange={name => edit('font', name || undefined, {font:name || null})} />
      {allFonts && <SongFontButton font={font} apply={allFonts}/>}
      <div className="appearance-row">
        <label>{uiText("По высоте")}<select value={body?.vertical === 'center' ? '' : body?.vertical ?? style.vertical ?? ''}
          onChange={event => {
            const value = (event.currentTarget.value || null) as SlideStyle['vertical']
            edit('vertical',value ?? 'center',{vertical:value})
          }}>
          <option value="top">{uiText("Сверху")}</option>
          <option value="">{uiText("По центру")}</option>
          <option value="bottom">{uiText("Снизу")}</option>
        </select></label>
        <label>{uiText("Масштаб текста")}<select disabled={size != null} value={style.scale} onChange={(event) => onChange({ ...style, scale: event.target.value as SlideStyle['scale'] })}>
          <option value="small">{uiText("Мелкий")}</option>
          <option value="normal">{uiText("Обычный")}</option>
          <option value="large">{uiText("Крупный")}</option>
        </select></label>
      </div>
      <div className="appearance-row">
        <div className="appearance-control">
          <span id="slide-align-label">{uiText("Выравнивание")}</span>
          <div className="align-options" role="group" aria-labelledby="slide-align-label">
            {alignments.map(({ id, label, Icon }) => <button type="button" className="icon-button" key={id}
              aria-label={label} title={label} aria-pressed={(body?.align ?? style.align) === id}
              onClick={() => edit('align',id,{align:id})}><Icon size={17} /></button>)}
          </div>
        </div>
        <label>{uiText("Размер текста, px")}<input type="number" min={body?.size ? 1 : 24} max={body?.size ? 1024 : 160}
          value={size ?? ''} placeholder={uiText("Авто")} onChange={event => {
            const value = event.target.value ? event.target.valueAsNumber : undefined
            edit('size',value,{text_size:value ?? null})
          }} /></label>
      </div>
      <div className="appearance-control"><span>{uiText("Начертание")}</span>
        <button type="button" className="button" aria-pressed={Boolean(bold)}
          onClick={() => edit('bold',!bold,{bold:bold ? null : true})}><Bold size={15} />{uiText(" Полужирный")}</button>
      </div>
    </>}
    <Effects value={style.effects} change={(effects, group) => onChange({ ...style, effects }, group)} />
  </fieldset>
}
