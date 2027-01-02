import { numberLabel, uiText } from '../../i18n.ts'
import type { Catalog, CatalogSong } from '../../transport/catalog'
import { normalizer, near } from '../pageSongIndex.ts'
import { label } from '../languages/types.ts'
import { songRows } from '../editor/songHeading.ts'
import { unified } from './families.ts'

const word = /[\p{L}\p{N}][\p{L}\p{N}\p{M}]*/gu
// Сам знак стоит первым: так шаблон быстро проходит тексты всей библиотеки.
const joiner = /['’‘ʼ`´′＇](?<=\p{L}.)(?=\p{L})|[,.'’ \u00a0\u202f](?<=\d.)(?=\d{3}(?!\d))/gu
const joinerHere = new RegExp(joiner.source,'uy')
const clean = (s:string) => s.normalize('NFC').replace(/\u0301/g,'')

export function separated(value:string) {
  // Язык соседней строки не должен влиять на замену похожих букв.
  return clean(value).split('\n').flatMap(line =>
    line.match(word)?.map(normalizer(line)) ?? []
  ).join(' ').replace(/(^| )[xх](?=\d)/gu,'$1x')
}

export function normalized(value:string) {
  return separated(value.replace(joiner,''))
}

// Вместо апострофа в тексте бывает пробел или случайный знак: «don t», «ім"я». Его находит запрос из отдельных частей.
export function queryForms(query:string) {
  const joined = normalized(query), parts = separated(query.replace(/ʼ/g,"'"))
  return parts === joined ? [joined] : [joined,parts]
}

// Ищем и «dont», и «don t». Буквенный апостроф ʼ тоже разделяет части слова.
export function songWords(text:string) {
  const rows = text.split('\n').flatMap(line => {
    const key = normalized(line)
    return key ? [[key, line.search(joiner) < 0 ? key : separated(line.replace(/ʼ/g,"'"))]] : []
  })
  const [key,parts] = [0,1].map(i => rows.map(row => row[i]).join(' '))
  const tokens = new Set((parts === key ? key : key+' '+parts).split(' '))
  return {key,parts,tokens}
}

// Смещения в поисковом ключе не учитывают апострофы, разделители тысяч и ударения.
function range(text:string, key:string, value:string, joined:boolean) {
  const start = value.indexOf(key)
  if (start < 0) return
  let offset = 0, left = -1
  for (const token of text.matchAll(word)) {
    const length = clean(token[0]).length
    if (left < 0 && offset+length > start) left = token.index + Math.max(0,start-offset)
    const end = token.index + token[0].length
    if (offset+length >= start+key.length) return [left,end - (offset+length-start-key.length)] as const
    joinerHere.lastIndex = end
    offset += length + (joined && joinerHere.test(text) ? 0 : 1)
  }
}

export function matchRange(text:string, query:string, known?:{key:string;parts:string}) {
  const source = text.replace(/ʼ/g,"'")
  for (const key of known ? [query] : queryForms(query)) {
    const found = key && (range(source,key,known?.key ?? normalized(source),true) ??
      range(source,key,known?.parts ?? separated(source),false))
    if (found) return found
  }
}

const compound = new RegExp('('+word.source+'(?:(?:'+joiner.source+')'+word.source+')*)','gu')
const separator = new RegExp('('+joiner.source+')','gu')
export function highlightParts(text:string, tokens:string[]) {
  const matches = (part:string) => tokens.includes(normalized(part))
  return text.split(compound).flatMap((part,i) => {
    if (i%2 === 0) return {text:part,mark:false}
    if (matches(part)) return {text:part,mark:true}
    return part.split(separator).map((text,j)=>({text,mark:j%2 === 0 && matches(text)}))
  })
}

function lyrics(text:string, agape=false) {
  const rows = agape ? songRows(text,true).flatMap(row => row.kind === 'line' ? [row.text] : [])
    : text.split('\n').map(line => line.trim()).filter(line => line && !/^\[.*\]$/.test(line))
  return rows.filter(line => !/^double[ -]click to edit[.!]?$/i.test(line))
}

function field(value:string, code?:string) {
  const text = value.normalize('NFC').replace(/[^\S\n]+/g,' ').trim()
  return {text,code,...songWords(text)}
}

function fields(song:CatalogSong) {
  const lines = lyrics(song.text,!!song.version)
  const title = field(song.title)
  const first = lines.find(line => normalized(line) !== title.key) ?? lines[0]
  const numbered = /^\d+$/.test(song.title.trim()) && !!first && normalized(first) !== title.key
  const heading = numbered ? first : song.title
  const subtitle = numbered ? numberLabel + song.title : first || uiText("Нет текста")
  const tracks = Object.entries(song.search_texts ?? {}).map(([code,value]) =>
    field(lyrics(value).join('\n'), code.startsWith('box') ? '' : code))
  if (!tracks.length) {
    if (song.phrasesV1 && !song.stale_phrases) {
      const phrases = song.phrasesV1.phrases
      for (const code of new Set(phrases.flatMap(p=>Object.keys(p.texts))))
        tracks.push(field(phrases.map(p=>p.texts[code] || '').join('\n'),code))
    }
    tracks.push(field(lines.join('\n'),''))
    if (song.slide_text) tracks.push(field(lyrics(song.slide_text).join('\n'),''))
  }
  return {title,heading,subtitle,tracks:tracks.filter(t=>t.key)}
}

export function catalogIndex(data?:Catalog, where='all') {
  const local = data?.local ?? []
  const remote = (data?.songs ?? []).filter(s=>!s.variant)
  const rows = where==='agape' ? remote : where==='local' || where==='copies'
    ? local.filter(s=>where==='copies' ? s.imported : !s.imported) : unified(local,remote,data?.groups)
  const byId = new Map(local.map(s=>[s.id,s]))
  const origins = new Map(remote.filter(s=>s.presentation).map(s=>[s.presentation,s]))
  const cache = new Map<CatalogSong, ReturnType<typeof fields>>()
  function indexed(s:CatalogSong) {
    if (!cache.has(s)) cache.set(s,fields(s))
    return cache.get(s)!
  }
  return rows.map(song=>{
    const versions = song.editions?.map(e=>e.song) ?? [song]
    const sources = new Map<CatalogSong,number>()
    versions.forEach((s,i)=>sources.set(s,i))
    versions.forEach((s,i)=>{
      const linked = s.presentation ? byId.get(s.presentation) : s.imported ? origins.get(s.id) : undefined
      if (linked && !sources.has(linked)) sources.set(linked,i)
    })
    const variants = Array.from(sources,([s,edition])=>({...indexed(s),edition}))
    return {song,variants}
  })
}

type Field = ReturnType<typeof field>
type Match = {rank:number; field:Field; edition:number; term:string}
function fragment({field,term}:Match) {
  const {text,code} = field
  const [start,stop] = matchRange(text,term,field) ?? matchRange(text,term.split(' ')[0],field) ?? [0,0]
  const line = text.lastIndexOf('\n',start-1)+1
  const next = text.indexOf('\n',stop)
  const end = next < 0 ? text.length : next
  const left = start-line <= 20 ? line : Math.min(start,text.indexOf(' ',start-16)+1 || start)
  const right = end-stop <= 45 ? end : Math.max(stop,text.lastIndexOf(' ',stop+45))
  const excerpt = text.slice(left,right).replace(/\s+/g,' ')
  return (code ? label(code)+' · ' : '') + (left>line ? '…' : '') + excerpt + (right<end ? '…' : '')
}

function loose(f:Field,tokens:string[]) {
  if (tokens.length>12) return
  let correction = ''
  for (const token of tokens) {
    if (f.tokens.has(token)) continue
    if (correction || token.length<5) return
    for (const candidate of f.tokens) if (near(candidate,token)) { correction = candidate; break }
    if (!correction) return
  }
  return correction
}

export function findSongs(index:ReturnType<typeof catalogIndex>,input:string) {
  const forms = queryForms(input), [query] = forms
  return index.flatMap(({song,variants})=>{
    const {heading,subtitle} = variants[0]
    let best:Match|undefined
    for (const {title,tracks,edition} of variants) {
      if (!query || (best && best.rank<3)) break
      for (const f of [title,...tracks]) {
        const isName = f===title
        if (best && best.rank<=(isName ? 0 : 3)) continue
        let term = forms.find(form => f.key.includes(form) || f.parts!==f.key && f.parts.includes(form))
        let rank = !isName ? 3 : f.key===term ? 0 : term && f.key.startsWith(term) ? 1 : 2
        if (term===undefined) {
          const form = forms.find(form => loose(f,form.split(' '))!==undefined)
          if (form===undefined) continue
          const correction = loose(f,form.split(' '))
          rank = correction ? 5 : isName ? 2 : 4
          term = correction || form
        }
        if (!best || rank<best.rank) best={rank,field:f,edition,term}
      }
    }
    if (query && !best) return []
    const rank = best?.rank ?? 0
    const inHeading = heading!==song.title && forms.some(form => normalized(heading).includes(form))
    const sample = best && !inHeading && best.field!==variants[0].title && best.field.text!==song.title ? fragment(best) : ''
    const detail = sample || subtitle
    return [{song,rank,heading,detail,sample,term:best?.term || '',edition:best?.edition ?? 0,
      hasLyrics:variants[0].tracks.length>0}]
  }).sort((a,b)=>a.rank-b.rank || a.song.title.localeCompare(b.song.title,'ru'))
}
