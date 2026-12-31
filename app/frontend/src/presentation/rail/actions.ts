import { askLanguage, openLanguages } from '../languages/request'
import { Languages, ArrowDown, ArrowUp, History, Copy, FilePlus2, FolderInput, ListPlus, MoveRight, Pencil, Scaling,
  SquarePen, Trash2, X, type LucideIcon } from 'lucide-react'
import type { LibraryCommand, LibraryView, Summary } from '../libraryProtocol'

type Item = LibraryView['items'][number]
type File = LibraryView['presentations'][number]

export interface Action {
  label: string
  icon: LucideIcon
  run: (value:string, height:number) => Promise<boolean> | void
  input?: 'title'|'choice'|'size'|'confirm'
  initial?: string
  options?: Pick<Summary,'id'|'title'>[]
  hint?: string
  submit?: string
  divide?: boolean
  removesItem?: boolean
  danger?: boolean
  blocked?: boolean
  key?: 'Delete'|'Ctrl+D'|'F2'
}

export function copyName(title:string) {
  return title.slice(0,92) + ' · копия'
}

export function planActions(plan:Summary, command:LibraryCommand):Action[] {
  const id = plan.id
  return [
    {label:'Переименовать план…', icon:Pencil, input:'title', key:'F2', initial:plan.title,
      run:title => command({kind:'rename_plan',plan_id:id,title})},
    {label:'Дублировать план…', icon:Copy, input:'title', key:'Ctrl+D', initial:copyName(plan.title),
      hint:'Новый план сохранит порядок и ссылки на те же оригиналы.', submit:'Создать',
      run:title => command({kind:'duplicate_plan',id,title})},
    {label:'Удалить план…', icon:Trash2, input:'confirm', key:'Delete', danger:true, divide:true,
      hint:'Все позиции этого плана будут удалены. Материалы останутся в библиотеке.',
      run:() => command({kind:'delete_plan',id})},
  ]
}

export function folderActions(folder:Summary, command:LibraryCommand):Action[] {
  const id = folder.id
  return [
    {label:'Переименовать папку…', icon:Pencil, key:'F2', input:'title', initial:folder.title,
      run:title => command({kind:'rename_folder',id,title})},
    {label:'Удалить папку…', icon:Trash2, key:'Delete', input:'confirm', danger:true,
      hint:'Материалы сохранятся в библиотеке в разделе «Без папки».',
      run:() => command({kind:'delete_folder',id})},
  ]
}

export function manageFile(library:LibraryView, file:File, command:LibraryCommand, item?:Item):Action[] {
  const id = file.id
  const actions:Action[] = [
    {label:'Переименовать…', icon:Pencil, key:'F2', input:'title', initial:file.title, divide:true,
      hint:'Название изменится во всех планах «Эфира».',
      run:title => command({kind:'rename_presentation',id,title})},
    {label:'Дублировать…', icon:Copy, key:'Ctrl+D', input:'title', initial:copyName(file.title), submit:'Создать',
      hint:item ? 'Независимая копия появится после этой позиции.' : 'В библиотеке появится независимая копия.',
      run:title => command({kind:'duplicate_presentation',id,title,item_id:item?.id})},
  ]
  if (file.resizable) actions.push({label:'Изменить размер…', icon:Scaling, input:'size',
    initial:Math.round(file.canvas_width ?? 1920) + 'x' + Math.round(file.canvas_height ?? 1080),
    hint:'Все слайды оригинала во всех планах. Пропорции текста сохранятся.',
    run:(width,height) => command({kind:'resize_presentation',id,width:Number(width),height})})
  if (item) {
    const position = library.items.findIndex(i => i.id === item.id)
    const params = {plan_id:library.plan_id,item_id:item.id}
    for (const direction of [-1,1] as const) {
      if (library.items[position+direction]) actions.push({
        label:direction < 0 ? 'Поднять' : 'Опустить', icon:direction < 0 ? ArrowUp : ArrowDown,
        divide:direction === -1 || !position, run:() => command({kind:'move_plan_item',...params,direction}),
      })
    }
    actions.push({label:'Убрать из плана', icon:X, key:'Delete', divide:true, danger:true,
      run:() => command({kind:'remove_plan_item',...params})})
  } else {
    if (library.folders?.length) actions.push({label:'Переместить в папку…', icon:FolderInput, input:'choice',
      options:[{id:'',title:'Без папки'},...library.folders].filter(f => f.id !== (file.folder_id ?? '')),
      run:folder => command({kind:'move_presentation',presentation_id:id,folder_id:folder || null})})
    actions.push({label:'Переместить в корзину…', submit:'В корзину', icon:Trash2, key:'Delete', divide:true, danger:true,
      input:'confirm',blocked:!!file.uses,hint:file.uses ? 'Материал используется в планах. Сначала уберите его из всех планов.'
        : 'Вернуть оригинал со слайдами и историей можно через «Материалы» → «Корзина».',
      run:() => command({kind:'delete_presentation',id})})
  }
  return actions
}

export function fileActions(library:LibraryView, file:File, command:LibraryCommand,
  history:(id:string) => void, item?:Item):Action[] {
  const plans = library.plans.filter(p => !p.archived && p.id !== library.plan_id)
  const actions:Action[] = []
  const presentation_id = file.id
  if (file.count) actions.push({label:file.song ? 'Редактировать песню' : 'Редактировать презентацию',
    icon:SquarePen,run:() => command({kind:'open_presentation',presentation_id,item_id:item?.id},true)})
  if (item && file.song) {
    for (const label of ['Основной язык','Второй язык','Без перевода','Поменять местами',askLanguage]) {
      actions.push({label,icon:Languages,run:async () => {
        const ok = library.item_id === item.id || await command({kind:'open_presentation',presentation_id,item_id:item.id})
        if (ok) requestAnimationFrame(()=>openLanguages(item.id,label))
        return ok
      }})
    }
  }
  const add = (destination?:string,before?:string) => command({kind:'catalog_add',mode:'append',scope:'',
    plan_id:library.plan_id,entries:[{presentation:presentation_id}],destination,before})
  if (!item) actions.push({label:'Добавить в текущий план', icon:FilePlus2, run:() => add()})
  if (!item && library.item_id) {
    const next = library.items[library.items.findIndex(i => i.id === library.item_id)+1]
    actions.push({label:'Добавить следующей',icon:ArrowDown,run:() => add(undefined,next?.id)})
  }
  if (plans.length) {
    actions.push({label:'Добавить в другой план…',icon:ListPlus,input:'choice',options:plans,submit:'Добавить',
      hint:'В другом плане будет тот же оригинал.',run:id => add(id)})
    if (item) actions.push({label:'Переместить в другой план…',icon:MoveRight,removesItem:true,input:'choice',options:plans,
      submit:'Переместить',hint:'Эта позиция уйдёт из текущего плана.',
      run:destination => command({kind:'transfer_item',plan_id:library.plan_id,item_id:item.id,destination})})
  }
  actions.push({label:'История изменений', icon:History, run:() => history(file.id)})
  return [...actions, ...manageFile(library,file,command,item)]
}
