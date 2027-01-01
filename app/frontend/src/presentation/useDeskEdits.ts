import { uiText } from '../i18n.ts'
import { useEffect, useLayoutEffect, useRef } from 'react'
import type { Command, Slide, State } from '../protocol'
import type { LibraryView } from './libraryProtocol'

type Rows = LibraryView['items']
type Change = {kind:'plan'; id:string; before:Rows; after:Rows} |
  {kind:'slides'; id:string; before:Slide[]; after:Slide[]}
type Send = (cmd:Command, applied?:(slide:Slide|undefined, next:State)=>void, undo?:boolean)=>Promise<boolean>

function reference(row:Rows[number]) {
  if (!row.extra) return {presentation_id:row.presentation_id}
  const {asset:_, ...extra} = row.extra
  return extra
}
function matches(a:Rows,b:Rows) {
  return a.length === b.length && a.every((item,i) => item.id === b[i].id &&
    item.presentation_id === b[i].presentation_id)
}
const planSelector = '.plan-rows button[data-position]'
const gridSelector = '.slide-tile[id][data-slide]'
type Focus = {kind:'plan'|'slides'; index:number; id?:string; position?:string}

export function useDeskEdits(state:State | null | undefined, enabled:boolean, send:Send, report:(s:string)=>void) {
  const changes = useRef<Change[]>([])
  const clipboard = useRef<Rows>([])
  const focus = useRef<Focus | undefined>(undefined)
  const library = state?.library
  useLayoutEffect(() => {
    changes.current = []
    clipboard.current = []
    focus.current = undefined
  },[state?.epoch, state?.library_id])

  // Ожидание ответа на короткое время отключает кнопки. Chromium сбрасывает
  // фокус на body. Не перехватываем его, если оператор уже ушёл в другое поле.
  function capture() {
    const node = document.activeElement
    if (!node || !state) return
    if (node.matches(planSelector)) {
      const id = node.getAttribute('data-position')!
      focus.current = {kind:'plan',id,index:library?.items.findIndex(r => r.id === id) ?? 0}
    } else if (node.matches('.slide-tile[data-slide]')) {
      const id = node.getAttribute('data-slide')!
      focus.current = {kind:'slides',id,index:state.plan.findIndex(s => s.id === id),
        position:node.closest<HTMLElement>('.flow-entry')?.dataset.position}
    }
  }
  useLayoutEffect(() => {
    if (!enabled || !focus.current) return
    const {kind,index,id,position} = focus.current
    focus.current = undefined
    if (document.activeElement !== document.body || document.querySelector('dialog[open]')) return
    if (position && position !== library?.item_id) return
    const nodes = Array.from(document.querySelectorAll<HTMLButtonElement>(kind === 'plan' ? planSelector : gridSelector))
    const button = nodes.find(n => (kind === 'plan' ? n.dataset.position : n.dataset.slide) === id)
      ?? nodes[Math.min(index,nodes.length-1)]
    if (button) button.focus({preventScroll:true})
    else if (kind === 'plan') document.querySelector<HTMLElement>('.plan-rows')?.focus()
  })

  function record(cmd:Command, next:State) {
    const updated = next.library
    if (!state || !library || !updated) return
    let change:Change | undefined
    if (cmd.action === 'library' && library.plan_id === updated.plan_id &&
        ['edit_items','add_extra','place_items','move_plan_item','remove_plan_item','catalog_add','insert_presentation',
          'create_passage','create_passages']
          .includes(cmd.operation.kind) && !matches(library.items,updated.items)) {
      change = {kind:'plan',id:library.plan_id,before:library.items,after:updated.items}
    }
    if (library.presentation_id && library.presentation_id === updated.presentation_id &&
        (['save_deck','duplicate','remove','place_slide','edit','add'].includes(cmd.action) ||
          (cmd.action === 'library' && cmd.operation.kind === 'format_text' && cmd.operation.scope !== 'playlist'))) {
      change = {kind:'slides',id:library.presentation_id,before:state.plan,after:next.plan}
    }
    if (change) changes.current = [...changes.current.slice(-19),change]
  }

  function undo(change:Change) {
    if (!library || !state) return
    const stale = () => report(uiText("Состав изменился. Отмена недоступна."))
    function done() { changes.current = changes.current.filter(c => c !== change) }
    if (change.kind === 'slides') {
      if (JSON.stringify(change.after) !== JSON.stringify(state.plan)) return stale()
      void send({action:'save_deck',presentation_id:change.id,before:state.plan,slides:change.before},done,true)
      return
    }
    if (!matches(change.after,library.items)) return stale()
    const expected = library.items.map(r => r.id)
    const retained = new Set(expected)
    const rows = change.before.map(r => retained.has(r.id) ? r.id : reference(r))
    void send({action:'library',operation:{kind:'edit_items',plan_id:change.id,expected,rows}},(_,next) => {
      done()
      // Восстановленные позиции получат новые ID, в том числе у повторов одной песни.
      const ids = new Map(change.before.map((r,i) => [r.id,next.library!.items[i].id]))
      const remap = (list:Rows) => list.map(r => ({...r,id:ids.get(r.id) ?? r.id}))
      for (const previous of changes.current) {
        if (previous.kind !== 'plan' || previous.id !== change.id) continue
        previous.before = remap(previous.before)
        previous.after = remap(previous.after)
      }
    },true)
  }
  useEffect(() => {
    function handle(e:KeyboardEvent) {
      if (!enabled || !library || e.isComposing || e.altKey || e.shiftKey || e.defaultPrevented ||
        !(e.target instanceof HTMLElement) || e.target.closest('textarea,input,select:not(.song-plan-select),[contenteditable]') ||
        document.querySelector('dialog[open], :popover-open, [role=menu]:not([popover])')) return
      const mod = e.ctrlKey || e.metaKey
      const row = e.target.closest<HTMLElement>(planSelector)
      const area = e.target.closest('.plan-rows,.plan-picker,.plan-node')
      const tile = e.target.closest('.slide-tile')
      function consume() { e.preventDefault(); e.stopPropagation() }
      if (mod && e.code === 'KeyZ') {
        if (!area && !tile && e.target !== document.body && !e.target.closest('.catalog-rail,.deck-panel')) return
        const last = [...changes.current].reverse().find(c => c.kind === 'plan'
          ? !tile && c.id === library.plan_id : !area && c.id === library.presentation_id)
        if (last) { consume(); if (!e.repeat) undo(last) }
        return
      }
      const append = e.target === document.body && mod && e.code === 'KeyV' && !library.items.length
      if ((!area && !append) || !(mod ? ['KeyC','KeyV'].includes(e.code) : e.key === 'Delete')) return
      const expected = library.items.map(item => item.id)
      const id = row?.dataset.position
      if (mod && e.code === 'KeyV') {
        if (!clipboard.current.length) return
        consume()
        if (e.repeat) return
        const at = id ? expected.indexOf(id)+1 : expected.length
        const rows = [...expected.slice(0,at),...clipboard.current.map(reference),...expected.slice(at)]
        void send({action:'library',operation:{kind:'edit_items',plan_id:library.plan_id,expected,rows}})
        return
      }
      if (!area || !row || !id) return
      consume()
      if (e.repeat) return
      const ids = new Set(row.dataset.multi === 'true' ?
        [...area.querySelectorAll<HTMLElement>('[data-multi=true]')].map(el => el.dataset.position) : [id])
      if (mod) {
        clipboard.current = library.items.filter(item => ids.has(item.id))
      } else {
        const rows = expected.filter(key => !ids.has(key))
        void send({action:'library',operation:{kind:'edit_items',plan_id:library.plan_id,expected,rows}})
      }
    }
    window.addEventListener('keydown',handle,true)
    return () => window.removeEventListener('keydown',handle,true)
  })
  return {capture,record}
}
