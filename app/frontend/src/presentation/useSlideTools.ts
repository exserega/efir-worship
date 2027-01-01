import { uiText } from '../i18n.ts'
import { useEffect, useState, type KeyboardEvent } from 'react'
import type { Command, Slide, State } from '../protocol'
import { useProtected } from './serviceGuard'
import type { SlideAction } from './SlideMenu'
import { presetsChanged, readPresets, storePresets, type Presets, type Tool } from './slideTools'

export interface SlideControl {
  state: State
  command: (payload: Command) => Promise<boolean>
  onEdit: (slide: Slide) => void
  onAction: (item: Slide, mode: SlideAction) => void
  onDuplicate: (item: Slide) => void
}

let clipboard: Slide | undefined
let style: Slide | undefined

export function useSlideTools({ state, command, onAction, onEdit, onDuplicate }: SlideControl) {
  const [presets, setPresets] = useState(readPresets)
  const [dialog, show] = useState<{ item: Slide; tool: Tool; before: Slide[] }>()
  const [notice, notify] = useState('')
  const locked = useProtected()
  const slides = state.plan
  const presentation_id = state.library?.presentation_id
  // Стиль могли сохранить в редакторе. Без чтения следующая запись пульта его потеряла бы.
  useEffect(() => {
    const reload = () => setPresets(readPresets())
    window.addEventListener(presetsChanged, reload)
    return () => window.removeEventListener(presetsChanged, reload)
  }, [])

  function store(next: Presets) {
    try {
      storePresets(next)
      setPresets(next)
      return true
    } catch {
      notify(uiText("Не удалось сохранить наборы в этом окне."))
      return false
    }
  }

  async function save(next: Slide[], before = slides) {
    if (!presentation_id) return false
    const ok = await command({ action:'save_deck', presentation_id, before, slides: next })
    if (ok) show(undefined)
    return ok
  }

  function update(item: Slide) {
    return save(slides.map(s => s.id === item.id ? item : s))
  }

  function commands(item: Slide) {
    const canInsert = slides.length < 300
    const canRemove = !locked && slides.length > 1
    const canStyle = !!style && !!style.style?.composition === !!item.style?.composition
    const open = (tool: Tool) => show({ item, tool, before: slides })
    async function cut() {
      if (!canRemove) return
      clipboard = item
      const index = slides.indexOf(item)
      const next = slides.filter(s => s.id !== item.id)
      if (await save(next)) {
        const anchor = next[Math.max(0,index - 1)]
        requestAnimationFrame(() => document.getElementById('deck-slide-' + anchor.id)?.focus())
      }
    }
    function paste() {
      if (!clipboard || !canInsert) return
      const copy = { ...clipboard, id: crypto.randomUUID(), hotkey: undefined, reprise: undefined }
      const next = [...slides]
      next.splice(slides.indexOf(item) + 1, 0, copy)
      void save(next)
    }
    const ops = {
      edit: () => onEdit(item), quick: () => onAction(item,'quick'), reflow: () => onAction(item,'reflow'),
      toggle: () => update({ ...item, disabled: !item.disabled }), panel: () => open('clear'),
      duplicate: canInsert ? () => onDuplicate(item) : undefined,
      remove: canRemove ? () => onAction(item,'delete') : undefined,
      copy: () => { clipboard = item }, cut: canRemove ? cut : undefined, paste: canInsert && clipboard ? paste : undefined,
      copyStyle: () => { style = item }, pasteStyle: canStyle ? () => onAction(item,{ copy: style! }) : undefined,
    }
    function shortcut(e: KeyboardEvent, close?: () => void) {
      const key = e.code
      const mod = e.ctrlKey || e.metaKey
      let keys: Record<string, (() => void) | undefined> = {}
      if (mod && !e.altKey && !e.shiftKey) keys = { KeyC:ops.copy, KeyX:ops.cut, KeyV:ops.paste, KeyD:ops.duplicate }
      else if (!mod && e.altKey && e.shiftKey) keys = { KeyC:ops.copyStyle, KeyV:ops.pasteStyle }
      else if (!mod && e.altKey) keys = { KeyA:ops.panel }
      else if (!mod && !e.shiftKey) keys = { Delete:ops.remove, F2:ops.edit }
      const fn = keys[key]
      if (!fn) return
      e.preventDefault()
      e.stopPropagation()
      if (!e.repeat) { close?.(); fn() }
    }
    return { ops, shortcut, open, update, store, presets, slides, save }
  }
  return { commands, dialog, close: () => show(undefined), save, store, presets, notice, notify }
}
