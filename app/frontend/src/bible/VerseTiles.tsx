import { uiText } from '../i18n.ts'
import { useEffect, useRef } from 'react'
import { CircleDot } from 'lucide-react'
import type { VerseTemplates } from '../protocol'
import type { Line } from '../transport/bible'
import { SurfaceContent } from '../display/SlideContent'
import { verseMaterial } from '../scripture/VerseNavigator'
import { displayVerse, pages } from '../display/verseLayout'

export function makeTiles(rows:Line[],templates:VerseTemplates) {
  return rows.flatMap(row => {
    const parts = pages(row,templates.audience)
    return parts.map((verse,i) => ({verse,number:row.number,part:i,total:parts.length,
      missing:!!row.parallel_translation && !row.parallel_text}))
  })
}
type Props = {
  tiles:ReturnType<typeof makeTiles>; index:number; first:number; last:number
  measure:(width:number)=>void; reading:boolean; zoom:number; templates:VerseTemplates
  live:ReadonlySet<number>; following:boolean; routes:string[]; removable:boolean
  pick:(i:number,extend:boolean)=>void; take:(i:number)=>void
}
export function VerseTiles({tiles,index,first,last,reading,zoom,templates,live:shown,following,routes,removable,pick,take,measure}:Props) {
  const list = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => measure(entry.contentRect.width))
    observer.observe(list.current!)
    return () => observer.disconnect()
  },[measure])
  useEffect(() => {
    const node = list.current
    if (!node || index < 0) return
    function reveal() {
      const target = node!.children[index] as HTMLElement
      if (!target) return
      const rect = node!.getBoundingClientRect()
      const card = target.getBoundingClientRect()
      if (card.top < rect.top || card.bottom > rect.bottom) node!.scrollTop += card.top-rect.top-(rect.height-card.height)/2
    }
    if (document.activeElement === document.body || node.contains(document.activeElement)) {
      const current = node.children[index] as HTMLElement
      current?.focus({preventScroll:true})
    }
    const observer = new ResizeObserver(reveal)
    observer.observe(node)
    reveal()
    return () => observer.disconnect()
  }, [index,reading,zoom,tiles.length])
  return <div ref={list} className="bw-scroll bw-tiles" data-reading={reading}
    style={{gridTemplateColumns:reading ? '1fr' : 'repeat(auto-fill,minmax(min(100%,'+zoom+'px),1fr))'}}
    onKeyDown={event => {
      const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0
      const vertical = event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0
      if (!step && !vertical) return
      // Когда выбран показанный стих, ← и → меняют показ, как в сетке слайдов.
      if (following && step && !event.shiftKey) return
      event.preventDefault()
      const cols = getComputedStyle(list.current!).gridTemplateColumns.split(' ').length
      const next = index+step+vertical*cols
      if (tiles[next]) {
        pick(next,event.shiftKey)
        ;(list.current!.children[next] as HTMLElement).focus()
      }
    }}>
    {tiles.map(({verse,number,part,total,missing},i) => {
      const live = shown.has(i)
      const chosen = first === last ? index === i : number >= first && number <= last
      const label = verse.reference + (total>1 ? ' · '+(part+1)+'/'+total : '')
      const shownVerse = displayVerse(verse)
      return <button key={label} className="bw-tile" aria-label={label} data-live={live}
        aria-pressed={chosen}
        title={(missing ? uiText("Нет пары во втором переводе") : live && removable ? uiText("Снять с экрана") : uiText("Показать")) + uiText(" · ПКМ — подготовить\n") + shownVerse.text}
        onKeyDown={event => { if (event.repeat && event.key === 'Enter') event.preventDefault() }}
        onContextMenu={event => {
          event.preventDefault()
          event.currentTarget.focus({preventScroll:true})
          pick(i,event.shiftKey)
        }}
        onClick={event => {
          // Второй щелчок двойного нажатия не должен снять только что показанный стих.
          if (event.detail > 1) return
          if (event.shiftKey) pick(i,true)
          else take(i)
        }}>
        {!reading && <div className="bw-frame"><SurfaceContent surface="audience"
          material={{...verseMaterial(verse),verse_templates:templates}}/></div>}
        <span><strong>{label}</strong>{missing ? uiText("Нет пары") : live
          ? <em className="bw-live"><CircleDot size={13}/>{routes.join(' · ') || uiText("В программе")}</em> : chosen ? uiText("Выбрано") : ''}</span>
        {reading && <div>{shownVerse.text}{shownVerse.parallel_text && <p>{shownVerse.parallel_text}</p>}</div>}
      </button>
    })}
  </div>
}
