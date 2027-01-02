import { countLabel, numberLabel, uiText } from '../../i18n.ts'
import type { CatalogSong } from '../../transport/catalog'
import type { Contents, SearchFile } from '../../transport/find'
import { findSongs, normalized, type catalogIndex } from '../catalog/search'
import type { LibraryView } from '../libraryProtocol'

type Target = { kind:'song'; song:CatalogSong; sample?:string; term?:string; edition:number } | { kind:'plan' } | { kind:'presentation' }
  | ({kind:'file'} & SearchFile)

export type Hit = Target & {
  id:string
  title:string
  info:string
  origin:string
  lines:string[]
  match?:number
}

export function songs(index:ReturnType<typeof catalogIndex>, query:string):Hit[] {
  return findSongs(index,query).map(({heading, detail, song, rank, sample, term, edition}) => ({
    id:(song.version ? 'agape/' : 'local/') + song.id,
    kind:'song', song, title:heading, sample, term, edition,
    info:(rank === 5 ? uiText("Возможно · ") : '') + (edition ? uiText("Вар. ")+edition+' · ' : '') + detail,
    origin:song.version ? 'Agape' : song.imported ? uiText("Копия") : uiText("Местная"),
    lines:[song.text || uiText("Текст недоступен")],
  }))
}

const months = [uiText("янв"),uiText("фев"),uiText("мар"),uiText("апр"),uiText("мая"),uiText("июн"),uiText("июл"),uiText("авг"),uiText("сен"),uiText("окт"),uiText("ноя"),uiText("дек")]

function dateKey(text:string) {
  return normalized(text).replace(/\b(\d{4}) (\d\d?) (\d\d?)\b/g, '$3 $2 $1')
    .split(' ').map(word => {
      if (/^\d+$/.test(word)) return String(Number(word))
      const i = months.indexOf(word === uiText("май") ? uiText("мая") : word.slice(0,3))
      return i >= 0 ? String(i+1) : word
    }).join(' ')
}

function excerpt(value:string, key:string) {
  const line = value.replace(/\s+/g,' ').trim()
  const start = Math.max(0,normalized(line).indexOf(key)-15)
  return (start ? '…' : '') + line.slice(start,start+110)
}

export function documents(library:LibraryView, plans:boolean, contents:Contents, query:string):Hit[] {
  const key = normalized(query)
  const date = plans && /\d/.test(query) ? dateKey(query) : ''
  const items = plans ? library.plans : library.presentations
  const folders = plans ? library.plan_folders : library.folders
  const names = new Map(folders?.map(f => [f.id, f.title]))
  const found:Hit[] = []
  for (const item of items) {
    const lines = contents[item.id] ?? []
    const folder = names.get(item.folder_id ?? '') || ''
    const label = folder + ' ' + item.title
    const nameMatch = normalized(label).includes(key) || (date &&
      (' ' + dateKey(label) + ' ').includes(' ' + date + ' '))
    const match = key ? lines.findIndex(line => normalized(line).includes(key)) : -1
    if (!nameMatch && match < 0) continue
    const origin = ('archived' in item && item.archived ? uiText("Архив · ") : '') +
      (plans ? countLabel(item.count, uiText('элем.', 'one'), uiText('элем.')) : countLabel(item.count, uiText('сл.', 'one'), uiText('сл.')))
    const sample = lines[match < 0 ? 0 : match]
    found.push({kind:plans ? 'plan' : 'presentation', id:item.id, title:item.title, lines, match,
      origin, info:match >= 0 ? numberLabel + (match+1) + ' · ' + excerpt(sample,key)
        : folder || (sample && excerpt(sample,'')) || (plans ? uiText("Пустой план") : uiText("Нет текста"))})
  }
  return found
}

export function assets(files:SearchFile[], query:string):Hit[] {
  const key = normalized(query)
  const kinds = {image:uiText("Фото"), video:uiText("Видео"), audio:uiText("Аудио")}
  return files.flatMap(({file,folders}):Hit[] => {
    const path = folders.join(' · ')
    if (!normalized(file.name+' '+path).includes(key)) return []
    return [{kind:'file', file, folders, title:file.name, id:file.id, origin:kinds[file.kind],
      lines:[], info:path || (file.kind === 'audio' ? uiText("Все дорожки") : uiText("Все файлы"))}]
  })
}
