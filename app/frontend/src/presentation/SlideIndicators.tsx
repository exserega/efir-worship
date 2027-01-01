import { uiText } from '../i18n.ts'
import { showNow } from '../transport/showClock'
import { useContext, useEffect, useState } from 'react'
import { ArrowRightToLine, TriangleAlert, MoveHorizontal, EyeOff, Timer, Zap } from 'lucide-react'
import type { Slide } from '../protocol'
import { MissingActions } from './missingActions'
import { activeActions, sections } from './slideTools'

export function SlideIndicators({ item }: { item:Slide }) {
  const actions = activeActions(item)
  const delay = item.actions?.delay
  const missing = useContext(MissingActions)(item)
  if (!item.view?.ticker && !item.disabled && !item.hotkey && !delay && !actions.length && (!item.view || ['cut', 'instant'].includes(item.view.transition))) return null
  return <span className="slide-flags">
    {item.view?.ticker && <span className="slide-delay" title={uiText("Бегущая строка")}><MoveHorizontal size={13}/>{uiText("Строка")}</span>}
    {item.disabled && <EyeOff size={14} aria-label={uiText("Отключён")}/>}
    {item.hotkey && <kbd className="slide-key">{item.hotkey}</kbd>}
    {item.view && !['cut', 'instant'].includes(item.view.transition) && <ArrowRightToLine size={13} aria-label={uiText("Переход")}/>}
    {!!delay && <span className="slide-delay"><Timer size={12}/>{delay}{uiText(" с")}</span>}
    {!!missing.length && <span className="slide-delay" title={missing.join(', ') + uiText(". Слайд покажется без этого действия.")}>
      <TriangleAlert size={13} role="img" aria-label={missing.join(', ')}/>
      <span aria-hidden="true">{missing.length > 1 ? missing.length : missing[0].split(' ')[0]}</span></span>}
    {actions.length > missing.length && <span className="slide-delay" title={actions.map(k => sections[k]).join(', ')}><Zap size={13}/>{actions.length}</span>}
  </span>
}

export function Advance({ deadline, cancel, disabled }: { deadline:number; cancel:()=>void; disabled:boolean }) {
  const [now,tick] = useState(showNow)
  useEffect(() => {
    const id = setInterval(() => tick(showNow()),250)
    return () => clearInterval(id)
  },[])
  return <button type="button" className="button stop-advance" onClick={cancel} disabled={disabled}><Timer size={14}/>
    {uiText("Автопереход через ")}{Math.max(0,Math.ceil((deadline-now)/1000))}{uiText(" с · Остановить")}</button>
}
