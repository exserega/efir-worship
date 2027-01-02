import { uiText } from '../../i18n.ts'
import type { Slide } from '../../protocol'
import { guessPair } from './guess.ts'
import { defaultPair, type Phrase } from './types.ts'

export interface Row {
  phrase:Phrase
  slide?:Slide
  origins?:string[]
}

export const savedLanguages = (slides:Slide[]) => slides.find(s=>s.languages)?.languages

export function rowsFrom(slides:Slide[]):Row[] {
  const extra = slides.map(slide=>slide.style?.composition?.additional.find(b=>!b.hidden&&!b.field&&b.opacity!==0)?.text)
  // Добавленный слайд повторяет языки песни: верхний блок — первый язык пары, нижний — второй.
  const saved = savedLanguages(slides)
  const [top, bottom] = saved?.pair?.split('-') ?? []
  const [first, second] = guessPair(slides.map(s=>s.text).join('\n'), extra.join('\n'), top, bottom)
  return slides.map((slide,i)=>{
    if (slide.languages) return {slide, phrase:slide.languages.phrase, origins:slide.languages.origins}
    const texts:Record<string,string> = {[first]:slide.text}
    if (extra[i]) texts[second]=extra[i]
    const original = saved && texts[saved.phrase.original] ? saved.phrase.original : first
    return {slide, phrase:{id:crypto.randomUUID(), sectionId:crypto.randomUUID(),
      section:slide.section, original,texts}}
  })
}

export function setText(phrase:Phrase, lang:string, text:string) {
  const texts = {...phrase.texts,[lang]:text}
  if (!text) delete texts[lang]
  return {...phrase,texts}
}

export function changeOriginal(phrase:Phrase, original:string) {
  const texts = {...phrase.texts}
  if (!texts[original]?.trim() && texts[phrase.original]) {
    texts[original] = texts[phrase.original]
    delete texts[phrase.original]
  }
  return {...phrase, original, texts}
}

// Язык оригинала обычно один на всю песню, поэтому меняется на всех слайдах. Если на этом слайде уже есть
// слова на новом языке, меняется только он.
export function relabel(rows:Row[], index:number, code:string) {
  const {id,original:old,texts} = rows[index].phrase
  const whole = !texts[code]?.trim()
  return rows.map(row=>row.phrase.id===id || whole && row.phrase.original===old && !row.phrase.texts[code]?.trim()
    ? {...row,phrase:changeOriginal(row.phrase,code)} : row)
}

// Язык, которого не осталось ни на одном слайде, уступает место в паре новому оригиналу.
export function pairFor(rows:Row[], order:string) {
  const phrases = rows.map(row=>row.phrase)
  if (!order) return defaultPair(phrases,true)
  const used = new Set(phrases.flatMap(p=>Object.keys(p.texts))), codes = order.split('-')
  const lost = phrases.find(p=>!codes.includes(p.original))?.original
  return lost ? [...new Set(codes.map(code=>used.has(code) ? code : lost))].join('-') : order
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
  const second = row.slide?.disabled ? {
    ...row.slide, id:crypto.randomUUID(), languages:undefined, actions:undefined, hotkey:undefined,
    label:undefined, label_color:undefined, reprise:undefined,
  } : undefined
  next.splice(index,1,...[a,b].map((texts,i)=>({
    slide:i?second:row.slide,origins:[row.phrase.id],phrase:{...row.phrase,id:crypto.randomUUID(),texts},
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
