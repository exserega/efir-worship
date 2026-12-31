import { useLayoutEffect, useRef, useState } from 'react'
import type { CSSProperties, ReactNode } from 'react'
import { PaneDivider } from './PaneDivider'
import { useDesk, type SplitId } from './deskProfiles'

interface Props {
  id: SplitId
  label: string
  first: ReactNode
  rest: ReactNode
  defaultSize: number
  minFirst: number
  minRest: number
  preferredRest?: number
  columns?: boolean
  fitFirst?: boolean
  className?: string
}

export function PaneSplit({ id, label, first, rest, defaultSize, minFirst, minRest, preferredRest, columns = false, fitFirst = false, className }: Props) {
  const host = useRef<HTMLDivElement>(null)
  const { settings, update } = useDesk()
  const [drag, setDrag] = useState<number>()
  const preferred = drag ?? settings[id]
  const [contentHeight, setContentHeight] = useState(0)
  const [available, setAvailable] = useState(0)

  useLayoutEffect(() => {
    const container = host.current
    if (!container) return
    const content = fitFirst ? container.querySelector<HTMLElement>(':scope > .split-first > :first-child') : null
    function measure() {
      if (content) setContentHeight(content.offsetHeight)
      if (container) setAvailable(columns ? container.clientWidth : container.clientHeight)
    }
    const observer = new ResizeObserver(measure)
    measure()
    observer.observe(container)
    if (content) observer.observe(content)
    return () => observer.disconnect()
  }, [columns, fitFirst])

  const divider = 1
  // Reserve space for controls without increasing the grid minimum on short windows.
  const max = Math.max(minFirst, available - Math.max(minRest, preferredRest ?? 0) - divider)
  const automatic = contentHeight ? Math.min(defaultSize, contentHeight) : defaultSize
  const size = Math.min(max, Math.max(minFirst, preferred ?? automatic))
  const style = { '--split-size': size + 'px', '--split-rest': minRest + 'px', '--split-divider': divider + 'px' } as CSSProperties
  return <div ref={host} className={'pane-split ' + (columns ? 'split-columns ' : 'split-rows ') + (className ?? '')} style={style}>
    <div className="split-first" id={id + '-first'}>{first}</div>
    <PaneDivider pane={id} label={label} controls={id + '-first'} horizontal={!columns}
      value={size} min={minFirst} max={max} defaultValue={automatic} onResize={(next, commit) => {
        setDrag(commit ? undefined : next)
        if (commit) update({ [id]: next === automatic ? undefined : next })
      }} />
    <div className="split-rest">{rest}</div>
  </div>
}
