import { uiText } from '../../i18n.ts'
import { X } from 'lucide-react'
import { useEffect, useEffectEvent, useRef, useState } from 'react'

type Tip = { text: string; undo?: boolean }

// «Вернуть» относится к последней правке. После следующей правки подсказка снимается.
export function useToast(slides: object) {
  const [toast, show] = useState<Tip>()
  const fresh = useRef(false)
  useEffect(() => {
    if (!fresh.current) show(undefined)
    fresh.current = false
  }, [slides])
  function notify(text: string, undo?: boolean) {
    fresh.current = !!undo
    show(text ? { text, undo } : undefined)
  }
  return { toast, notify, hide: () => show(undefined) }
}

// Подсказка видна и при наличии правок. Клавишам и сетке она не мешает.
export function EditorToast({ toast, hide, undo }: { toast?: Tip; hide: () => void; undo: () => void }) {
  const expire = useEffectEvent(hide)
  useEffect(() => {
    if (!toast) return
    const timer = setTimeout(expire, toast.undo ? 7000 : 5000)
    return () => clearTimeout(timer)
  }, [toast])
  return <div className="editor-toast" role="status" data-open={!!toast}>
    {toast && <><span>{toast.text}</span>
      {toast.undo && <button type="button" onClick={() => { hide(); undo() }}>{uiText("Вернуть")}</button>}
      <button type="button" aria-label={uiText("Скрыть подсказку")} onClick={hide}><X size={15}/></button></>}
  </div>
}
