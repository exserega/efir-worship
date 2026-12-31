import { CircleCheck, WandSparkles, X } from 'lucide-react'
import type { Slide } from '../../protocol'
import type { Issue } from './songCheck'

export function CheckPanel({ issues, slides, saving, go, fix, close }: {
  issues: Issue[]
  slides: Slide[]
  saving: boolean
  go: (slide: Slide) => void
  fix: (issues: Issue[]) => void
  close: () => void
}) {
  return <section className="design-panel check-panel" aria-label="Проверка песни">
    <header className="studio-pane-heading"><h3>Проверка песни <span>{issues.length || ''}</span></h3>
      <button type="button" className="icon-button" aria-label="Закрыть панель" onClick={close}><X size={17}/></button>
    </header>
    <div className="check-list">
      {!issues.length && <p className="check-clean"><CircleCheck size={22}/>Замечаний нет. Песню можно показывать.</p>}
      {issues.map(issue => <article key={issue.kind}>
        <h4>{issue.title}</h4>
        <p>{issue.detail}</p>
        <div className="check-slides">{issue.slides.map(id => {
          const at = slides.findIndex(s => s.id === id)
          return at >= 0 && <button key={id} type="button" disabled={saving} aria-label={'Перейти к слайду ' + (at + 1)} onClick={() => go(slides[at])}>{at + 1}</button>
        })}</div>
        <button type="button" className="button" disabled={saving} aria-label={'Исправить · ' + issue.title} onClick={() => fix([issue])}>Исправить</button>
      </article>)}
      {issues.length > 1 && <button type="button" className="button primary" disabled={saving} onClick={() => fix(issues)}>
        <WandSparkles size={16}/>Исправить всё</button>}
    </div>
  </section>
}
