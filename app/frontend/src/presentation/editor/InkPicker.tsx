import { uiText } from '../../i18n.ts'
import { useState, type ReactNode } from 'react'
import { ToolMenu } from './ToolMenu'

const key = 'efir-recent-colors'
const basic = ['#ffffff', '#f2e8cf', '#ffd75e', '#ff9f43', '#ff6b6b', '#ff8fc7', '#b99cff', '#6fb1ff', '#5fe0d3', '#7ddc84', '#9aa4ad', '#000000']

function readRecent(): string[] {
  try {
    const list = JSON.parse(localStorage.getItem(key) ?? '[]')
    return Array.isArray(list) ? list.filter(c => typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c)).slice(0, 8) : []
  } catch { return [] }
}

export function InkPicker({ color, song = [], change, label = uiText("Цвет текста"), icon = 'A' }: { label?: string; icon?: ReactNode; color: string; song?: string[]; change: (color: string) => void }) {
  const [recent, remember] = useState(readRecent)
  function keep(value: string) {
    const next = [value, ...readRecent().filter(c => c !== value)].slice(0, 8)
    remember(next)
    try { localStorage.setItem(key, JSON.stringify(next)) } catch { /* Цвет применён, список останется до закрытия окна. */ }
  }
  const row = (title: string, list: string[]) => list.length > 0 && <div className="ink-row" role="group" aria-label={title}>
    <small>{title}</small>
    {list.map(value => <button key={value} type="button" title={value} aria-label={title + ' ' + value} style={{ background: value }}
      aria-pressed={value === color.toLowerCase()} onClick={() => { change(value); keep(value) }}/>)}
  </div>
  return <ToolMenu label={label} className="ink-picker" icon={<>{icon}<i style={{ background: color }}/></>}>
    {row(uiText("В песне"), song)}
    {row(uiText("Недавние"), recent.filter(c => !song.includes(c)))}
    {row(uiText("Основные"), basic)}
    <label className="ink-custom">{uiText("Другой цвет")}<input aria-label={uiText("Цвет")} type="color" value={color}
      onChange={e => change(e.target.value)} onBlur={e => { if (![...song, ...basic].includes(e.target.value)) keep(e.target.value) }}/></label>
  </ToolMenu>
}
