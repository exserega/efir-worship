import { uiText } from '../../i18n.ts'
import { ChevronLeft, ChevronRight, X } from 'lucide-react'
import { useLayoutEffect, useRef, useState } from 'react'
import { SurfaceContent } from '../../display/SlideContent'
import type { Slide } from '../../protocol'
import { HallPicture, type Hall } from './hallBackdrop'

// Полный экран рисует черновик на этом компьютере. Команды показа отсюда не отправляются.
export function Rehearsal({ slides, start, halls, close }: { slides: Slide[]; start: string; halls: Map<string, Hall>; close: (id: string) => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [at, go] = useState(() => Math.max(0, slides.findIndex(s => s.id === start)))
  const slide = slides[at]
  const step = (delta: number) => go(i => Math.max(0, Math.min(slides.length - 1, i + delta)))
  useLayoutEffect(() => {
    const node = dialog.current!
    node.showModal()
    return () => node.close()
  }, [])
  const hall = halls.get(slide.id)
  return <dialog ref={dialog} className="rehearsal" aria-label={uiText("Прогон песни")} onCancel={e => { e.preventDefault(); close(slide.id) }}
    onKeyDown={e => {
      e.stopPropagation()
      if (e.ctrlKey || e.metaKey || e.altKey) return
      const delta = { ArrowRight: 1, ArrowDown: 1, PageDown: 1, ' ': 1, Enter: 1, ArrowLeft: -1, ArrowUp: -1, PageUp: -1, Backspace: -1 }[e.key]
      if (!delta && e.key !== 'Home' && e.key !== 'End') return
      if ((e.target as HTMLElement).closest('.rehearsal-bar') && [' ', 'Enter'].includes(e.key)) return
      e.preventDefault()
      if (delta) step(delta)
      else go(e.key === 'Home' ? 0 : slides.length - 1)
    }}>
    <div className="rehearsal-screen" tabIndex={-1} autoFocus onClick={() => step(1)}>
      <div className={'screen' + (hall?.file && slide.view?.audience !== 'slide' ? ' has-background' : '')}>
        <HallPicture hall={hall}/>
        {slide.view?.audience !== 'media' && <SurfaceContent key={slide.id} surface="audience" material={slide}/>}
      </div>
    </div>
    <footer className="rehearsal-bar">
      <button type="button" className="icon-button" aria-label={uiText("Предыдущий слайд")} disabled={!at} onClick={() => step(-1)}><ChevronLeft size={20}/></button>
      <button type="button" className="icon-button" aria-label={uiText("Следующий слайд")} disabled={at === slides.length - 1} onClick={() => step(1)}><ChevronRight size={20}/></button>
      <strong>{at + 1}{uiText(" из ")}{slides.length}</strong><span>{slide.section}</span>
      <em>{uiText("Прогон. В зал не выводится")}</em>
      <button type="button" className="button" onClick={() => close(slide.id)}><X size={16}/>{uiText("Закрыть (Esc)")}</button>
    </footer>
  </dialog>
}
