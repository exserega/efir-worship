import { useEffect, useRef } from 'react'
import { useShowKeyChoice } from './showKeyChoice'
import { stageHost } from './StageMonitors'
import type { ShowStep } from './useShowStep'

const fields = 'input, textarea, select, [contenteditable], [role=slider], [role=separator]'
const overlays = 'dialog[open], [role=menu]:not([popover]), :popover-open'

type Action = 'next' | 'previous' | 'restore'
const patience = 1000

export function keyDirection(event: KeyboardEvent): 1 | -1 | undefined {
  if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return
  if ([' ', 'ArrowRight', 'PageDown'].includes(event.key)) return 1
  if (['ArrowLeft', 'PageUp'].includes(event.key)) return -1
}

// Пробел, стрелки и кнопки кликера ведут показ. Поля, окна и меню сохраняют свои клавиши.
export function useShowKeys(step: ShowStep, active: boolean, enabled: boolean, connected: boolean) {
  // Быстрое нажатие, пока выполняется прошлая команда или ищется соседний стих. Ждёт одно, последнее.
  const queued = useRef<{ action: Action; time: number }>(undefined)
  useEffect(() => {
    if (!queued.current) return
    const { action, time } = queued.current
    if (!connected || !active || performance.now() - time > patience) queued.current = undefined
    else if (enabled && !step.waiting) {
      queued.current = undefined
      step[action]?.run()
    }
  })
  // Кнопка, на которую только что нажали мышью, не должна перехватывать пробел.
  // До неё, выбранной с клавиатуры, пробел доходит как обычно.
  const pressed = useRef<Element | null>(null)
  useEffect(() => {
    let walking = false
    function remember(event: PointerEvent) {
      queued.current = undefined
      walking = false
      const target = event.target instanceof Element ? event.target : undefined
      // Закрытое окно или меню возвращает фокус кнопке, которая его открыла. Щелчки внутри её не меняют.
      if (!target?.closest(overlays)) pressed.current = target?.closest('button, a, summary, [role=button]') ?? null
    }
    function walk(event: KeyboardEvent) {
      walking = /^(Tab|Home|End|Arrow.+)$/.test(event.key)
    }
    // Ушли с нажатой кнопки стрелками или Tab — дальше и она выбирается с клавиатуры.
    function moved(event: FocusEvent) {
      if (walking && event.target instanceof Element && event.target !== pressed.current &&
          !event.target.closest(overlays)) pressed.current = null
    }
    window.addEventListener('pointerdown', remember, true)
    window.addEventListener('keydown', walk, true)
    window.addEventListener('focusin', moved)
    return () => {
      window.removeEventListener('pointerdown', remember, true)
      window.removeEventListener('keydown', walk, true)
      window.removeEventListener('focusin', moved)
    }
  }, [])
  function press(action: Action) {
    if (!connected) return
    if (enabled && (action === 'restore' || !step.waiting)) step[action]?.run()
    else queued.current = { action, time:performance.now() }
  }
  const { keys, picking } = useShowKeyChoice()
  // Назначенные клавиши, обычно F9 и F8. При включённых экранах их из любой программы передаёт окно Windows.
  // Ими не печатают, поэтому в самом пульте они действуют и в полях, и при открытом окне.
  useEffect(() => {
    if (!active || picking) return
    function receive(event: Event) {
      const message = (event as MessageEvent).data
      if (message === 'show-key:next') press('next')
      if (message === 'show-key:previous') press('previous')
    }
    function handle(event: KeyboardEvent) {
      if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey ||
          event.key !== keys.next && event.key !== keys.previous) return
      event.preventDefault()
      if (!event.repeat) press(event.key === keys.next ? 'next' : 'previous')
    }
    stageHost?.addEventListener('message', receive)
    // Окно поиска не пропускает нажатия дальше себя, поэтому слушаем раньше него.
    window.addEventListener('keydown', handle, true)
    return () => {
      stageHost?.removeEventListener('message', receive)
      window.removeEventListener('keydown', handle, true)
    }
  })
  useEffect(() => {
    function handle(event: KeyboardEvent) {
      if (!active || event.defaultPrevented || event.isComposing || !(event.target instanceof Element) ||
          event.target.closest(fields) || document.querySelector(overlays)) return
      const back = event.key === 'Backspace' && event.ctrlKey && !event.altKey && !event.shiftKey && !event.metaKey
      const direction = keyDirection(event)
      if (!back && !direction) return
      if (event.key === ' ') {
        const verse = event.target.closest<HTMLElement>('.bw-tile')
        // Пока стих не показан, пробел на его карточке показывает именно её.
        if (verse && verse.dataset.live !== 'true' && !step.verse) return
        const button = event.target.closest('button, a, summary, [role=button]')
        if (button && !button.matches('.slide-tile, .bw-tile') && button !== pressed.current) return
      }
      event.preventDefault()
      if (!event.repeat) press(back ? 'restore' : direction === 1 ? 'next' : 'previous')
    }
    window.addEventListener('keydown', handle)
    return () => window.removeEventListener('keydown', handle)
  })
}
