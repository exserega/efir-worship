import { uiText } from '../../i18n.ts'
import type { Slide } from '../../protocol'
import type { Phrase } from './types'

export interface Row {
  phrase:Phrase
  slide?:Slide
  origins?:string[]
}

export function rowsFrom(slides:Slide[]):Row[] {
  return slides.map(slide=>{
    if (slide.languages) return {slide, phrase:slide.languages.phrase, origins:slide.languages.origins}
    const extra = slide.style?.composition?.additional.find(b=>!b.hidden&&!b.field&&b.opacity!==0)
    const texts:Record<string,string> = {ru:slide.text}
    if (extra?.text) texts.kk=extra.text
    return {slide, phrase:{id:crypto.randomUUID(), sectionId:crypto.randomUUID(),
      section:slide.section, original:'ru',texts}}
  })
}

export function setText(phrase:Phrase, lang:string, text:string) {
  const texts = {...phrase.texts,[lang]:text}
  if (!text) delete texts[lang]
  return {...phrase,texts}
}

export function combine(rows:Row[], index:number, lang?:string) {
  const first = rows[index], second = rows[index+1]
  if (!second) return rows
  const codes = [...new Set([...Object.keys(first.phrase.texts),...Object.keys(second.phrase.texts)])]
  let phrase = first.phrase
  for (const code of lang?[lang]:codes) {
    phrase=setText(phrase,code,[phrase.texts[code],second.phrase.texts[code]].filter(Boolean).join('\n'))
  }
  const origins = [first.phrase.id, second.phrase.id]
  const next = [...rows]
  if (lang) {
    next[index]={...first,phrase,origins}
    next[index+1]={...second,phrase:setText(second.phrase,lang,''),origins}
  } else {
    if (second.slide?.actions || second.slide?.hotkey) throw new Error(uiText("Сначала перенесите действия или клавишу соседнего кадра."))
    next.splice(index,2,{...first,phrase:{...phrase,id:crypto.randomUUID()},origins})
  }
  return next
}

export function split(rows:Row[], index:number, offsets:Record<string,number>) {
  const row=rows[index]
  const a:Record<string,string>={}, b:Record<string,string>={}
  for (const [code,value] of Object.entries(row.phrase.texts)) {
    const cut=offsets[code]??value.length
    if (value.slice(0,cut).trim()) a[code]=value.slice(0,cut).trim()
    if (value.slice(cut).trim()) b[code]=value.slice(cut).trim()
  }
  if (!a[row.phrase.original] || !b[row.phrase.original])
    throw new Error(uiText("Поставьте курсор в месте разделения оригинала и каждого перевода."))
  const next=[...rows]
  next.splice(index,1,...[a,b].map((texts,i)=>({
    slide:i?undefined:row.slide,origins:[row.phrase.id],phrase:{...row.phrase,id:crypto.randomUUID(),texts},
  })))
  return next
}

export function compare(row:Row, remote?:Phrase) {
  const base=row.slide?.languages?.source
  const local=row.phrase
  let merged=local
  const conflicts:string[]=[]
  if (remote && base && remote.id===base.id) {
    for (const lang of new Set([...Object.keys(remote.texts),...Object.keys(base.texts)])) {
      if (remote.texts[lang]===base.texts[lang] || remote.texts[lang]===local.texts[lang]) continue
      if (base.texts[lang]!==local.texts[lang]) conflicts.push(lang)
      else merged=setText(merged,lang,remote.texts[lang]??'')
    }
  }
  return {merged,conflicts,base}
}
