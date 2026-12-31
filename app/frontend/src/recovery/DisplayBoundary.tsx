import { useEffect, type ReactNode } from 'react'
import type { Display } from '../protocol'
import { Boundary } from './Boundary'
import { nextReload, type Attempts } from './reloadDelay'

const key = 'efir-display-recovery'

function plan() {
  let previous: Attempts | null = null
  try { previous = JSON.parse(sessionStorage.getItem(key) ?? 'null') } catch { /* Начинаем счёт заново. */ }
  const next = nextReload(previous, Date.now())
  try { sessionStorage.setItem(key, JSON.stringify(next.attempts)) } catch { /* Повтор важнее счёта. */ }
  return next.delay
}

// Зрители видят обычный пустой экран без текста ошибки.
function Recovering({ surface }: { surface: Display }) {
  useEffect(() => {
    document.documentElement.dataset.display = surface === 'scripture' ? 'obs' : surface
    const timer = setTimeout(() => location.reload(), plan())
    return () => clearTimeout(timer)
  }, [surface])
  return null
}

/** Следующий кадр пробуем показать сразу. Если его нет, страница открывается заново сама. */
export function DisplayBoundary({ surface, frame, children }: { surface: Display; frame?: string; children: ReactNode }) {
  return <Boundary resetKey={frame} fallback={() => <Recovering surface={surface}/>}>{children}</Boundary>
}
