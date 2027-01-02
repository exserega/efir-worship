import { countLabel, numberLabel, uiText } from '../../i18n.ts'
import { useEffect, useRef, useState } from 'react'
import { ArrowDown, ArrowUp, Clapperboard, Heading, Image, Layers, MicVocal, Music, Pencil,
  StickyNote, Video, X } from 'lucide-react'
import type { LibraryCommand, LibraryView, PlanExtra } from '../libraryProtocol'
import { fileActions, type Action } from './actions'
import { usePlanDrag, useSelection } from './planDrag'
import type { useRowMenu } from './RowMenu'
import { usePlanDuration } from '../planDuration'

const kinds = {
  section:[Heading,uiText("Раздел")], note:[StickyNote,uiText("Заметка")], image:[Image,uiText("Фото")],
  audio:[Music,uiText("Аудио")], video:[Video,uiText("Видео")], background:[Layers,uiText("Фон")],
  song:[MicVocal,uiText("Песня")], presentation:[Clapperboard,uiText("Презентация")],
} as const

function MediaLabel({extra}:{extra:PlanExtra}) {
  const type = kinds[extra.kind][1]
  const time = usePlanDuration(extra)
  return !extra.asset ? uiText("Нет файла") : time ? type+' · '+time : type
}

type Props = {
  library:LibraryView
  filter:string
  liveItemId?:string|null
  command:LibraryCommand
  menu:ReturnType<typeof useRowMenu>
  enabled:boolean
  collapse:()=>void
  rename:(itemId:string, extra:PlanExtra)=>void
}

export function PlanRows({library,filter,liveItemId,command,menu,enabled,collapse,rename}:Props) {
  const {items,plan_id} = library
  const [viewed,view] = useState('')
  const [error,report] = useState('')
  const drag = usePlanDrag(library,enabled,command,menu,report)
  const presentations = new Map(library.presentations.map(p => [p.id,p]))
  const rows = items.map((item,index) => {
    const file = presentations.get(item.presentation_id)
    const title = item.extra?.title ?? file?.title ?? uiText("Материал недоступен")
    return {item,index,file,title}
  }).filter(row => row.title.toLowerCase().includes(filter.trim().toLowerCase()))
  const selection = useSelection(rows.map(r => r.item.id))
  const container = useRef<HTMLDivElement>(null)
  useEffect(() => {
    function onScroll(event:Event) {
      const id = (event as CustomEvent<string>).detail
      view(id)
      const host = container.current
      if (!host || host.matches(':hover') || host.contains(document.activeElement)) return
      const node = Array.from(host.querySelectorAll<HTMLElement>('[data-position]')).find(n => n.dataset.position === id)
      if (node && host.clientHeight < host.scrollHeight) {
        const row = node.getBoundingClientRect()
        const box = host.getBoundingClientRect()
        if (row.top < box.top) host.scrollTop += row.top-box.top
        else if (row.bottom > box.bottom) host.scrollTop += row.bottom-box.bottom
      }
    }
    window.addEventListener('efir-view-item',onScroll)
    return () => window.removeEventListener('efir-view-item',onScroll)
  },[])

  function extraActions(index:number,extra:PlanExtra):Action[] {
    const item_id = items[index].id
    const actions:Action[] = []
    if (extra.kind === 'section' || extra.kind === 'note') actions.push({
      label:uiText("Изменить…"),icon:Pencil,key:'F2',removesItem:true,run:() => rename(item_id,extra),
    })
    for (const direction of [-1,1] as const) {
      if (items[index+direction]) actions.push({
        label:direction < 0 ? uiText("Поднять") : uiText("Опустить"),icon:direction < 0 ? ArrowUp : ArrowDown,
        run:() => command({kind:'move_plan_item',item_id,plan_id,direction}),
      })
    }
    actions.push({label:uiText("Убрать из плана"),key:'Delete',icon:X,danger:true,
      run:() => command({kind:'remove_plan_item',item_id,plan_id})})
    return actions
  }

  return <>
    {error && <button className="rail-error" onClick={() => report('')}>{error} ×</button>}
    <div ref={container} className="catalog-entries plan-rows" tabIndex={items.length ? -1 : 0}
      aria-label={uiText("Позиции плана")} {...drag.handlers('','')}>
      {!items.length && <p className="catalog-empty muted">{uiText("Перетащите сюда песню или медиа либо нажмите «+».")}</p>}
      {!!items.length && !rows.length && <p className="catalog-empty muted">{uiText("В этом плане нет совпадений.")}</p>}
      {rows.map(({item,file,title,index}) => {
        const {id,extra,presentation_id} = item
        const kind = extra?.kind ?? (file?.song ? 'song' : 'presentation')
        const [Icon,type] = kinds[kind]
        const number = index+1
        const live = id === liveItemId
        const detail = extra ? !['section','note'].includes(extra.kind) && <MediaLabel extra={extra}/> :
          !file?.song && file && countLabel(file.count, uiText('сл.', 'one'), uiText('сл.'))
        return <button className="catalog-row" type="button" key={id} disabled={!enabled || (!file && !extra)}
          {...menu.row(numberLabel + number + ' · ' + title,() => extra ? extraActions(index,extra) :
            fileActions(library,file!,command,menu.history,item))}
          data-kind={kind} style={kind === 'section' ? {backgroundColor:extra?.color ?? '#31546b'} : undefined}
          data-position={id} data-viewed={viewed === id} data-live={live} data-multi={selection.current.includes(id)}
          aria-pressed={library.item_id === id} draggable={enabled}
          title={type+' · '+title+(file?.song ? ' · '+countLabel(file.count, uiText('сл.', 'one'), uiText('сл.')) : '')+(live ? uiText(" · В программе") : '')}
          onDragStart={e => drag.begin(e,selection.group(id))}
          {...drag.handlers(id,title)}
          onClick={async e => {
            if (selection.toggle(e,id)) return
            window.dispatchEvent(new CustomEvent('efir-scroll-item',{detail:id}))
            if (library.item_id === id || await command({kind:'open_presentation',presentation_id,item_id:id})) collapse()
          }}>
          <small className="song-number">{number}</small>
          <Icon size={15} aria-label={type}/><span>{title}</span>
          {live ? <strong>{uiText("В программе")}</strong> : detail && <small className="item-folder">{detail}</small>}
        </button>
      })}
    </div>
  </>
}
