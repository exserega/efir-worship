import { uiText } from '../../i18n.ts'
import { useRef, type ReactNode } from 'react'
import { entry, type SettingId } from '../catalog'
import { Hint } from './Hint'

export function requestError(error: unknown, fallback: string) {
  return error instanceof Error && error.name === 'Error' ? error.message : fallback
}

/** Заголовок страницы настроек с командами страницы справа. */
export function PageHead({ title, children }: { title: string; children?: ReactNode }) {
  return <header className="pref-head">
    <h2>{title}</h2>
    {children && <div className="pref-head-actions">{children}</div>}
  </header>
}

/** Группа строк: серый заголовок над карточкой, ошибка записи с «Повторить» внутри карточки. */
export function Group({ title, note, label, hint, aside, id, children, error, onRetry, footer }: {
  title: string; note?: string; label?: string; hint?: string; aside?: ReactNode; id?: SettingId
  children: ReactNode; error?: string; onRetry?: () => void; footer?: ReactNode
}) {
  const heading = useRef<HTMLHeadingElement>(null)
  return <section className="pref-group" aria-label={label ?? title} data-setting={id}>
    <h3 ref={heading} tabIndex={-1}>
      <span>{title}</span>{note && <span className="pref-note">· {note}</span>}
      {hint && <Hint text={hint}/>}
      {aside && <span className="pref-aside">{aside}</span>}
    </h3>
    <div className="pref-card">
      {children}
      {error && <div className="pref-row pref-error" role="alert">
        <span>{error}</span>
        {onRetry && <button type="button" onClick={() => {
          // Кнопка исчезнет вместе с ошибкой при успехе — переносим фокус на
          // заголовок группы заранее, чтобы он не терялся из открытого диалога.
          heading.current?.focus()
          onRetry()
        }}>{uiText("Повторить")}</button>}
      </div>}
      {footer && <footer className="pref-actions">{footer}</footer>}
    </div>
  </section>
}

export const labelId = (key: string, scope?: string) => 'pref-' + (scope ? scope + '.' : '') + key

/**
 * Строка карточки: слева подпись с «?» и пояснением, справа управление.
 * Подпись и подсказка берутся из каталога, если строка в нём описана.
 */
export function Row({ id, name, scope, label, hint, detail, warn, lead, selected, children, className }: {
  id?: SettingId; name?: string; scope?: string; label?: ReactNode; hint?: string
  detail?: ReactNode; warn?: boolean; lead?: ReactNode; selected?: boolean
  children?: ReactNode; className?: string
}) {
  const known = id ? entry(id) : undefined
  const text = label ?? known?.label
  const help = hint ?? known?.hint
  return <div className={'pref-row' + (className ? ' ' + className : '')} data-setting={id}
    data-selected={selected || undefined}>
    {lead && <div className="pref-lead">{lead}</div>}
    <div className="pref-label">
      <div className="pref-name">
        <span id={labelId(id ?? name ?? '', scope)}>{text}</span>
        {help && <Hint text={help}/>}
      </div>
      {detail && <div className="pref-detail" data-warn={warn || undefined}>{detail}</div>}
    </div>
    {children && <div className="pref-control">{children}</div>}
  </div>
}
