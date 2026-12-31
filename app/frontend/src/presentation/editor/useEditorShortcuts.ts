import { useEffect, useEffectEvent, type RefObject } from 'react'

export function useEditorShortcuts(dialog: RefObject<HTMLDialogElement | null>, form: RefObject<HTMLFormElement | null>,
  blocked: boolean, dirty: boolean, travel: (redo: boolean) => void) {
  // Chromium может перенести фокус в body, когда кнопка сохранения отключается.
  const shortcut = useEffectEvent((event: KeyboardEvent) => {
    if (!dialog.current?.open || event.defaultPrevented || event.isComposing) return
    if (blocked) {
      if ((event.ctrlKey || event.metaKey) && event.code === 'KeyS') event.preventDefault()
      return
    }
    if (event.target !== document.body && !dialog.current.contains(event.target as Node)) return
    if (!event.ctrlKey && !event.metaKey) return
    if (event.code === 'KeyZ' || event.code === 'KeyY') {
      if ((event.target as HTMLElement).closest('.font-menu')) return
      event.preventDefault()
      if (event.target instanceof HTMLInputElement && event.target.type === 'number') {
        event.target.blur()
        event.target.focus()
      }
      travel(event.code === 'KeyY' || event.shiftKey)
    }
    if (event.code === 'KeyS') {
      event.preventDefault()
      form.current?.requestSubmit()
    }
  })
  useEffect(() => {
    const handle = (event: KeyboardEvent) => shortcut(event)
    window.addEventListener('keydown', handle)
    return () => window.removeEventListener('keydown', handle)
  }, [])
  useEffect(() => {
    if (!dirty) return
    function retainDraft(event: BeforeUnloadEvent) { event.preventDefault() }
    window.addEventListener('beforeunload', retainDraft)
    return () => window.removeEventListener('beforeunload', retainDraft)
  }, [dirty])
}
