import { closingQuote, uiText } from '../i18n.ts'
import { audience } from './outputs'
import type { Device, Slot } from './outputs'

export type Role = 'audience' | 'stage' | 'free'

/** Схема мониторов в пропорциях разрешений: номер, разрешение, назначение и цвет роли. */
export function MonitorMap({ devices, slots, slot, names, target, assign }: {
  devices: Device[]; slots: Slot[]; slot: string; names: Record<string, string>; target: string
  assign: (device: Device) => void
}) {
  if (!devices.length) return <div className="pref-card screen-map-card">
    <div className="pref-empty"><strong>{uiText("Windows не сообщает о подключённых мониторах.")}</strong>
      <span>{uiText("Проверьте кабели и нажмите «Обновить мониторы».")}</span></div>
  </div>
  const x = Math.min(...devices.map(d => d.x)), y = Math.min(...devices.map(d => d.y))
  const width = Math.max(...devices.map(d => d.x + d.width)) - x
  const height = Math.max(...devices.map(d => d.y + d.height)) - y
  return <div className="pref-card screen-map-card">
    <div className="display-map"><div style={{ aspectRatio: width + '/' + height, width: 'min(100cqw, ' + 100 * width / height + 'cqh)' }}>
      {devices.map((d, i) => {
        const owner = slots.find(s => s.slot === d.route)
        const role: Role = !d.route ? 'free' : (owner?.route ?? d.route) === audience ? 'audience' : 'stage'
        const purpose = d.route ? names[d.route] ?? (role === 'audience' ? uiText("Зал") : uiText("Сцена")) : d.primary ? uiText("Пульт") : uiText("Свободен")
        return <button key={d.device} title={d.label} aria-label={d.label} data-role={role}
          aria-pressed={d.route === slot} disabled={!!d.route && d.route !== slot}
          onClick={() => assign(d)} style={{
            top: (d.y - y) * 100 / height + '%', left: (d.x - x) * 100 / width + '%',
            width: d.width * 100 / width + '%', height: d.height * 100 / height + '%',
          }}>
          <b>{i + 1}</b><span>{d.width} × {d.height}</span><small>{purpose}</small>
        </button>
      })}
    </div></div>
    <div className="screen-legend">
      <span><i className="pref-dot" data-role="audience"/>{uiText("Зал")}</span>
      <span><i className="pref-dot" data-role="stage"/>{uiText("Сцена")}</span>
      <span><i className="pref-dot"/>{uiText("Свободен")}</span>
      <small>{uiText("Щёлкните монитор, чтобы назначить его выходу «")}{target}{closingQuote}</small>
    </div>
  </div>
}
