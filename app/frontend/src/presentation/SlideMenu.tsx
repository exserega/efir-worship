import { closingQuote, uiText } from '../i18n.ts'
import { Check, ChevronRight } from 'lucide-react'
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { SlideContent } from '../display/SlideContent'
import type { Slide } from '../protocol'
import { activeActions, assignGroup, builtins, sections, type Section, type Theme } from './slideTools'
import { applyTheme } from './themes/layouts'
import type { useSlideTools } from './useSlideTools'
import './slide-menu.css'

export type SlideAction = 'quick' | 'reflow' | 'delete' | { copy: Slide }
export type SlideMenuAnchor = { slide: Slide; origin: HTMLButtonElement; x: number; y: number }
type Sub = 'theme' | 'group' | 'label' | 'action'
type Commands = ReturnType<ReturnType<typeof useSlideTools>['commands']>
type Row = { text: string; run?: () => void; key?: string; sub?: Sub;
  preview?: ReactNode; checked?: boolean; divider?: boolean; keep?: boolean }

function position(point: number, size: number, limit: number) {
  return Math.max(5, Math.min(point, limit - size - 5))
}

export function SlideMenu({ anchor, onClose, tools }: { anchor: SlideMenuAnchor; onClose: () => void; tools: Commands }) {
  const { slide } = anchor
  const { ops, open, presets, store, slides, save, update } = tools
  const [sub, setSub] = useState<Sub>()
  const [stacked, stack] = useState(false)
  const main = useRef<HTMLDivElement>(null)
  const child = useRef<HTMLDivElement>(null)
  const focusChild = useRef(false)
  const hover = useRef<number>(0)
  function change(id?: Sub, focus = false) {
    clearTimeout(hover.current)
    focusChild.current = focus
    if (id && id === sub && focus) child.current?.querySelector('button')?.focus()
    setSub(id)
  }
  function back() {
    const trigger = main.current?.querySelector<HTMLButtonElement>('[aria-expanded=true]')
    change()
    requestAnimationFrame(() => trigger?.focus({ preventScroll:true }))
  }
  function close() {
    anchor.origin.focus({ preventScroll:true })
    onClose()
  }

  useLayoutEffect(() => {
    const el = main.current!
    el.style.left = position(anchor.x, el.offsetWidth, innerWidth) + 'px'
    el.style.top = position(anchor.y, el.offsetHeight, innerHeight) + 'px'
    el.querySelector('button')?.focus({ preventScroll: true })
    function dismiss(event: PointerEvent) {
      if (![el, child.current].some(node => node?.contains(event.target as Node))) onClose()
    }
    window.addEventListener('pointerdown', dismiss)
    window.addEventListener('resize', onClose)
    return () => {
      clearTimeout(hover.current)
      window.removeEventListener('pointerdown', dismiss)
      window.removeEventListener('resize', onClose)
    }
  }, [anchor, onClose])

  useLayoutEffect(() => {
    const pane = child.current
    const root = main.current!
    if (!pane) { stack(false); return }
    const rect = root.getBoundingClientRect()
    const top = root.querySelector('[aria-expanded=true]')!.getBoundingClientRect().top
    const left = rect.right + pane.offsetWidth <= innerWidth - 5 ? rect.right - 2 : rect.left - pane.offsetWidth + 2
    const small = left < 5
    stack(small)
    pane.style.left = position(small ? rect.left : left, pane.offsetWidth, innerWidth) + 'px'
    pane.style.top = position(small ? rect.top : top - 5, pane.offsetHeight, innerHeight) + 'px'
    if (focusChild.current) pane.querySelector('button')?.focus({ preventScroll:true })
  }, [sub, stacked])

  const rows: Row[] = [
    { text:uiText("Быстрое редактирование"), run:ops.quick },
    { text:uiText("Редактировать слайд"), key:'F2', run:ops.edit },
    ...(slide.kind === 'song' && !slide.languages ? [{ text:uiText("Переразбить песню…"), run:ops.reflow }] : []),
    { text:slide.disabled ? uiText("Включить") : uiText("Отключить"), run:ops.toggle },
    { text:uiText("Темы"), sub:'theme', divider:true },
    ...(slide.kind === 'scripture' ? [] : [{ text:uiText("Макет и тема…"), run:() => open('layout') }]),
    ...(slide.kind !== 'scripture' && slide.text.trim() ? [{ text:uiText("Бегущая строка…"),
      checked:!!slide.view?.ticker, run:() => open('ticker') }] : []),
    { text:uiText("Переходы…"), run:() => open('transition') },
    { text:uiText("Горячая клавиша…"), key:slide.hotkey, run:() => open('hotkey') },
    { text:uiText("Автопереход…"), key:slide.actions?.delay ? slide.actions.delay + uiText(" с") : '', run:() => open('delay') },
    { text:uiText("Добавить действие"), sub:'action', divider:true },
    { text:uiText("Добавить действие с мультимедиа…"), run:() => open('media') },
    { text:uiText("Группа"), sub:'group', divider:true },
    { text:uiText("Ярлык"), sub:'label' },
    { text:uiText("Копировать стиль текста"), key:'Alt+Shift+C', run:ops.copyStyle, divider:true },
    { text:uiText("Вставить стиль текста…"), key:'Alt+Shift+V', run:ops.pasteStyle },
    { text:uiText("Вырезать"), key:'Ctrl+X', run:ops.cut, divider:true },
    { text:uiText("Копировать"), key:'Ctrl+C', run:ops.copy },
    { text:uiText("Вставить"), key:'Ctrl+V', run:ops.paste },
    { text:uiText("Дублировать"), key:'Ctrl+D', run:ops.duplicate },
    { text:uiText("Удалить слайд…"), key:'Delete', run:ops.remove },
  ]

  function submenu(id: Sub): Row[] {
    if (id === 'action') return [
      ...(Object.keys(sections) as Section[]).map(k => ({ text:sections[k] + '…',
        checked:activeActions(slide).includes(k), run:() => open(k) })),
      { text:uiText("Панель действий"), key:'Alt+A', divider:true, run:ops.panel },
    ]
    if (id === 'theme') {
      const option = (theme: Theme): Row => {
        const next = applyTheme(slide, theme, 'slides', presets.withMedia)
        if (!next) return { text:theme.name + uiText(" · Нет макета") }
        return { text:theme.name, run:() => update(next),
          preview:<span className="theme-sample"><SlideContent material={next}/></span> }
      }
      return [...builtins.map(option), ...presets.theme.map(option),
        { text:uiText("Применять медиа темы"), checked:presets.withMedia, divider:true, keep:true,
          run:() => store({ ...presets, withMedia:!presets.withMedia }) },
        { text:uiText("Создать тему…"), run:slide.kind==='scripture' ? undefined : () => open('create') },
        { text:uiText("Создать тему из выбранного…"), run:() => open('theme') },
        { text:uiText("Настройки тем…"), run:() => open('themes') }]
    }
    const group = id === 'group'
    return [
      { text:uiText("Правка…"), run:() => open(id) },
      ...(!group ? [{ text:uiText("Ничего"), checked:!slide.label, run:() => update({ ...slide, label:'', label_color:undefined }) }] : []),
      ...presets[id].map(mark => ({ text:mark.name, checked:(group ? slide.section : slide.label) === mark.name,
        preview:<i className="mark-sample" style={{ background:mark.color }}/>,
        run:() => group ? save(assignGroup(slides,slide,mark)) : update({ ...slide, label:mark.name, label_color:mark.color }) })),
      { text:uiText("Настройки…"), divider:true, run:() => open(group ? 'groups' : 'labels') },
    ]
  }

  function menu(items: Row[], title: string, nested = false) {
    return <div ref={nested ? child : main} role="menu" aria-label={title}
      data-covered={!nested && stacked && !!sub} data-panel={nested ? sub : undefined}
      className={'slide-context-menu slide-options' + (nested ? ' slide-submenu' : '')}
      onPointerEnter={() => clearTimeout(hover.current)}
      onScroll={() => { if (!nested && sub) change() }}
      onContextMenu={e => e.preventDefault()} onKeyDown={e => {
        e.stopPropagation()
        if (e.key === 'Escape' || e.key === 'Tab' || e.key === 'ArrowLeft') {
          e.preventDefault()
          if (sub && e.key !== 'Tab') back()
          else close()
          return
        }
        const node = e.target as HTMLButtonElement
        if (e.key === 'ArrowRight' && node.dataset.sub) {
          e.preventDefault()
          change(node.dataset.sub as Sub,true)
        } else if (['ArrowUp','ArrowDown','Home','End'].includes(e.key)) {
          e.preventDefault()
          if (!nested) change()
          const list = Array.from(e.currentTarget.querySelectorAll<HTMLButtonElement>('button:enabled'))
          const index = list.indexOf(node)
          list[e.key === 'Home' ? 0 : e.key === 'End' ? list.length - 1 :
            (index + (e.key === 'ArrowUp' ? -1 : 1) + list.length) % list.length]?.focus()
        } else tools.shortcut(e,close)
      }}>
      {items.map(({ text, run, key, sub:id, preview, checked, divider, keep }, i) =>
        <div key={i}>{divider && <hr/>}
          <button type="button" role="menuitem" disabled={!run && !id} aria-label={text}
            aria-haspopup={id ? 'menu' : undefined} aria-expanded={id ? sub === id : undefined} data-sub={id}
            onPointerEnter={e => {
              clearTimeout(hover.current)
              if (nested || innerWidth < 550 || e.pointerType !== 'mouse' || stacked && sub) return
              hover.current = window.setTimeout(() => change(id), sub ? 170 : 90)
            }}
            onClick={() => { if (id) change(id,true); else { if (!keep) close(); run?.() } }}>
            {checked && <Check className="menu-check" size={14}/>}
            {preview}<span className="menu-caption">{text}</span>
            {key && <kbd>{key}</kbd>}{id && <ChevronRight size={14}/>}
          </button></div>)}
    </div>
  }
  return <>
    {menu(rows,uiText("Действия со слайдом «") + slide.title + closingQuote)}
    {sub && menu([...(stacked ? [{ text:uiText("Назад"), keep:true, run:back }] : []),
      ...submenu(sub)],rows.find(row => row.sub === sub)!.text,true)}
  </>
}
