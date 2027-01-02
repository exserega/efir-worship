import { uiText } from '../../i18n.ts'
import { useState } from 'react'
import { Check, Undo2 } from 'lucide-react'
import { effectStyle } from '../../display/effectStyle'
import type { TextAccent, TextEffects } from '../../protocol'
import { defaults } from './Effects'
import { Amount, EffectColor } from './EffectControls'

const titles = {
  shadow: uiText("Тень"), glow: uiText("Подсветка"), echo: uiText("Эхо"), outline: uiText("Обводка"), background: uiText("Фон"),
  offset: uiText("Смещение"), hollow: uiText("Контур", 'hollow'), neon: uiText("Неон"), split: uiText("Искажение"),
}
type Layer = 'shadow' | 'outline' | 'background'
type Tile = keyof typeof titles
const tiles = Object.keys(titles) as Tile[]
const layers: Layer[] = ['shadow', 'outline', 'background']
const isLayer = (id: Tile): id is Layer => id === 'shadow' || id === 'outline' || id === 'background'
const inks: Record<TextAccent['kind'], string> = {
  glow: '#91bcff', neon: '#bd83ff', echo: '#6da5f5', offset: '#77bcff', hollow: '#a6d0ff', split: '#ff317c',
}

function withTile(effects: TextEffects, id: Tile): TextEffects {
  if (isLayer(id)) {
    const kind = effects.accent?.kind
    const replace = id === 'outline' && (kind === 'hollow' || kind === 'offset')
    return { ...effects, accent: replace ? undefined : effects.accent, [id]: { ...effects[id], enabled: true } }
  }
  const outline = id === 'hollow' || id === 'offset' ? { ...effects.outline, enabled: false } : effects.outline
  return { ...effects, outline, accent: { kind: id, color: inks[id], amount: 55 } }
}

function sample(id: Tile) {
  const style = withTile(defaults, id)
  if (id === 'shadow') style.shadow = { enabled: true, amount: 96, color: '#03050c', angle: 35, blur: 43 }
  if (id === 'outline') style.outline = { enabled: true, amount: 82, color: '#3977c6' }
  if (id === 'background') style.background = { enabled: true, amount: 84, color: '#315988', radius: 18, spread: 25 }
  return effectStyle(style)
}

interface Props {
  value?: TextEffects | null
  change: (effects?: TextEffects, group?: string) => void
  multiline: boolean
}

export function EffectGallery({ value, change, multiline }: Props) {
  const effects = value ?? defaults
  const active = (id: Tile) => isLayer(id) ? effects[id].enabled : effects.accent?.kind === id
  const [focus, setFocus] = useState<Tile>()
  const selected = focus && active(focus) ? focus : effects.accent?.kind ?? layers.find(active)
  const name = selected ? titles[selected] : ''
  const item = selected && (isLayer(selected) ? effects[selected] : effects.accent)
  const [editingCurve, setEditingCurve] = useState(false)
  const curve = effects.curve ?? 0

  function update(patch: Partial<typeof effects.shadow & typeof effects.background>, key: string) {
    if (!selected || !item) return
    change({ ...effects, [isLayer(selected) ? selected : 'accent']: { ...item, ...patch } }, selected + '-' + key)
  }

  function toggle(id: Tile) {
    if (active(id) && selected === id) {
      change(isLayer(id) ? { ...effects, [id]: { ...effects[id], enabled: false } } : { ...effects, accent: undefined })
    } else {
      if (!active(id)) change(withTile(effects, id))
      setFocus(id)
    }
  }

  return <>
    <div className="design-grid">
      {tiles.map(id => <button type="button" key={id} aria-label={titles[id]} aria-pressed={active(id)}
        data-current={selected === id} title={selected === id ? uiText("Отключить · ") + titles[id] : titles[id]} onClick={() => toggle(id)}>
        <span><b style={sample(id)}>{uiText("Аа")}</b>{active(id) && <Check size={14}/>}</span>{titles[id]}
      </button>)}
    </div>
    {item && selected && <div className="fx-settings" key={selected}>
      <div className="fx-heading"><strong>{name}</strong>
        <button type="button" onClick={() => toggle(selected)}>{uiText("Отключить")}</button>
      </div>
      <Amount name={selected === 'background' ? uiText("Непрозрачность") : selected === 'outline' || selected === 'hollow' ?
        uiText("Толщина") : selected === 'glow' || selected === 'neon' ? uiText("Интенсивность") : uiText("Сдвиг")}
        effect={name} value={item.amount} change={amount => update({ amount }, 'amount')} />
      {selected === 'shadow' && <>
        <Amount name={uiText('Направление, °')} effect={name} min={-180} max={180} value={effects.shadow.angle ?? 0}
          change={angle => update({ angle }, 'angle')} />
        <Amount name={uiText('Размытие')} effect={name} min={0} value={effects.shadow.blur ?? item.amount}
          change={blur => update({ blur }, 'blur')} />
      </>}
      {selected === 'background' && <>
        <Amount name={uiText('Скругление')} effect={name} min={0} value={effects.background.radius ?? 0}
          change={radius => update({ radius }, 'radius')} />
        <Amount name={uiText('Расширение')} effect={name} min={0} value={effects.background.spread ?? 0}
          change={spread => update({ spread }, 'spread')} />
      </>}
      <EffectColor name={name} color={item.color} change={color => update({ color }, 'color')} />
    </div>}
    <div className="fx-settings">
      <div className="fx-heading"><strong>{uiText("Изгиб строки")}</strong><button type="button" disabled={!curve && multiline}
        aria-pressed={!!curve} onClick={() => {
          setEditingCurve(false)
          change({ ...effects, curve: curve ? 0 : 40 })
        }}>{curve ? uiText("Выпрямить") : uiText("Изогнуть")}</button></div>
      {(editingCurve || !!curve) && <Amount effect={uiText("Текст")} name={uiText('Изгиб')} min={-100} value={curve}
        change={next => { setEditingCurve(true); change({ ...effects, curve: next }, 'curve') }} />}
      {(multiline || !!curve) && <small>{uiText("Изгиб виден у одной строки без переносов после завершения ввода.")}</small>}
    </div>
    <button type="button" className="button fx-clear" disabled={!selected && !curve} onClick={() => { setEditingCurve(false); change() }}>
      <Undo2 size={14}/>{uiText("Убрать все эффекты")}
    </button>
  </>
}
