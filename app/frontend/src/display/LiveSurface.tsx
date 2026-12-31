import { useLayoutEffect, useRef, useState } from 'react'
import { SurfaceContent, type SurfaceProps } from './SlideContent'
import { appear, softSlide, swapCopies, vanish, whenDrawn } from './softChange'
import './live-surface.css'

type Props = SurfaceProps & { held?: boolean; leaving?: boolean }

/** Текст эфира. Прежний слайд остаётся под новым до конца смены. */
export function LiveSurface({ leaving = false, ...props }: Props) {
  const { material, surface } = props
  const identity = surface + JSON.stringify(material)
  const root = useRef<HTMLDivElement>(null)
  const latest = useRef(props)
  const [layers, setLayers] = useState([{ id: 0, identity, props }])
  const [cleared, setCleared] = useState(leaving)
  const current = layers[layers.length - 1]
  if (cleared !== leaving) {
    setCleared(leaving)
    // Снятый слайд не возвращается под следующий показ.
    if (!leaving) setLayers([{ id: current.id + 1, identity, props }])
  } else if (current.identity !== identity) {
    // Экран сцены нужен музыкантам сразу. При быстром листании держим два уходящих слоя.
    const previous = surface === 'stage' ? [] : [...layers.slice(0, -1), { ...current, props: latest.current }].slice(-2)
    setLayers([...previous, { id: current.id + 1, identity, props }])
  }
  useLayoutEffect(() => { latest.current = props })

  const view = material.view
  const transition = view?.transition ?? 'cut'
  const effect = !!material.take_id && !['cut', 'fade', 'instant'].includes(transition)
  const duration = view && transition !== 'cut' ? view.duration : softSlide

  useLayoutEffect(() => {
    if (surface === 'stage') return
    const stack = root.current!
    const nodes = [...stack.children] as HTMLElement[]
    const next = nodes.pop()!
    next.style.opacity = '0'
    let finish = 0
    const cancel = whenDrawn(next, () => {
      const done = () => {
        delete stack.dataset.mixing
        setLayers(list => list.length > 1 ? list.slice(-1) : list)
      }
      const fresh = nodes.filter(node => !node.dataset.leaving)
      if (transition === 'instant') {
        next.style.opacity = ''
        done()
        return
      }
      if (nodes.length) swapCopies(effect ? fresh : nodes, next, duration)
      for (const node of fresh) {
        node.dataset.leaving = 'true'
        vanish(node, duration, effect ? duration * .6 : 0)
      }
      if (effect) next.style.opacity = ''
      else {
        stack.dataset.mixing = 'true'
        appear(next, duration)
      }
      finish = window.setTimeout(done, duration + 30)
    })
    return () => { cancel(); clearTimeout(finish) }
  }, [current.id])

  return <div className="slide-change" ref={root}>
    {layers.map(layer => <div className="slide-layer" key={layer.id}>
      <SurfaceContent {...(layer === current ? props : layer.props)} entrance={layer === current ? effect : false}/>
    </div>)}
  </div>
}
