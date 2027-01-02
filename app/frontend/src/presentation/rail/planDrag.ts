import { uiText } from '../../i18n.ts'
import { useState, type DragEvent, type MouseEvent } from 'react'
import type { CatalogEntry, LibraryCommand, LibraryView, PlanExtra } from '../libraryProtocol'
import { layoutEntries } from '../catalog/layout'
import { useProtected } from '../serviceGuard'
import { Replace } from 'lucide-react'
import type { useRowMenu } from './RowMenu'

const multiple = 'application/x-efir-multiple'
const positions = 'application/x-efir-positions'
const materials = 'application/x-efir-materials'
const media = 'application/x-efir-plan-media'

export function useSelection(ids:string[]) {
  const [selected,set] = useState<string[]>([])
  const [anchor,start] = useState('')
  const current = ids.filter(id => selected.includes(id))
  function toggle(event:MouseEvent,id:string) {
    if (event.shiftKey && ids.includes(anchor)) {
      const a = ids.indexOf(anchor), b = ids.indexOf(id)
      set(ids.slice(Math.min(a,b),Math.max(a,b)+1))
      return true
    }
    start(id)
    if (event.ctrlKey || event.metaKey) {
      set(current.includes(id) ? current.filter(x => x !== id) : [...current,id])
      return true
    }
    set([])
    return false
  }
  return {toggle, current, group:(id:string) => current.includes(id) ? current : [id], clear:() => set([])}
}

export function dragEntries(event:DragEvent,entries:CatalogEntry[],scope='') {
  if (entries.length > 1) event.dataTransfer.setData(multiple,'true')
  event.dataTransfer.setData(materials,JSON.stringify({entries,scope}))
  event.dataTransfer.effectAllowed = 'copy'
}

type Mark = {id:string; edge:'before'|'after'|'replace'}

export function usePlanDrag(library:LibraryView, enabled:boolean, command:LibraryCommand,
    menu:ReturnType<typeof useRowMenu>, report:(message:string)=>void) {
  const [mark, setMark] = useState<Mark>()
  const locked = useProtected()
  const plan_id = library.plan_id
  const order = library.items.map(i => i.id)
  function handlers(id:string, title:string) {
    function accept(e:DragEvent):Mark | undefined {
      const types = e.dataTransfer.types
      if (!enabled || ![positions,materials,media].some(t => types.includes(t))) return
      e.preventDefault()
      e.stopPropagation()
      const moving = types.includes(positions)
      e.dataTransfer.dropEffect = moving ? 'move' : 'copy'
      const box = e.currentTarget.getBoundingClientRect()
      const y = (e.clientY-box.top)/box.height
      const replace = !moving && !types.includes(multiple) && !locked && id && y > .33 && y < .67
      return {id,edge:replace ? 'replace' : !id || y < .5 ? 'before' : 'after'}
    }
    return {
      'data-edge':mark?.id === id ? mark.edge : undefined,
      'data-replace':mark?.id === id && mark.edge === 'replace' ? uiText('Заменить…') : undefined,
      onDragOver(e:DragEvent) {
        const target = accept(e)
        if (target && (target.id !== mark?.id || target.edge !== mark.edge)) setMark(target)
      },
      onDragLeave(e:DragEvent) {
        if (!(e.relatedTarget instanceof Node) || !e.currentTarget.contains(e.relatedTarget)) setMark(undefined)
      },
      onDrop(e:DragEvent<HTMLElement>) {
        setMark(undefined)
        const target = accept(e)
        if (!target) return
        const before = target.edge === 'after' ? order[order.indexOf(id)+1] : id || undefined
        const payload = e.dataTransfer.getData(positions)
        const drag = e.dataTransfer.getData(materials)
        const asset = e.dataTransfer.getData(media)
        async function apply(replace?:string) {
          try {
            if (payload) {
              const item_ids:string[] = JSON.parse(payload)
              if (before && item_ids.includes(before)) return true
              return command({kind:'place_items',plan_id,item_ids,before})
            }
            const place = replace ? {replace} : {before}
            if (asset) {
              const extra:PlanExtra = JSON.parse(asset)
              return command({kind:'add_extra',plan_id,extra,...place})
            }
            const data:{entries:CatalogEntry[];scope:string} = JSON.parse(drag)
            const entries = await layoutEntries(data.entries)
            return command({kind:'catalog_add',mode:'append',entries,scope:data.scope,plan_id,...place})
          } catch (error) {
            report((error as Error).message)
            return false
          }
        }
        if (target.edge === 'replace') {
          menu.prompt(title,{label:uiText("Заменить позицию?"),icon:Replace,input:'confirm',removesItem:true,
            hint:uiText("Изменится только эта позиция в плане. Оригинал сохранится."),submit:uiText("Заменить"),
            run:() => apply(id)}, e.currentTarget)
        } else void apply()
      },
    }
  }
  function begin(e:DragEvent, ids:string[]) {
    e.dataTransfer.setData(positions,JSON.stringify(ids))
    e.dataTransfer.effectAllowed = 'move'
  }
  return {begin,handlers}
}
