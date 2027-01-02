import { uiText } from '../../i18n.ts'
import { separated as normalized } from './songMatches.ts'
export { catalogIndex, findSongs, separated as normalized } from './songMatches.ts'
import type { CatalogSong, Setlist } from '../../transport/catalog'
import type { CatalogEntry } from '../libraryProtocol'
import { automatic, byStanza, defaultSongLines, parseSong, pieces } from '../editor/songBreaks.ts'

export function findLists(items:Setlist[], input:string, archive:boolean, byId:Map<string,CatalogSong>) {
  const key = normalized(input)
  return items.filter(item => item.archived === archive && (!key ||
    [item.title,...item.events,...item.items.map(i => byId.get(i.song)?.title || '')]
      .some(value => normalized(value).includes(key))))
}

export function prepareEntry(song:CatalogSong, count:number = defaultSongLines):CatalogEntry {
  if (song.presentation) return {external:song.id, version:song.version}
  if (song.id && !song.version) return {presentation:song.id}
  const title = song.title.trim()
  if (song.version && !song.text.trim()) return {external:song.id, version:song.version,title:title.slice(0,100)}
  if (song.phrasesV1 && !song.stale_phrases) {
    return {title,external:song.id,version:song.version,phrasesV1:song.phrasesV1,
      frames:song.phrasesV1.phrases.map(p=>({text:p.texts[p.original],section:p.section,repeat:p.id}))}
  }
  const parsed = parseSong(song.text,uiText("Куплет 1"), !!song.version)
  const {credits} = parsed
  const cuts = count ? automatic(parsed.lines,count) : byStanza(parsed.lines)
  const frames = pieces(parsed.lines, cuts, [])
  if (!title || title.length > 100) throw new Error(uiText("Укажите название до 100 символов."))
  if (parsed.error) throw new Error(title + ' · ' + parsed.error)
  if (!frames.length || frames.length + Number(!!credits) > 300 || (credits && credits.text.length > 1600) ||
      frames.some(f => f.section.length > 100 || f.text.length > 1600))
    throw new Error(title + uiText(" · Проверьте текст и разбивку. Допустимо от 1 до 300 слайдов."))
  const seen = new Set<string>(), repeated = new Set<string>()
  for (const { signature } of frames) {
    if (seen.has(signature)) repeated.add(signature)
    seen.add(signature)
  }
  const slides:NonNullable<CatalogEntry['frames']> = frames.map(f => ({
    section:f.section,text:f.text,repeat:repeated.has(f.signature) ? f.signature : '',
  }))
  if (credits) slides.push(credits)
  return {title, external:song.id || undefined, version:song.version, frames:slides}
}
