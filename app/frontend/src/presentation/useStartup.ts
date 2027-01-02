import { uiText } from '../i18n.ts'
import { useEffect, useRef, useState } from 'react'
import type { Command, State, Surface } from '../protocol'
import type { Displays } from '../screens/outputs'
import { stageHost } from './StageMonitors'

const key = 'efir-startup-applied'
const outputs = ['audience', 'stage'] as const
const waitLimitMs = 10000
const surfaceNames: Record<(typeof outputs)[number], string> = { audience: uiText("Зал"), stage: uiText("Сцена") }

// Готовность монитора Windows для выхода: true — окно вышло из «Подключение…»,
// false — ещё грузится, null — монитор для этого выхода не назначен вовсе.
function monitorReady(displays: Displays | undefined, surface: Surface): boolean | null {
  const assigned = displays?.slots?.filter(slot => slot.route === '/display/' + surface && slot.device) ?? []
  if (!assigned.length) return null
  return assigned.every(slot => slot.status !== 'loading')
}

export function useStartup(
  state: State | null, ready: boolean, physical: boolean, displays: Displays | undefined,
  service: { active: boolean; change: (value: boolean) => void },
  command: (cmd: Command) => Promise<boolean>, setMessage: (text: string) => void,
) {
  const done = useRef(false)
  const checked = useRef(false)
  const sending = useRef(false)
  const waitSince = useRef<Partial<Record<Surface, number>>>({})
  const [step, setStep] = useState(0)
  const [, retry] = useState(0)

  useEffect(() => {
    if (!checked.current && state) {
      checked.current = true
      try {
        if (sessionStorage.getItem(key) || localStorage.getItem(key) === state.epoch) done.current = true
      } catch {
        done.current = true
      }
    }
    if (done.current || !ready || !state?.preferences || sending.current || step > outputs.length) return
    // Монитор Windows ещё не ответил со списком экранов — не решаем заранее.
    if (stageHost && !displays) return

    const prefs = state.preferences
    const surface = outputs[step]
    if (!surface) {
      if (prefs.startup_service && !service.active) service.change(true)
      done.current = true
      try {
        sessionStorage.setItem(key, '1')
        localStorage.setItem(key, state.epoch)
      } catch { /* Хранилище недоступно. */ }
      setStep(step + 1)
      return
    }

    const selected = surface === 'audience' ? prefs.startup_audience : prefs.startup_stage
    if (!selected || service.active || (state.armed && state.outputs[surface].enabled !== false)) {
      delete waitSince.current[surface]
      setStep(step + 1)
      return
    }

    if (physical) {
      const slot = monitorReady(displays, surface)
      if (slot === null) {
        // Монитор для этого выхода не назначен — включать нечего.
        delete waitSince.current[surface]
        setStep(step + 1)
        return
      }
      if (!slot) {
        const since = waitSince.current[surface] ?? (waitSince.current[surface] = Date.now())
        if (Date.now() - since < waitLimitMs) {
          const timer = setTimeout(() => retry(x => x + 1), 300)
          return () => clearTimeout(timer)
        }
        setMessage(uiText("Монитор для вывода «") + surfaceNames[surface] + uiText("» не успел подключиться. Включите выход вручную."))
        delete waitSince.current[surface]
        setStep(step + 1)
        return
      }
    }
    delete waitSince.current[surface]

    // Следующий выход проверяем после ответа, когда пульт получил новую ревизию.
    sending.current = true
    void command({ action: 'screen', surface, value: true }).finally(() => {
      sending.current = false
      setStep(step + 1)
    })
  }, [state, ready, physical, displays, service, command, step, setMessage])
}
