import type { Material, ScriptureText, SongLayout, Surface, TextBox, Verse, VerseBlock, VerseTemplate } from '../protocol'
import { fontFamily } from './fonts'
import { frameHeight } from './audienceShape'

export const single: VerseTemplate = {
  x:7, y:8, width:86, height:84, font:'Lora', size:104, bold:false, align:'center', vertical:'center',
  color:'#ffffff', background:'#000000', background_enabled:false, opacity:100, reference:'below',
  reference_size:50, reference_color:'#e8d9b0', show_translation:false,
}

// В ASV квадратными скобками отмечены слова, добавленные переводчиками.
// Поиск, копирование и сохранение используют исходный текст.
export function displayVerse<T extends ScriptureText>(verse:T):T {
  const asv = 'American Standard Version 1901 (ASV)'
  const primary = (verse.translation || verse.reference.split(' · ')[1]) === asv
  const parallel = verse.parallel_translation === asv
  if (!primary && !parallel) return verse
  return {...verse, text:primary ? verse.text.replace(/[\[\]]/g,'') : verse.text,
    parallel_text:parallel ? verse.parallel_text?.replace(/[\[\]]/g,'') : verse.parallel_text}
}

export const dual: VerseTemplate = {
  x:4, y:5, width:92, height:90, font:'Montserrat', size:64, bold:false, align:'left', vertical:'center',
  color:'#ffffff', background:'#000000', background_enabled:false, opacity:100, reference:'above', reference_size:36,
  reference_color:'#f5d599', show_translation:true,
}

export function layoutFor(material:Material,surface:Surface) {
  if (material.kind !== 'scripture') return
  return material.verse_templates?.[surface] ?? (material.parallel_text ? dual : surface === 'obs' ? undefined : single)
}

export function fromLegacy(t:VerseTemplate,surface:Surface):SongLayout {
  const width = 1920, height = frameHeight(surface)
  function convert(b:VerseBlock):TextBox {
    return {x:b.x*width/100, y:b.y*height/100, width:b.width*width/100, height:b.height*height/100,
      font:b.font, size:b.size, color:b.color, bold:b.bold, caps:false, align:b.align,
      vertical:b.vertical, line_height:1.15, tracking:0, sizing:'wrap'}
  }
  const primary = convert(t)
  const result:SongLayout = {width,height,primary,additional:[]}
  if (t.reference !== 'hidden') {
    const address = t.reference_box ? convert(t.reference_box) : {
      ...primary, size:t.reference_size, color:t.reference_color, vertical:'center' as const,
      height:Math.min(primary.height*.32,t.reference_size*1.6)}
    if (!t.reference_box) {
      primary.height -= address.height
      if (t.reference === 'above') primary.y += address.height
      else address.y += primary.height
    }
    result.additional.push({...address,text:t.show_translation ? '{{адрес}} · {{перевод}}' : '{{адрес}}'})
  }
  return result
}

export function fields(t:VerseTemplate,v:ScriptureText,surface:Surface) {
  const base = t.composition ?? fromLegacy(t,surface)
  const address = v.reference.split(' · ')[0]
  const match = address.match(/^(.+) (\d+):(.+)$/)
  const automatic = !!v.parallel_text && !base.additional.some(b => b.text.includes('{{второй}}'))
  const values:Record<string,string> = {
    адрес:address, перевод:[v.translation,automatic && v.parallel_translation].filter(Boolean).join(' / '),
    книга:match?.[1] ?? '', глава:match?.[2] ?? '', номер:match?.[3] ?? '', стих:v.text,
    'глава и стих':match ? match[2]+':'+match[3] : address,
    второй:v.parallel_text ?? '', 'второй перевод':v.parallel_translation ?? '',
  }
  const additional = base.additional.map(b => ({...b,text:b.text.replace(/\{\{([^{}]+)\}\}/g,
    (token,key:string) => values[key] ?? token)}))
  const primary = {...base.primary}
  if (automatic) {
    const gap = Math.min(primary.width*.06,42)
    primary.width = (primary.width-gap)/2
    additional.push({...primary,x:primary.x+primary.width+gap,text:v.parallel_text!})
  }
  return {...base,primary,additional}
}

let context:CanvasRenderingContext2D | null
function lines(box:TextBox,text:string,size:number):string[] {
  const ctx = context ??= document.createElement('canvas').getContext('2d')!
  ctx.font = (box.italic ? 'italic ' : '') + (box.bold ? '700 ' : '') + size+'px '+fontFamily(box.font)
  const fits = (s:string) => ctx.measureText(box.caps ? s.toUpperCase() : s).width + s.length*box.tracking <= box.width*.97
  const result:string[] = []
  for (const para of text.split('\n')) {
    let line = ''
    for (const word of para.match(/\S+\s*|\s+/gu) ?? []) {
      if (line && !fits((line+word).trimEnd())) { result.push(line); line = '' }
      if (!fits(word.trimEnd())) {
        for (const ch of word) {
          if (line && !fits(line+ch)) { result.push(line); line = '' }
          line += ch
        }
      } else line += word
    }
    result.push(line)
  }
  return result
}

// Та же оценка высоты используется при переносе строк в редакторе и на выходе.
export function verseHeight(box:TextBox,text:string,size=box.size) {
  return lines(box,text,size).length * size * box.line_height / .985
}

export function fitted<T extends TextBox>(box:T,text:string,limit=0):T {
  if (!text) return box
  let low = 0, high = box.size
  const maxRows = limit ? Math.max(limit,text.split('\n').length) : Infinity
  const fits = (n:number) => verseHeight(box,text,n) <= Math.min(box.height,maxRows*n*box.line_height/.985)
  if (fits(high)) return box
  for (let i=0;i<12;i++) {
    const mid = (low+high)/2
    if (fits(mid)) low = mid
    else high = mid
  }
  return {...box,size:Math.max(.1,low)}
}

// Адрес вида «Бытие 1:1» остаётся одной строкой и при узкой рамке.
// Для поля с названием перевода по-прежнему разрешены переносы.
export function fitFields(t:VerseTemplate,v:ScriptureText,surface:Surface) {
  const base = fields(t,v,surface)
  return {...base,primary:fitted(base.primary,v.text,t.max_lines),
    additional:base.additional.map((b,i) => {
      const token = t.composition?.additional[i]?.text
      const single = token==='{{адрес}}' || token==='{{глава и стих}}'
      return fitted(b,b.text,single ? 1 : 0)
    })}
}

// Границы страниц выбираются до показа. Выход никогда не листает стих сам.
export function pages(verse:Verse,t?:VerseTemplate):Verse[] {
  if (!t?.composition || verse.parallel_text) return [verse]
  const box = t.composition.primary
  const size = Math.min(t.min_size ?? 36,box.size)
  const limit = Math.max(1,Math.min(t.max_lines || Infinity,Math.floor(box.height*.985/(size*box.line_height))))
  const parts = lines(box,verse.text,size)
  if (parts.length <= limit) return [verse]
  const result:Verse[] = []
  let start = 0
  for (let i=0;i<parts.length;i+=limit) {
    const chunk = parts.slice(i,i+limit)
    let end = start
    for (const line of chunk) {
      end += line.length
      if (verse.text[end] === '\n') end++
    }
    result.push({...verse,text:verse.text.slice(start,end).trim()})
    start = end
  }
  return result.filter(v => v.text)
}
