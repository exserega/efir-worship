import type { TextBox, TextEffect, TextEffects, TextFormat } from '../../protocol'
import type { Edits, EffectName } from './formatSample'

export type FormatKey = keyof TextFormat | EffectName
type Sample = {id:string; kind:string; blocks:TextBox[]}

function effect(value?:TextEffect) {
  return value?.enabled ? value : {enabled:false}
}

function shadow(value?:TextEffects['shadow']) {
  return value?.enabled
    ? {...value,blur:value.blur ?? value.amount,angle:value.angle ?? 0}
    : {enabled:false}
}

function values(box:TextBox) {
  const {font,size,color,align,vertical,line_height,tracking,effects} = box
  const background = effects?.background
  return {
    font, size, color, bold:!!box.bold, italic:!!box.italic, caps:!!box.caps,
    underline:!!box.underline, strike:!!box.strike, opacity:box.opacity ?? 100,
    line_height, tracking, align, vertical,
    outline:effect(effects?.outline), shadow:shadow(effects?.shadow),
    // Команда format_text не принимает скругление и расширение подложки.
    background:background?.enabled
      ? {enabled:true,color:background.color,amount:background.amount}
      : {enabled:false},
  }
}

function equal(a:unknown, b:unknown):boolean {
  if (a === b) return true
  if (typeof a === 'number' && typeof b === 'number') return Math.abs(a-b) <= .01 + 1e-12
  if (typeof a === 'string' && typeof b === 'string' && a.startsWith('#')) return a.toLowerCase() === b.toLowerCase()
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false
  return Object.keys(a).length === Object.keys(b).length &&
    Object.entries(a).every(([key,value]) => equal(value,Reflect.get(b,key)))
}

export function formatDifference(current:Sample, slides:Sample[], target:number) {
  const matches = (box:TextBox, i:number) => !box.hidden && (target === -1 || target === i)
  const deck = slides.filter(s => s.kind !== 'scripture' && s.blocks.some(matches))
  // Сохраняем номера блоков, даже если основной текст скрыт.
  const source = current.blocks.map((box,i) => matches(box,i) ? values(box) : undefined)
  const first = source.find(item => item !== undefined)
  const keys = Object.keys(first ?? {}) as FormatKey[]
  const common = first ? keys.filter(key => source.every(item => !item || equal(first[key],item[key]))) : []
  const different = new Set<FormatKey>()
  for (const slide of deck) {
    if (slide.id === current.id) continue
    slide.blocks.forEach((box,i) => {
      const original = source[i]
      if (!original || box.hidden) return
      const other = values(box)
      for (const key of common) {
        if (!equal(original[key],other[key])) different.add(key)
      }
    })
  }
  return {count:deck.length, first, common, differences:common.filter(key => different.has(key))}
}

export type FormatValues = ReturnType<typeof values>

export function transferFormat(first:FormatValues | undefined, keys:FormatKey[], patch:Edits):Edits {
  if (!first || !keys.length) return patch
  const result:Edits = {...patch,properties:{...patch.properties}}
  for (const key of keys) {
    if (key === 'outline' || key === 'shadow' || key === 'background') {
      const merged = {...first[key],...patch[key]}
      result[key] = merged.enabled ? merged : {enabled:false}
    } else if (!(key in patch.properties)) {
      Object.assign(result.properties,{[key]:first[key]})
    }
  }
  return result
}
