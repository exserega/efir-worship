import { uiText } from '../i18n.ts'
import { useLayoutEffect, useRef, useState } from 'react'
import type { KeyboardEvent } from 'react'
import { canLocate } from '../transport/mediaOrigins'
import { createPortal } from 'react-dom'
import { Check, ChevronRight, ArrowLeft } from 'lucide-react'
import type { MediaFit } from './types'
import { alpha, audioPlayback, endings, mode, playback, scaling, type Row } from './options'
import type { useMediaActions } from './useMediaActions'
import './media-menu.css'
import { usePlanPlayback } from '../presentation/PlanPlayback'

type Entry = {
  text: string; key?: string; disabled?: boolean; selected?: boolean
  run?: () => void; items?: Entry[]; divider?: boolean; hint?: string
}

function choices(labels: Record<string, string>, current: string, select: (key: string) => void): Entry[] {
  return Object.entries(labels).map(([value, text]) => ({ text, selected: value === current, run: () => select(value) }))
}

function focusItem(root: HTMLElement | null, last = false) {
  const items = root?.querySelectorAll<HTMLButtonElement>('button:enabled')
  items?.[last ? items.length - 1 : 0]?.focus()
}

type Actions = ReturnType<typeof useMediaActions>

function usePlanEntries(actions: Actions): Entry[] {
  const {enabled, plan, add} = usePlanPlayback()
  const file = actions.menu?.row.file
  if (!file || !plan) return []
  const insert = (background: boolean) => () => {
    actions.close()
    void add(file,background)
  }
  const entries: Entry[] = [{text:uiText("Добавить в план"), disabled:!enabled, run:insert(false)}]
  if (file.kind !== 'audio') entries.push({
    text:uiText("Добавить в план как фон"), disabled:!enabled, run:insert(true),
  })
  return entries
}

export function MediaMenu({ actions, rows, fit }: { actions: Actions; rows: Row[]; fit: MediaFit }) {
  const target = actions.menu!
  const { row } = target
  const video = row.file?.kind === 'video'
  const { options: o, follow } = actions.initial(row)
  const behavior = mode(o)
  const run = (name: string) => () => actions.act(target, name)
  const options = (labels: Record<string, string>, field: keyof typeof o) =>
    choices(labels, String(o[field]), value => actions.quick(target, { [field]: value }))
  const next = rows.findIndex(item => item.key === row.key) + 1
  const menu: Entry[] = [
    { text: uiText("Свойства…"), run: run('Свойства') },
    { text: uiText("Переходы…"), run: run('Переходы') },
    { text: uiText("Поведение"), divider: true, items: choices(
      { false: uiText("Фон"), true: uiText("Передний план") }, String(o.foreground),
      key => actions.quick(target, { foreground: key === 'true' })) },
    { text: uiText("Масштабирование"), items: choices(scaling,
      o.fit ?? fit, value => actions.quick(target, { fit: value as MediaFit })) },
    ...video ? [
      { text: uiText("Поведение при воспроизведении"), divider: true,
        items: choices(playback, behavior, key => {
          if (key === 'count' || key === 'time') actions.inspect(target, 'Воспроизведение', { playback: key })
          else actions.quick(target, { playback: key })
        }) },
      { text: uiText("Поведение в цикле"), disabled: behavior === 'once',
        hint: uiText("Доступно при повторе"), items: [
          { text: uiText("Стандартная"), selected: !o.soft, run: () => actions.quick(target, { soft: false }) },
          { text: uiText("Петля с плавной стыковкой"), selected: o.soft, items: [
            ...[250, 450, 500, 1000, 2000].map(ms => ({ text: ms + uiText(" мс"), selected: o.soft && o.soft_ms === ms,
              run: () => actions.quick(target, { soft: true, soft_ms: ms }) })),
            { text: uiText("Задать длительность…"), run: () => actions.inspect(target, 'Воспроизведение', { soft: true }) },
          ] },
        ] },
      { text: uiText("Поведение для окончания"), disabled: behavior === 'loop',
        hint: uiText("Сначала ограничьте воспроизведение"), items: options(endings, 'end') },
    ] : [{ text: uiText("Тип альфа-канала"), items: options(alpha, 'alpha') }],
    { text: uiText("Следующая вставка"), items: [
      { text: uiText("Без перехода к следующей"), selected: !follow, run: () => actions.quick(target, {}, '') },
      { text: uiText("Следующая по порядку"), selected: follow === 'next', disabled: !rows[next]?.file,
        run: () => actions.quick(target, {}, 'next') },
      { text: uiText("Выбрать материал…"), selected: Boolean(follow && follow !== 'next'), run: run('Воспроизведение') },
    ] },
    ...usePlanEntries(actions),
    { text: uiText("Вырезать"), key: 'Ctrl+X', run: run('cut'), divider: true },
    { text: uiText("Копировать"), key: 'Ctrl+C', run: run('copy') },
    { text: uiText("Вставить"), key: 'Ctrl+V', run: run('paste'), disabled: !actions.clipboard },
    { text: uiText("Дублировать"), key: 'Ctrl+D', run: run('duplicate') },
    { text: uiText("Переименовать…"), key: 'F2', run: run('Переименовать') },
    { text: uiText("Удалить…"), key: 'Delete', disabled: actions.protectedMode, run: run('Удалить') },
    { text: uiText("Открыть расположение файла"), divider: true, run: run('reveal') },
    { text: uiText("Упорядочить по"), items: choices({
      name: uiText("Названию"), type: uiText("Типу"), ...(canLocate && {path:uiText("Пути")}), layer:uiText("Слою"), format:uiText("Формату"),
      duration:uiText("Длительности фрагмента"), original:uiText("Исходной длине"), size: uiText("Размеру"), newest: uiText("Дате добавления"),
      reverse: uiText("Обратный порядок"),
    }, '', key => actions.sort(target,rows,key)) },
  ]

  return <CommandMenu actions={actions} menu={menu}/>
}

export function AudioMenu({ actions, folders, canMove, transfer }: {
  actions: Actions
  folders: { group: { id: string }; path: string }[]
  canMove: boolean
  transfer: (action: 'add' | 'move', id: string) => void
}) {
  const destinations = (action: 'add' | 'move') =>
    folders.map(({ group, path }) => ({ text: path, run: () => transfer(action, group.id) }))
  const planEntries = usePlanEntries(actions)
  const target = actions.menu!
  const { options } = actions.initial(target.row)
  const effect = options.sound_effect
  const run = (name: string) => () => actions.act(target, name)
  return <CommandMenu actions={actions} menu={[
    { text: uiText("Открыть расположение файла"), run: run('reveal') },
    { text: uiText("Поведение при воспроизведении"),
      items: choices(effect ? { once: audioPlayback.once, loop: audioPlayback.loop } : audioPlayback,
        effect && options.audio_playback === 'next' ? 'once' : options.audio_playback, value =>
        actions.quick(target, { audio_playback: value as keyof typeof audioPlayback })) },
    { text: effect ? uiText("Задать тип «аудиодорожка»") : uiText("Задать тип «звуковой эффект»"),
      run: () => actions.quick(target, {
        sound_effect: !effect, audio_playback: 'once',
      }) },
    { text: uiText("Свойства…"), divider: true, run: run('Свойства') },
    ...(folders.length ? [{ text: uiText("Добавить в папку"), items: destinations('add') }] : []),
    ...(canMove && folders.length ? [{ text: uiText("Переместить в папку"), items: destinations('move') }] : []),
    ...planEntries,
    { text: uiText("Переименовать"), key: 'F2', run: run('Переименовать') },
    { text: uiText("Удалить"), divider: true, key: 'Delete', disabled: actions.protectedMode, run: run('Удалить') },
  ]}/>
}

function CommandMenu({ actions, menu }: { actions: Actions; menu: Entry[] }) {
  const target = actions.menu!
  const { row } = target
  const nodes = useRef<(HTMLDivElement | null)[]>([])
  const [path, setPath] = useState<number[]>([])
  const timer = useRef<number>(0)
  const focusBranch = useRef(false)
  const restore = useRef<HTMLElement | null>(null)
  const compact = innerWidth < 680
  const panels = [{ text: row.name, items: menu }]
  for (const index of path) {
    const entry: Entry = panels[panels.length - 1].items[index]
    if (entry?.items) panels.push({ text: entry.text, items: entry.items })
  }

  useLayoutEffect(() => {
    const node = nodes.current[0]!
    node.style.left = Math.max(5, Math.min(target.x, innerWidth - node.offsetWidth - 5)) + 'px'
    const below = innerHeight - node.offsetHeight - 5
    const origin = target.origin.getBoundingClientRect()
    const audio = row.file?.kind === 'audio'
    const y = audio ? origin.bottom : target.y
    const above = (audio ? origin.top : target.y) - node.offsetHeight
    const top = y <= below ? y : above > 5 ? above : below
    node.style.top = Math.max(5, top) + 'px'
    focusItem(node)
    const close = () => actions.close()
    window.addEventListener('resize', close)
    return () => { clearTimeout(timer.current); window.removeEventListener('resize', close) }
  }, [target])

  useLayoutEffect(() => {
    const root = nodes.current[0]!
    for (let i = 1; i <= path.length; i++) {
      const node = nodes.current[i]!
      const anchor = nodes.current[i - 1]!.querySelector<HTMLElement>('[aria-expanded=true]')!
      const rect = anchor.getBoundingClientRect()
      const reserve = i === 1 && panels[i].items.some(entry => entry.items) ? 200 : 0
      const preferLeft = i > 1 && rect.left < root.offsetLeft
      const right = (!preferLeft && rect.right + node.offsetWidth + reserve < innerWidth - 6) ||
        rect.left < node.offsetWidth + 6
      const x = right ? rect.right : rect.left - node.offsetWidth
      node.style.left = (compact ? root.offsetLeft : Math.max(5, x)) + 'px'
      node.style.top = (compact ? root.offsetTop :
        Math.max(5, Math.min(rect.top - 5, innerHeight - node.offsetHeight - 5))) + 'px'
    }
    restore.current?.focus()
    restore.current = null
    if (focusBranch.current) focusItem(nodes.current[path.length])
    focusBranch.current = false
  }, [path])

  function back() {
    const anchor = nodes.current[path.length - 1]?.querySelector<HTMLElement>('[aria-expanded=true]')
    setPath(path.slice(0, -1))
    restore.current = anchor ?? null
  }

  function keydown(e: KeyboardEvent<HTMLDivElement>, depth: number) {
    clearTimeout(timer.current)
    e.stopPropagation()
    const shortcut = actions.shortcut(e)
    if (shortcut && shortcut !== 'menu') {
      e.preventDefault()
      if (!e.repeat && (shortcut !== 'paste' || actions.clipboard)) actions.act(target, shortcut)
      return
    }
    const buttons = Array.from(e.currentTarget.querySelectorAll<HTMLButtonElement>('button:enabled'))
    const index = buttons.indexOf(document.activeElement as HTMLButtonElement)
    if (['ArrowUp', 'ArrowDown', 'Home', 'End', 'Tab', 'Escape', 'ArrowLeft', 'ArrowRight'].includes(e.key)) e.preventDefault()
    if (e.key === 'Escape' || e.key === 'Tab' || e.key === 'ArrowLeft') {
      if (path.length && e.key !== 'Tab') back()
      else actions.close()
    } else if (e.key === 'ArrowRight' && buttons[index]?.hasAttribute('aria-haspopup')) {
      buttons[index].click()
    } else if (['ArrowUp', 'ArrowDown', 'Home', 'End'].includes(e.key)) {
      setPath(path.slice(0, depth))
      const pos = e.key === 'Home' ? 0 : e.key === 'End' ? buttons.length - 1 :
        (index + (e.key === 'ArrowUp' ? -1 : 1) + buttons.length) % buttons.length
      buttons[pos]?.focus()
    }
  }

  function render(entries: Entry[], depth: number) {
    return entries.map(({ text, key, divider, run, disabled, items, selected, hint }, i) =>
      <button key={text} type="button" role={selected === undefined ? 'menuitem' : 'menuitemradio'}
        aria-checked={selected} aria-label={text} title={disabled ? hint : undefined}
        aria-haspopup={items ? 'menu' : undefined} aria-expanded={items ? path[depth] === i : undefined}
        disabled={disabled} data-divider={divider} onPointerMove={e => {
          if (compact || e.pointerType !== 'mouse') return
          clearTimeout(timer.current)
          const button = e.currentTarget
          timer.current = window.setTimeout(() => {
            if (!disabled) button.focus({ preventScroll: true })
            setPath(path.slice(0, depth).concat(items && !disabled ? [i] : []))
          }, 130)
        }} onClick={() => {
          clearTimeout(timer.current)
          if (!items) return run?.()
          focusBranch.current = true
          setPath(path.slice(0, depth).concat(i))
        }}>
        {selected ? <Check size={16}/> : <span/>}
        {text}{items ? <ChevronRight size={14}/> : key && <kbd>{key}</kbd>}
      </button>)
  }

  return createPortal(<div className="media-menu-shield" data-kind={row.file?.kind} onContextMenu={e => e.preventDefault()}
    onClick={e => { if (e.target === e.currentTarget) actions.close() }}>
    {panels.map(({ text, items }, depth) =>
      <div key={depth} ref={node => { nodes.current[depth] = node }}
        className={depth ? 'media-menu media-submenu' : 'media-menu'} role="menu"
        onPointerEnter={() => clearTimeout(timer.current)} aria-label={text} onKeyDown={e => keydown(e, depth)}>
        {compact && depth > 0 && <button type="button" onClick={back}><ArrowLeft size={15}/>{text}</button>}
        {render(items, depth)}
      </div>)}
  </div>, document.body)
}
