import { uiText } from '../../i18n.ts'
import { useEffect, useEffectEvent, useRef, useState, type MouseEvent } from 'react'
import { Type, AlignHorizontalJustifyCenter, AlignVerticalJustifyCenter, ArrowDown, ArrowUp, ClipboardPaste,
  FoldHorizontal, Copy, CopyPlus, Eye, EyeOff, Link2Off, Lock, Scissors, SquareSplitVertical, Trash2, Unlock } from 'lucide-react'
import { useProtected } from '../serviceGuard'
import { addAt, canvasPoint } from './textFrames'
import type { Point } from './gridDrop'
import type { Slide, SongLayout, TextBox } from '../../protocol'
import type { useEditorHistory } from './useEditorHistory'
import { editObject } from './songObjects'
import { canMerge, insertTexts, songOf } from './songEdit'
import { cleanText } from './cleanText'
import { EditorMenu, type Action, type Anchor } from './EditorMenu'
import type { Notify, SlideOps } from './useSlideOps'

type History = ReturnType<typeof useEditorHistory>
type Box = TextBox & {text:string}

interface Options {
  history: History
  busy: boolean
  grid: boolean
  selection: number[]
  ops: SlideOps
  notify: Notify
  reset: () => void
  go: (slide: Slide) => void
  select: (i: number) => void
  pick: (indices: number[]) => void
  edit: (index: number) => void
  prepare: (slide: Slide, point?: Point) => void
  add: () => void
}

const editable = 'input,textarea,select,[contenteditable],.canvas-entry'
const plain = (slide: Slide) => !slide.style?.composition

export function useEditorActions({ history, busy, grid, selection, ops, notify, reset, go, select, pick, edit, prepare, add }: Options) {
  const [anchor, open] = useState<Anchor>()
  const clipboard = useRef<Box[]>([])
  const slideCopy = useRef<Slide[]>([])
  // После выхода из окна в системном буфере может лежать более новый текст.
  const outside = useRef(false)
  const locked = useProtected()
  const { selected, slides, commit, batchSelection } = history

  function remember(values: { text: string }[]) {
    outside.current = false
    void navigator.clipboard?.writeText(values.map(v => v.text).join('\n\n')).catch(() => {})
  }

  function slideActions(at: number): Action[] {
    const item = slides[at]
    if (!item) return []
    const { ids } = batchSelection
    const group = ids.size && (item === selected || ids.has(item.id)) ? slides.filter(s => s === selected || ids.has(s.id)) : [item]
    const many = group.length > 1
    const last = slides.indexOf(group[group.length - 1])
    const tail = many ? ' · ' + group.length : ''
    const noun = many ? uiText("слайды") : uiText("слайд")
    const protectedSlide = locked && group.some(s => history.saved.some(slide => slide.id === s.id))
    const stuck = protectedSlide || group.length >= slides.length
    function insert(sources: Slide[]) {
      const copies = sources.map(source => ({ ...source, id: crypto.randomUUID(), reprise: undefined, hotkey: undefined }))
      const next = slides.slice()
      next.splice(last + 1, 0, ...copies)
      reset()
      batchSelection.clear()
      commit(next, copies[0].id)
      focusSlide(last + 1)
    }
    function copy() {
      slideCopy.current = group
      clipboard.current = []
      remember(group)
    }
    function remove() {
      const next = slides.filter(s => !group.includes(s))
      const place = Math.min(slides.indexOf(group[0]), next.length - 1)
      reset()
      batchSelection.clear()
      commit(next, group.includes(selected) ? next[place].id : selected.id)
      focusSlide(place)
      notify(many ? uiText("Удалено слайдов · ") + group.length : uiText("Слайд ") + (at + 1) + uiText(" удалён"), true)
    }
    const result: Action[] = [
      { label: uiText("Копировать ") + noun + tail, icon: Copy, key: 'Ctrl+C', run: copy },
      { label: uiText("Вырезать ") + noun + tail, icon: Scissors, key: 'Ctrl+X', disabled: stuck, run: () => { copy(); remove() } },
      { label: uiText("Вставить слайд"), icon: ClipboardPaste, key: 'Ctrl+V', disabled: slides.length + slideCopy.current.length > 300 || !slideCopy.current.length,
        run: () => insert(slideCopy.current) },
      { label: uiText("Дублировать ") + noun + tail, icon: CopyPlus, key: 'Ctrl+D', disabled: slides.length + group.length > 300, run: () => insert(group) },
      { label: uiText("Удалить ") + noun + tail, icon: Trash2, key: 'Delete', disabled: stuck, run: remove },
    ]
    if (!many && item.kind === 'song') result.push(
      { label: uiText("Разделить на два слайда"), icon: SquareSplitVertical, disabled: !item.text.trim() || slides.length >= 300, run: () => ops.split(at) },
      { label: uiText("Объединить со следующим"), icon: FoldHorizontal, disabled: !canMerge(item, slides[at + 1]), run: () => ops.merge(at) })
    if (!many && item.reprise) result.push({ label: uiText("Отделить повтор"), icon: Link2Off, run: () => detach(item.id) })
    return result
  }

  function focusAfter(selector:string) {
    const dialog = document.querySelector('dialog.studio-editor')
    requestAnimationFrame(() => {
      const nodes = dialog?.querySelectorAll<HTMLElement>(selector)
      const target = Array.from(nodes ?? []).find(node => node.getClientRects().length)
      target?.focus({preventScroll:true})
    })
  }
  // В «Разбивке» возвращаем фокус на карточку, если клавишу нажали в сетке.
  function focusSlide(at: number) {
    const list = document.activeElement?.closest('.studio-navigator') || !grid ? '.studio-navigator ' : '.grid-track '
    focusAfter(list + '[data-slide="' + at + '"]')
  }

  function detach(id: string) {
    commit(slides.map(s => s.id === id ? { ...s, reprise: undefined } : s))
  }

  // Основной текст хранится в самом слайде и идёт в поиск и титры. Стираем слова, рамка остаётся.
  function erase(picked: number[]) {
    const layout = selected.style?.composition
    const primary = !layout || picked.includes(0)
    if (primary && picked.length < 2 && !selected.text) {
      return notify(uiText("Рамка уже пустая. Чтобы удалить слайд, нажмите на его номер и клавишу Del."))
    }
    let material: Slide = selected
    if (primary) material = { ...selected, ...(layout ? editObject(selected, 0, { text: '' }) : { text: '' }) }
    if (layout) {
      const composition = material.style!.composition!
      material = { ...material, style: { ...material.style!, composition: { ...composition,
        additional: composition.additional.filter((_, j) => !picked.includes(j + 1)) } } }
    }
    history.record({ section: selected.section, material })
    const next = primary ? 0 : picked[0] - 1
    select(next)
    focusAfter('[data-object="'+next+'"].canvas-object, .grid-card[data-current=true] [data-block="'+next+'"]')
    notify(primary ? uiText("Текст стёрт") : picked.length > 1 ? uiText("Удалено блоков · ") + picked.length : uiText("Блок удалён"), true)
  }

  function objectActions(layout: SongLayout, i: number): Action[] {
    const boxes = [{ ...layout.primary, text: selected.text }, ...layout.additional]
    const box = boxes[i]
    if (!box) return []
    const picked = selection.includes(i) ? boxes.flatMap((_,j) => selection.includes(j) ? [j] : []) : [i]
    const group = picked.map(j => boxes[j])
    function set(composition: SongLayout, next: number) {
      history.record({ section: selected.section, material: { ...selected, style: { ...selected.style!, composition } } })
      select(next)
      focusAfter('[data-object="'+next+'"].canvas-object, .grid-card[data-current=true] [data-block="'+next+'"]')
    }
    function change(patch: Partial<TextBox>) {
      const material = { ...selected, ...editObject(selected, i, patch) }
      history.record({ section: selected.section, material })
      select(i)
    }
    function paste(values:Box[]) {
      const copies = values.map(value => ({
        ...value, field:undefined, x:Math.max(0, Math.min(value.x + 24, layout.width - value.width)),
        y: Math.max(0, Math.min(value.y + 32, layout.height - value.height)), hidden:false, pinned:false, layer:20,
      }))
      set({ ...layout, additional: [...layout.additional,...copies] }, boxes.length)
    }
    function copy() {
      clipboard.current = group
      slideCopy.current = []
      remember(group)
    }
    const order = boxes.map((b, j) => ({ id: j, z: b.layer ?? j })).sort((a, b) => a.z - b.z)
    const position = order.findIndex(s => s.id === i)
    function move(delta: number) {
      const next = order.slice()
      next.splice(position + delta, 0, ...next.splice(position, 1))
      const layer = (id: number) => next.findIndex(s => s.id === id)
      set({ ...layout, primary: { ...layout.primary, layer: layer(0) },
        additional: layout.additional.map((b, j) => ({ ...b, layer: layer(j + 1) })) }, i)
    }
    const full = (count:number) => layout.additional.length + count > 20
    return [
      { label: uiText("Копировать"), icon: Copy, key: 'Ctrl+C', run: copy },
      { label: uiText("Вырезать"), icon: Scissors, key: 'Ctrl+X', run: () => { copy(); erase(picked) } },
      { label: uiText("Вставить"), icon: ClipboardPaste, key: 'Ctrl+V', disabled: !clipboard.current.length || full(clipboard.current.length), run: () => paste(clipboard.current) },
      { label: uiText("Дублировать"), icon: CopyPlus, key: 'Ctrl+D', disabled: full(group.length), run: () => paste(group) },
      { label: uiText("Вперёд"), icon: ArrowUp, disabled: position === boxes.length - 1, run: () => move(1) },
      { label: uiText("Назад"), icon: ArrowDown, disabled: position === 0, run: () => move(-1) },
      { label: uiText("По центру холста по X"), icon: AlignHorizontalJustifyCenter, disabled: box.pinned,
        run: () => change({ x: (layout.width - box.width) / 2 }) },
      { label: uiText("По центру холста по Y"), icon: AlignVerticalJustifyCenter, disabled: box.pinned,
        run: () => change({ y: (layout.height - box.height) / 2 }) },
      { label: box.pinned ? uiText("Открепить") : uiText("Закрепить на холсте"), icon: box.pinned ? Unlock : Lock,
        run: () => change({ pinned: !box.pinned }) },
      { label: box.hidden ? uiText("Показать блок") : uiText("Скрыть блок"), icon: box.hidden ? Eye : EyeOff, disabled: i === 0,
        run: () => change({ hidden: !box.hidden }) },
      { label: picked.includes(0) ? uiText("Стереть текст") : uiText("Удалить блок"), icon: Trash2, key: 'Delete', run: () => erase(picked) },
    ]
  }
  function actions(origin: HTMLElement) {
    if (origin.dataset.slide !== undefined) return slideActions(+origin.dataset.slide)
    const layout = selected.style?.composition
    return layout ? objectActions(layout, Number(origin.dataset.object ?? origin.dataset.block)) : []
  }
  function onContextMenu(e: MouseEvent) {
    const node = e.target as HTMLElement
    const card = node.closest('.studio-canvas')?.closest<HTMLElement>('[data-card]')
    if (card && !node.closest('.canvas-entry')) {
      e.preventDefault()
      const slide = slides[Number(card.dataset.card)]
      if (busy || slide.kind !== 'song' || !slide.style?.composition) return
      const line = node.closest<HTMLElement>('[data-block]')
      const origin = line ?? card.querySelector<HTMLElement>('.grid-caption')!
      const rect = origin.getBoundingClientRect()
      const x = e.clientX || rect.left, y = e.clientY || rect.top
      prepare(slide, canvasPoint(node, x, y))
      open({ origin, x, y, canvas: slide.id, block: line ? Number(line.dataset.block) : undefined })
      return
    }
    const origin = (e.target as HTMLElement).closest<HTMLElement>('[data-slide],[data-object]')
    if (busy || !origin) return
    e.preventDefault()
    if (origin.dataset.object !== undefined) select(+origin.dataset.object)
    const rect = origin.getBoundingClientRect()
    open({ origin, x: e.clientX || rect.left, y: e.clientY || rect.top })
  }

  type Target = { slide: number; block?: undefined; own: boolean } | { slide?: undefined; block: number; own: boolean }
  // Кнопка панели забирает фокус. Выбранный текст при этом остаётся целью клавиш.
  function targetOf(node: HTMLElement): Target | undefined {
    const origin = node.closest<HTMLElement>('[data-slide],[data-object],.grid-line[data-block]')
    if (origin) {
      if (origin.closest('.grid-card[data-current=false] [data-block]')) return
      if (origin.dataset.slide !== undefined) return { slide: +origin.dataset.slide, own: true }
      return { block: Number(origin.dataset.object ?? origin.dataset.block), own: true }
    }
    if (node.closest('[popover],[role=menu]')) return
    if (selection.length) return { block: selection[0], own: false }
    const idle = node.matches('body,dialog,form')
    if (!grid && plain(selected) && (idle || node.closest('.studio-stage'))) return { block: 0, own: false }
    if (grid && idle) return { slide: slides.indexOf(selected), own: false }
  }

  function step(delta: number, from: number, own: boolean) {
    const at = Math.max(0, Math.min(slides.length - 1, from + delta))
    if (at === from && slides[at] === selected) return
    go(slides[at])
    if (own) focusSlide(at)
  }

  function onKeyDown(e: KeyboardEvent) {
    const node = e.target as HTMLElement
    if (busy || anchor || e.isComposing || e.altKey || e.shiftKey || node.closest(editable)) return
    const mod = e.ctrlKey || e.metaKey
    const active = slides.indexOf(selected)
    const target = targetOf(node)
    if (!mod && ['PageUp', 'PageDown'].includes(e.key)) {
      e.preventDefault()
      return step(e.key === 'PageUp' ? -1 : 1, active, target?.slide !== undefined && target.own)
    }
    if (!target) return
    if (!mod && target.own && target.slide !== undefined && e.key.startsWith('Arrow')) {
      const track = node.closest<HTMLElement>('.grid-track')
      const columns = track ? getComputedStyle(track).gridTemplateColumns.split(' ').length : 1
      e.preventDefault()
      return step({ ArrowUp: -columns, ArrowDown: columns, ArrowLeft: -1, ArrowRight: 1 }[e.key]!, target.slide, true)
    }
    if (!mod && e.key === 'F2') {
      e.preventDefault()
      if (target.slide !== undefined && slides[target.slide] !== selected) go(slides[target.slide])
      if (target.block === undefined) select(0)
      return requestAnimationFrame(() => edit(target.block ?? 0))
    }
    if (mod && e.code === 'KeyA') {
      e.preventDefault()
      const layout = selected.style?.composition
      if (target.block === undefined || grid || !layout) return batchSelection.mark(songOf(slides, selected))
      return pick([layout.primary, ...layout.additional].flatMap((box, i) => box.hidden ? [] : [i]))
    }
    const key = !mod && ['Delete', 'Backspace'].includes(e.key) ? 'Delete' : mod && 'Ctrl+' + e.code.slice(3)
    if (!key || !['Delete', 'Ctrl+C', 'Ctrl+X', 'Ctrl+V', 'Ctrl+D'].includes(key)) return
    // Более новый текст из другой программы придёт событием paste.
    if (key === 'Ctrl+V' && (outside.current || !(clipboard.current.length || slideCopy.current.length))) return
    e.preventDefault()
    if (e.repeat) return
    if (target.block !== undefined && plain(selected)) {
      if (key === 'Delete') erase([0])
      return
    }
    // Отмеченные карточки важнее фокуса внутри одной из них.
    const slideTarget = target.slide ?? (batchSelection.ids.size || key === 'Ctrl+V' && slideCopy.current.length ? active : undefined)
    const layout = selected.style?.composition
    const action = (slideTarget !== undefined ? slideActions(slideTarget) : layout ? objectActions(layout, target.block!) : []).find(a => a.key === key)
    if (!action) return
    if (!action.disabled) { notify(''); action.run() }
    else if (key === 'Delete' || key === 'Ctrl+X') notify(locked ? uiText("В режиме служения сохранённые слайды не удаляются.") : uiText("Последний слайд удалить нельзя."))
  }

  // Текст из другой программы становится слайдами, если выбрана карточка, или новым блоком на холсте.
  function pasteText(text: string, target: Target) {
    const parts = text.replace(/\r\n?/g, '\n').split(/\n[ \t]*\n+/).map(p => p.trim()).filter(Boolean)
    if (!parts.length) return
    if (parts.some(p => p.length > 1600)) return notify(uiText("В одном слайде помещается до 1600 символов. Разделите текст пустыми строками."))
    const layout = selected.style?.composition
    if (selected.kind === 'song' && target.block === undefined) {
      const result = insertTexts(slides, slides.indexOf(selected), parts)
      if (typeof result === 'string') return notify(result)
      reset()
      commit(result.slides, result.active)
      return notify(uiText("Добавлено слайдов · ") + parts.length, true)
    }
    if (!layout) return selected.text ? undefined : history.record({ section: selected.section, material: { ...selected, text: parts.join('\n\n') } })
    const reuse = !selected.text
    if (!reuse && layout.additional.length >= 20) return notify(uiText("На слайде уже 20 дополнительных блоков."))
    const material = reuse ? selected : { ...selected, style: { ...selected.style!, composition: addAt(layout) } }
    const index = reuse ? 0 : layout.additional.length + 1
    history.record({ section: selected.section, material: { ...material, ...editObject(material, index, { text: parts.join('\n') }) } })
    select(index)
    notify(uiText("Текст вставлен новым блоком"), true)
  }

  const inside = (node: EventTarget | null) => node instanceof HTMLElement &&
    (node === document.body || !!node.closest('dialog.studio-editor') && node.closest('dialog') === node.closest('dialog.studio-editor'))
  const pressed = useEffectEvent((e: KeyboardEvent) => { if ((e.target as Element).matches?.('body,dialog.studio-editor') && !e.defaultPrevented) onKeyDown(e) })
  const pasted = useEffectEvent((e: ClipboardEvent) => {
    const node = e.target as HTMLElement
    if (e.defaultPrevented || busy || anchor || !inside(node) || node.closest(editable)) return
    const target = targetOf(node)
    const text = cleanText(e.clipboardData?.getData('text/plain') ?? '')
    if (!target) return
    e.preventDefault()
    const own = [clipboard.current, slideCopy.current].some(list => list.length && cleanText(list.map(v => v.text).join('\n\n')) === text)
    if (text.trim() && !own) return pasteText(text, target)
    const layout = selected.style?.composition
    const action = (slideCopy.current.length ? slideActions(slides.indexOf(selected)) : layout ? objectActions(layout, target.block ?? 0) : [])
      .find(a => a.key === 'Ctrl+V')
    if (action && !action.disabled) action.run()
  })
  useEffect(() => {
    const left = () => { outside.current = true }
    const copied = (e: Event) => { if ((e.target as HTMLElement).closest?.(editable)) left() }
    const key = (e: KeyboardEvent) => pressed(e), paste = (e: ClipboardEvent) => pasted(e)
    window.addEventListener('keydown', key)
    window.addEventListener('paste', paste)
    window.addEventListener('blur', left)
    window.addEventListener('copy', copied)
    window.addEventListener('cut', copied)
    return () => {
      window.removeEventListener('keydown', key)
      window.removeEventListener('paste', paste)
      window.removeEventListener('blur', left)
      window.removeEventListener('copy', copied)
      window.removeEventListener('cut', copied)
    }
  }, [])

  function menuItems(at: Anchor): Action[] {
    if (!at.canvas) return actions(at.origin)
    const layout = selected.style?.composition
    if (!layout || at.canvas !== selected.id) return []
    const items = at.block === undefined ? slideActions(slides.indexOf(selected)) :
      objectActions(layout, at.block)
    return [{ label: uiText("Текст"), icon: Type, run: add, disabled: layout.additional.length >= 20 }, ...items]
  }
  const all = slideActions(slides.indexOf(selected))
  return { detach, onContextMenu, onKeyDown, bulk: (key: string) => all.find(a => a.key === key), menu: anchor && !busy &&
    <EditorMenu anchor={anchor} actions={menuItems(anchor)} close={() => open(undefined)}/> }
}
