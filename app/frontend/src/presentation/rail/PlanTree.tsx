import { uiText } from '../../i18n.ts'
import { useState, type DragEvent, type ReactNode } from 'react'
import { Archive, ChevronDown, ChevronRight, Folder, FolderInput, ListMusic, Pencil, Plus, Trash2 } from 'lucide-react'
import { ActionList } from '../PlanActions'
import type { LibraryCommand, LibraryView, Summary } from '../libraryProtocol'
import { planActions, type Action } from './actions'
import type { useRowMenu } from './RowMenu'
import type { Draft } from './InlineName'

type Props = {
  library:LibraryView
  enabled:boolean
  command:LibraryCommand
  menu:ReturnType<typeof useRowMenu>
  select:(id:string)=>void
  edit:(d:Draft)=>void
  form:(slot:string)=>ReactNode
}

const folderDrag = 'application/x-efir-plan-folder'
const planDrag = 'application/x-efir-plan'

export function PlanTree({library,enabled,command,menu,select,edit,form}:Props) {
  const folders = library.plan_folders ?? []
  const [closed,fold] = useState<string[]>([])
  const [more,expand] = useState(false)
  const visible = library.plans.filter(p => more || !p.archived || p.id === library.plan_id)

  function toggle(id:string) {
    fold(closed.includes(id) ? closed.filter(f => f !== id) : [...closed,id])
  }
  function folderMenu({id,title}:Summary):Action[] {
    return [
      {label:uiText("Новый плейлист…"),icon:Plus,run:() => {
        if (closed.includes(id)) toggle(id)
        edit({slot:'child-'+id,label:uiText("Название плейлиста"),save:value => command({kind:'create_plan',title:value,folder_id:id})})
      }},
      {label:uiText("Переименовать папку…"),icon:Pencil,key:'F2',run:() =>
        edit({slot:id,label:uiText("Название папки"),initial:title,save:value => command({kind:'rename_plan_folder',id,title:value})})},
      {label:uiText("Удалить папку…"),icon:Trash2,input:'confirm',key:'Delete',danger:true,
        hint:uiText("Плейлисты останутся в общем списке."),run:() => command({kind:'delete_plan_folder',id})},
    ]
  }

  function planMenu(plan:Summary):Action[] {
    const actions = planActions(plan,command)
    if (folders.length) actions.splice(2,0,{
      icon:FolderInput,label:uiText("Переместить в папку…"),input:'choice',submit:uiText("Переместить"),
      options:[{id:'',title:uiText("Без папки")},...folders],
      run:value => command({kind:'move_plan',id:plan.id,folder_id:value || null}),
    })
    return actions
  }

  function drag(kind:string,id:string) {
    return {
      draggable:enabled,
      onDragStart(e:DragEvent) {
        e.dataTransfer.setData(kind,id)
        e.dataTransfer.effectAllowed = 'move'
      },
    }
  }

  function drop(folderId:string|null,planId?:string) {
    function allowed(e:DragEvent) {
      return enabled && (e.dataTransfer.types.includes(planDrag) ||
        !planId && e.dataTransfer.types.includes(folderDrag))
    }
    function after(e:DragEvent) {
      const rect = e.currentTarget.getBoundingClientRect()
      return e.clientY > rect.top+rect.height/2
    }
    return {
      onDragOver(e:DragEvent<HTMLElement>) {
        if (!allowed(e)) return
        e.preventDefault()
        e.dataTransfer.dropEffect = 'move'
        e.currentTarget.dataset.edge = planId || e.dataTransfer.types.includes(folderDrag)
          ? after(e) ? 'after' : 'before' : 'inside'
      },
      onDragLeave(e:DragEvent<HTMLElement>) { delete e.currentTarget.dataset.edge },
      onDrop(e:DragEvent<HTMLElement>) {
        delete e.currentTarget.dataset.edge
        if (!allowed(e)) return
        e.preventDefault()
        const folder = e.dataTransfer.getData(folderDrag)
        if (folder) {
          const next = folders[folders.findIndex(f => f.id === folderId)+1]?.id
          const before = folderId && !after(e) ? folderId : next
          if (before !== folder) void command({kind:'move_plan_folder',id:folder,before})
          return
        }
        const id = e.dataTransfer.getData(planDrag)
        const others = visible.filter(p => (p.folder_id ?? null) === folderId)
        const before = planId && after(e) ? others[others.findIndex(p => p.id === planId)+1]?.id : planId
        if (id && id !== before) {
          if (folderId && closed.includes(folderId)) toggle(folderId)
          void command({kind:'move_plan',id,folder_id:folderId,before})
        }
      },
    }
  }

  function renderPlans(folderId:string|null) {
    return visible.filter(p => (p.folder_id ?? null) === folderId).map(item => {
      const actions = menu.row(item.title,() => planMenu(item))
      return <div className="plan-node" key={item.id} data-nested={!!folderId}>
        {form(item.id) ?? <button className="catalog-row" type="button" disabled={!enabled} title={item.title}
          {...actions} {...drag(planDrag,item.id)} {...drop(folderId,item.id)}
          onKeyDown={e => {
            if (enabled && e.key === 'F2') {
              e.preventDefault()
              e.stopPropagation()
              edit({slot:item.id,label:uiText("Название плейлиста"),initial:item.title,
                save:title => command({kind:'rename_plan',plan_id:item.id,title})})
            } else actions.onKeyDown(e)
          }}
          aria-pressed={item.id === library.plan_id} onClick={() => select(item.id)}>
          <ListMusic className="playlist-mark" size={16}/><span>{item.title}</span><small>{item.count}</small>
        </button>}
      </div>
    })
  }
  return <section className="catalog-group" aria-label={uiText("Планы служб")}>
    <div className="catalog-heading" title={uiText("Перетащите сюда плейлист, чтобы вынести его из папки")} {...drop(null)}>
      {library.plans.some(p => p.archived) ?
        <ActionList heading={more ? uiText("Плейлисты с архивом") : uiText("Плейлисты")} custom={uiText("Плейлисты · Архив")}>
          <button type="button" onClick={() => expand(!more)}>
            <Archive size={15}/>{more ? uiText("Скрыть архивные планы") : uiText("Показать архивные планы")}
          </button>
        </ActionList> : <h2>{uiText("Плейлисты")}</h2>}
    </div>
    {form('plan-folder')}
    {form('plan')}
    {folders.map(folder => <div key={folder.id}>
      {form(folder.id) ?? <button className="catalog-row plan-folder" type="button" title={folder.title}
        aria-expanded={!closed.includes(folder.id)} onClick={() => toggle(folder.id)}
        {...menu.row(folder.title,() => folderMenu(folder))} {...drag(folderDrag,folder.id)} {...drop(folder.id)}>
        {closed.includes(folder.id) ? <ChevronRight size={13}/> : <ChevronDown size={13}/>}
        <Folder className="playlist-mark" size={16}/><span>{folder.title}</span>
      </button>}
      {form('child-'+folder.id)}
      {!closed.includes(folder.id) && renderPlans(folder.id)}
    </div>)}
    {renderPlans(null)}
  </section>
}
