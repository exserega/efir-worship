import { countLabel, uiText } from '../i18n.ts'
import { LayoutGrid, List } from 'lucide-react'
import { useState } from 'react'
import type { Book } from '../transport/bible'

const sections = [5,17,22,27,39,43,44,58,65,66]
export function Contents({books, selected, choose}:{books:Book[]; selected:string; choose:(book:string)=>void}) {
  const [list, setList] = useState(() => localStorage.getItem('efir.books.view') === 'list')
  function view(value:boolean) {
    setList(value)
    localStorage.setItem('efir.books.view', value ? 'list' : 'grid')
  }
  return <>
    <div className="bw-line">
      <span className="bw-muted">{countLabel(books.length, uiText('книг', 'one'), uiText('книг'))}</span>
      <div className="bw-switch">
        <button aria-pressed={!list} onClick={() => view(false)}><LayoutGrid size={14}/>{uiText("Сетка")}</button>
        <button aria-pressed={list} onClick={() => view(true)}><List size={14}/>{uiText("Список")}</button>
      </div>
    </div>
    <div className="bw-scroll bw-contents" data-list={list}>
      {[uiText("Ветхий Завет"),uiText("Новый Завет"),uiText("Другие книги")].map((title,i) => {
        const group = books.filter(b => (b.index < 39 ? 0 : b.index < 66 ? 1 : 2) === i)
        return group.length > 0 && <section key={title}><h3>{title}</h3>
          <div>{group.map(b => <button key={b.name} title={b.name}
            data-family={sections.findIndex(end => b.index < end)} aria-pressed={b.name === selected}
            onClick={() => choose(b.name)}>{list ? b.name : b.short}</button>)}</div>
        </section>
      })}
    </div>
  </>
}

export function Numbers({title, numbers, selected, choose}:{title:string; numbers:number[]; selected?:number; choose:(n:number)=>void}) {
  return <section className="bw-scroll"><h3>{title}</h3><div className="bw-numbers">
    {numbers.map(n => <button key={n} aria-pressed={n === selected} onClick={() => choose(n)}>{n}</button>)}
  </div></section>
}
