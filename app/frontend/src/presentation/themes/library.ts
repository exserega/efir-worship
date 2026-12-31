import { builtins, type Presets, type Theme } from '../slideTools'
import { songs } from './layouts'
import { worship } from './worship'

const plain = (name:string) => name.trim().toLowerCase()

export function nameTaken(presets:Presets, name:string, except?:string) {
  return [...presets.theme.filter(t => t.name !== except),...songs,...worship,...builtins].some(t => plain(t.name) === plain(name))
}

export function freeName(presets:Presets, base:string) {
  let name = base
  for (let i = 2; nameTaken(presets,name); i++) name = base+' '+i
  return name
}

/** `key` — прежнее название. Без `next` тема удаляется, без `key` добавляется первой. */
export function saveTheme(presets:Presets, next?:Theme, key?:string):Presets {
  const theme = !next ? presets.theme.filter(t => t.name !== key)
    : presets.theme.some(t => t.name === key) ? presets.theme.map(t => t.name === key ? next : t) : [next,...presets.theme]
  const recentThemes = presets.recentThemes?.flatMap(n => n !== key ? [n] : next ? [next.name] : [])
  return { ...presets,theme,recentThemes }
}
