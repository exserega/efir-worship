import { uiText } from '../../i18n.ts'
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
  return title.slice(0,92) + uiText(" · копия")
}

export function planActions(plan:Summary, command:LibraryCommand):Action[] {
  const id = plan.id
  return [
    {label:uiText("Переименовать план…"), icon:Pencil, input:'title', key:'F2', initial:plan.title,
      run:title => command({kind:'rename_plan',plan_id:id,title})},
    {label:uiText("Дублировать план…"), icon:Copy, input:'title', key:'Ctrl+D', initial:copyName(plan.title),
      hint:uiText("Новый план сохранит порядок и ссылки на те же оригиналы."), submit:uiText("Создать"),
      run:title => command({kind:'duplicate_plan',id,title})},
    {label:uiText("Удалить план…"), icon:Trash2, input:'confirm', key:'Delete', danger:true, divide:true,
      hint:uiText("Все позиции этого плана будут удалены. Материалы останутся в библиотеке."),
      run:() => command({kind:'delete_plan',id})},
  ]
}

export function folderActions(folder:Summary, command:LibraryCommand):Action[] {
  const id = folder.id
  return [
    {label:uiText("Переименовать папку…"), icon:Pencil, key:'F2', input:'title', initial:folder.title,
      run:title => command({kind:'rename_folder',id,title})},
    {label:uiText("Удалить папку…"), icon:Trash2, key:'Delete', input:'confirm', danger:true,
      hint:uiText("Материалы сохранятся в библиотеке в разделе «Без папки»."),
      run:() => command({kind:'delete_folder',id})},
  ]
}

export function manageFile(library:LibraryView, file:File, command:LibraryCommand, item?:Item):Action[] {
  const id = file.id
  const actions:Action[] = [
    {label:uiText("Переименовать…"), icon:Pencil, key:'F2', input:'title', initial:file.title, divide:true,
      hint:uiText("Название изменится во всех планах «Эфира»."),
      run:title => command({kind:'rename_presentation',id,title})},
    {label:uiText("Дублировать…"), icon:Copy, key:'Ctrl+D', input:'title', initial:copyName(file.title), submit:uiText("Создать"),
      hint:item ? uiText("Независимая копия появится после этой позиции.") : uiText("В библиотеке появится независимая копия."),
      run:title => command({kind:'duplicate_presentation',id,title,item_id:item?.id})},
  ]
  if (file.resizable) actions.push({label:uiText("Изменить размер…"), icon:Scaling, input:'size',
    initial:Math.round(file.canvas_width ?? 1920) + 'x' + Math.round(file.canvas_height ?? 1080),
    hint:uiText("Все слайды оригинала во всех планах. Пропорции текста сохранятся."),
    run:(width,height) => command({kind:'resize_presentation',id,width:Number(width),height})})
  if (item) {
    const position = library.items.findIndex(i => i.id === item.id)
    const params = {plan_id:library.plan_id,item_id:item.id}
    for (const direction of [-1,1] as const) {
      if (library.items[position+direction]) actions.push({
        label:direction < 0 ? uiText("Поднять") : uiText("Опустить"), icon:direction < 0 ? ArrowUp : ArrowDown,
        divide:direction === -1 || !position, run:() => command({kind:'move_plan_item',...params,direction}),
      })
    }
    actions.push({label:uiText("Убрать из плана"), icon:X, key:'Delete', divide:true, danger:true,
      run:() => command({kind:'remove_plan_item',...params})})
  } else {
    if (library.folders?.length) actions.push({label:uiText("Переместить в папку…"), icon:FolderInput, input:'choice',
      options:[{id:'',title:uiText("Без папки")},...library.folders].filter(f => f.id !== (file.folder_id ?? '')),
      run:folder => command({kind:'move_presentation',presentation_id:id,folder_id:folder || null})})
    actions.push({label:uiText("Переместить в корзину…"), submit:uiText("В корзину"), icon:Trash2, key:'Delete', divide:true, danger:true,
      input:'confirm',blocked:!!file.uses,hint:file.uses ? uiText("Материал используется в планах. Сначала уберите его из всех планов.")
        : uiText("Вернуть оригинал со слайдами и историей можно через «Материалы» → «Корзина»."),
      run:() => command({kind:'delete_presentation',id})})
  }
  return actions
}

export function fileActions(library:LibraryView, file:File, command:LibraryCommand,
  history:(id:string) => void, item?:Item):Action[] {
  const plans = library.plans.filter(p => !p.archived && p.id !== library.plan_id)
  const actions:Action[] = []
  const presentation_id = file.id
  if (file.count) actions.push({label:file.song ? uiText("Редактировать песню") : uiText("Редактировать презентацию"),
    icon:SquarePen,run:() => command({kind:'open_presentation',presentation_id,item_id:item?.id},true)})
  if (item && file.song) {
    const languages = { primary:uiText('Основной язык'), secondary:uiText('Второй язык'),
      hide:uiText('Без перевода'), swap:uiText('Поменять местами'), edit:askLanguage }
    for (const [action,label] of Object.entries(languages)) {
      actions.push({label,icon:Languages,run:async () => {
        const ok = library.item_id === item.id || await command({kind:'open_presentation',presentation_id,item_id:item.id})
        if (ok) requestAnimationFrame(()=>openLanguages(item.id,action))
        return ok
      }})
    }
  }
  const add = (destination?:string,before?:string) => command({kind:'catalog_add',mode:'append',scope:'',
    plan_id:library.plan_id,entries:[{presentation:presentation_id}],destination,before})
  if (!item) actions.push({label:uiText("Добавить в текущий план"), icon:FilePlus2, run:() => add()})
  if (!item && library.item_id) {
    const next = library.items[library.items.findIndex(i => i.id === library.item_id)+1]
    actions.push({label:uiText("Добавить следующей"),icon:ArrowDown,run:() => add(undefined,next?.id)})
  }
  if (plans.length) {
    actions.push({label:uiText("Добавить в другой план…"),icon:ListPlus,input:'choice',options:plans,submit:uiText("Добавить"),
      hint:uiText("В другом плане будет тот же оригинал."),run:id => add(id)})
    if (item) actions.push({label:uiText("Переместить в другой план…"),icon:MoveRight,removesItem:true,input:'choice',options:plans,
      submit:uiText("Переместить"),hint:uiText("Эта позиция уйдёт из текущего плана."),
      run:destination => command({kind:'transfer_item',plan_id:library.plan_id,item_id:item.id,destination})})
  }
  actions.push({label:uiText("История изменений"), icon:History, run:() => history(file.id)})
  return [...actions, ...manageFile(library,file,command,item)]
}
