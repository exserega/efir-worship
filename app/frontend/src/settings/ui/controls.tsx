import { useRef, type ButtonHTMLAttributes, type KeyboardEvent, type ReactNode } from 'react'

export type Option<T extends string> = { value: T; label: ReactNode; disabled?: boolean; title?: string }

/** Выбор из 2–4 вариантов. Стрелки переключают вариант, как у группы радиокнопок. */
export function Segmented<T extends string>({ options, value, onChange, disabled, label, labelledBy }: {
  options: Option<T>[]; value: T; onChange: (value: T) => void; disabled?: boolean
  label?: string; labelledBy?: string
}) {
  const group = useRef<HTMLDivElement>(null)
  const enabled = options.filter(option => !disabled && !option.disabled)
  const focusable = enabled.some(option => option.value === value) ? value : enabled[0]?.value

  function step(event: KeyboardEvent, current: T) {
    const shift = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key]
    if (!shift || !enabled.length) return
    event.preventDefault()
    const index = enabled.findIndex(option => option.value === current)
    const next = enabled[(index + shift + enabled.length) % enabled.length]
    onChange(next.value)
    group.current?.querySelector<HTMLElement>(`[data-value="${next.value}"]`)?.focus()
  }

  return <div ref={group} className="pref-segmented" role="radiogroup" aria-label={label} aria-labelledby={labelledBy}>
    {options.map(option => <button key={option.value} type="button" role="radio" data-value={option.value}
      aria-checked={option.value === value} tabIndex={option.value === focusable ? 0 : -1}
      title={option.title} disabled={disabled || option.disabled}
      onClick={() => { if (option.value !== value) onChange(option.value) }}
      onKeyDown={event => step(event, option.value)}>{option.label}</button>)}
  </div>
}

export function Switch({ checked, onChange, disabled, label, labelledBy, title }: {
  checked: boolean; onChange: (value: boolean) => void; disabled?: boolean
  label?: string; labelledBy?: string; title?: string
}) {
  return <input type="checkbox" role="switch" className="pref-switch" checked={checked} disabled={disabled}
    aria-label={label} aria-labelledby={labelledBy} title={title}
    onChange={event => onChange(event.currentTarget.checked)}/>
}

export type Tone = 'ok' | 'off' | 'warn'

/** Метка состояния словами. Цвет только дополняет текст. */
export function Pill({ tone = 'off', children, title }: { tone?: Tone; children: ReactNode; title?: string }) {
  return <span className="pref-pill" data-tone={tone} title={title}>{children}</span>
}

export function Kbd({ children }: { children: ReactNode }) {
  return <kbd className="pref-kbd">{children}</kbd>
}

/** Кнопка-значок без рамки с доступным именем и подсказкой. */
export function IconButton({ label, children, ...props }: { label: string } & ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button type="button" className="pref-ghost" aria-label={label} title={label} {...props}>{children}</button>
}
