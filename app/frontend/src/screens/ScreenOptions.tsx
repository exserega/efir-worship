import { ChevronLeft } from 'lucide-react'
import { useState } from 'react'
import { Group, Row, Segmented, Switch, labelId } from '../settings/ui'
import { audience, defaults, layerNames, screenCommand } from './outputs'
import type { Settings, Slot } from './outputs'

export type OutputDraft = ReturnType<typeof useOutputDraft>

/** Черновик коррекции выхода. Применяется к окну монитора только по команде. */
export function useOutputDraft(output?: Slot) {
  const [draft, set] = useState<{ slot: string; settings: Settings }>()
  const saved = { ...defaults, ...output?.settings }
  const current = output && draft?.slot === output.slot ? draft.settings : undefined
  const options = current ?? saved
  return {
    options, dirty: !!current,
    change(patch: Partial<Settings>) { if (output) set({ slot: output.slot, settings: { ...options, ...patch } }) },
    reset() { if (output) set({ slot: output.slot, settings: defaults }) },
    cancel() { set(undefined) },
    apply() {
      if (!output) return
      screenCommand('settings', { slot: output.slot, settings: options })
      set(undefined)
    },
  }
}

export function DraftActions({ draft }: { draft: OutputDraft }) {
  return <>
    <span>{draft.dirty ? 'Изменения ещё не на экране' : ''}</span>
    {draft.dirty && <button onClick={draft.cancel}>Отмена</button>}
    <button className="pref-primary apply-screen" disabled={!draft.dirty} onClick={draft.apply}>Применить к экрану</button>
  </>
}

/** Краткое описание коррекции для строки «Цвет, углы и слои». */
export function correction(options: Settings) {
  const parts = []
  if (options.color !== defaults.color) parts.push('цвет')
  if (options.brightness !== 100 || options.contrast !== 100 || options.saturation !== 100) parts.push('яркость')
  if (options.corners.some(Boolean)) parts.push('углы')
  const hidden = (Object.keys(layerNames) as (keyof typeof layerNames)[]).filter(key => !options[key]).length
  if (hidden) parts.push('скрыто слоёв: ' + hidden)
  return parts.length ? 'Изменено: ' + parts.join(', ') : 'Без коррекции'
}

const tabs = [{ value: 'color', label: 'Цвет' }, { value: 'corners', label: 'Углы' }, { value: 'layers', label: 'Слои' }] as const
type Tab = typeof tabs[number]['value']
const corners = ['Верх слева', 'Верх справа', 'Низ справа', 'Низ слева']
const tones = [['brightness', 'Яркость'], ['contrast', 'Контраст'], ['saturation', 'Насыщенность']] as const

/** Прежние вкладки «Цвет», «Углы», «Слои» внутри страницы с возвратом назад. */
export function AdvancedOptions({ output, name, draft, back }: {
  output: Slot; name: string; draft: OutputDraft; back: () => void
}) {
  const [tab, setTab] = useState<Tab>('color')
  const { options, change } = draft
  const choices = tabs.filter(item => item.value !== 'layers' || output.route === audience)
  return <div className="screen-advanced">
    <div className="screen-back">
      <button className="pref-ghost pref-ghost-text" onClick={back}><ChevronLeft size={15} aria-hidden="true"/>Назад</button>
      <strong>{name} · цвет, углы и слои</strong>
    </div>
    <Segmented label="Раздел коррекции" options={[...choices]} value={tab} onChange={setTab}/>
    <Group title={output.label} label={name + ' · коррекция'}
      footer={<>
        <button className="pref-ghost pref-ghost-text" onClick={draft.reset}>Сбросить</button>
        <DraftActions draft={draft}/>
      </>}>
      {tab === 'color' && <>
        <Row name="screen.color" label="Цвет экрана" detail="Фон под содержимым выхода">
          <input type="color" aria-labelledby={labelId('screen.color')} value={options.color}
            onChange={e => change({ color: e.target.value })}/>
        </Row>
        {tones.map(([key, label]) => <Row key={key} name={'screen.' + key} label={label}>
          <div className="pref-range">
            <input type="range" min={0} max={200} aria-labelledby={labelId('screen.' + key)} value={options[key]}
              onChange={e => change({ [key]: +e.target.value })}/>
            <output>{options[key]} %</output>
          </div>
        </Row>)}
      </>}
      {tab === 'corners' && corners.map((label, i) => <Row key={label} name={'screen.corner' + i} label={label}
        detail="Сдвиг угла внутрь, % ширины и высоты">
        {['X', 'Y'].map((axis, j) => {
          const n = i * 2 + j
          return <label key={axis} className="pref-axis">{axis}
            <input type="number" min={0} max={35} step={0.1} value={options.corners[n]}
              aria-label={label + ' · ' + axis} onChange={e => change({
                corners: options.corners.map((v, k) => k === n ? Math.min(35, Math.max(0, +e.target.value)) : v),
              })}/></label>
        })}
      </Row>)}
      {tab === 'layers' && (Object.keys(layerNames) as (keyof typeof layerNames)[]).map(key =>
        <Row key={key} name={'screen.layer.' + key} label={layerNames[key]}>
          <Switch labelledBy={labelId('screen.layer.' + key)} checked={options[key]} onChange={value => change({ [key]: value })}/>
        </Row>)}
    </Group>
  </div>
}
