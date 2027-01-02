import { numberLabel, uiText } from '../../i18n.ts'
import { useLayoutEffect, useRef, type ReactNode } from 'react'
import type { Slide } from '../../protocol'
import { sameSlide } from './songStyles'
import './draft-dialog.css'

export function sameDeck(a: Slide[], b: Slide[]) {
  return a === b || (a.length === b.length && a.every((s, i) => s === b[i] || sameSlide(s, b[i])))
}

function Version({ slide, index }: { slide?: Slide; index: number }) {
  if (!slide) return <span>{uiText("Нет слайда")}</span>
  const texts = [slide.text, ...(slide.style?.composition?.additional.map(box => box.text) ?? [])]
  const layout = slide.style?.composition
  const boxes = layout && [layout.primary, ...layout.additional]
  return <div>
    <strong>{numberLabel}{index + 1} · {slide.section} · {slide.title}</strong>
    {texts.map((text, i) => {
      const box = boxes?.[i]
      return <div key={i}>
        <p>{text}</p>
        {box && <small>{box.font} · {box.size}{box.bold && uiText(" · Жирный")}{box.italic && uiText(" · Курсив")}{box.hidden && uiText(" · Скрыт")}</small>}
      </div>
    })}
    {slide.reference && <p>{slide.reference}</p>}
  </div>
}

export function Changes({ current, slides, original }: { current: Slide[]; slides: Slide[]; original: Slide[] }) {
  const saved = new Map(current.map((slide, i) => [slide.id, i]))
  const initial = new Map(original.map(slide => [slide.id, slide]))
  const ids = new Map(slides.map((slide, i) => [slide.id, i]))
  const rows = [...new Set([...ids.keys(), ...saved.keys()])].flatMap(id => {
    const left = saved.get(id) ?? -1
    const right = ids.get(id) ?? -1
    const a = current[left], b = slides[right]
    if (left === right && sameSlide(a, b)) return []
    const external = !sameSlide(initial.get(id), a)
    const label = !a || !b ? uiText("Разный состав") : sameSlide(a, b) ? '' :
      a.text === b.text && a.style?.composition?.additional.map(s => s.text).join('\n') ===
        b.style?.composition?.additional.map(s => s.text).join('\n') ? uiText("Оформление или свойства") : uiText("Текст")
    return [<div key={id} className="draft-row">
      <small>{[a && b && left !== right && uiText("Порядок"), label, external && uiText("Оригинал изменён")].filter(Boolean).join(' · ')}</small>
      <Version slide={a} index={left}/><Version slide={b} index={right}/>
    </div>]
  })
  if (!rows.length) return null
  return <section className="draft-diff" tabIndex={0} aria-label={uiText("Различия по слайдам")}>
    <div className="draft-head"><strong>{uiText("В библиотеке")}</strong><strong>{uiText("В черновике")}</strong></div>
    {rows}
  </section>
}

export function DraftDialog({ title, children, cancel, busy, loading }: {
  title: string; children: ReactNode; cancel: () => void; busy?: boolean; loading?: boolean
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useLayoutEffect(() => {
    const node = ref.current!
    node.showModal()
    node.querySelector<HTMLElement>('[data-focus]')?.focus({ preventScroll:true })
    return () => node.close()
  }, [])
  return <dialog className="editor-leave draft-dialog" data-loading={loading} ref={ref} aria-labelledby="draft-title"
    onCancel={e => { e.preventDefault(); e.stopPropagation(); if (!busy) cancel() }}
    onKeyDown={e => {
      e.stopPropagation()
      if ((e.ctrlKey || e.metaKey) && e.code === 'KeyS') e.preventDefault()
    }}>
    <h2 id="draft-title">{title}</h2>
    {children}
  </dialog>
}
