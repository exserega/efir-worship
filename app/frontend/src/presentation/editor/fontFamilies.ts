import { uiText } from '../../i18n.ts'
import { fontLabel } from '../../display/fonts'
import type { FontFaceInfo } from '../../transport/http'

export interface Family {
  label: string
  names: string[]
  primary: string
  expanded: boolean
}

export type FaceMap = ReadonlyMap<string, FontFaceInfo>

function keyOf(name: string, faces: FaceMap) {
  const face = faces.get(name)
  // Системный шрифт и одноимённый импорт остаются разными источниками.
  return face ? 'local:' + face.family.toLowerCase() : name
}

export function familyCount(names: string[], faces: FaceMap) {
  return new Set(names.map(name => keyOf(name, faces))).size
}

function slanted(face: FontFaceInfo) {
  return face.italic || /italic|oblique|курсив/i.test(face.style)
}

function priority(face: FontFaceInfo) {
  const rank = face.weight === 500 ? 0 : face.weight === 400 ? 1 : 2 + Math.abs(500 - face.weight)
  return (slanted(face) ? 2000 : 0) + rank
}

export function families(names: string[], faces: FaceMap, filter = '', selected?: string) {
  const grouped = new Map<string, string[]>()
  for (const name of names) {
    const key = keyOf(name, faces)
    const entries = grouped.get(key)
    if (entries) entries.push(name)
    else grouped.set(key, [name])
  }
  const rows: Family[] = []
  const matches = (value: string) => value.toLocaleLowerCase().includes(filter)
  for (const entries of grouped.values()) {
    const first = faces.get(entries[0])
    const label = entries.length > 1 && first ? first.family : fontLabel(entries[0]) || uiText("По типу слайда")
    if (!first || entries.length === 1) {
      if (matches(label) || (first && matches(first.family + ' ' + first.style))) {
        rows.push({ label, names: entries, primary: entries[0], expanded: false })
      }
      continue
    }
    const variants = entries.map(name => faces.get(name)!).sort((a, b) =>
      a.weight - b.weight || Number(slanted(a)) - Number(slanted(b)) || a.style.localeCompare(b.style))
    const expanded = !!filter && !matches(label)
    const visible = expanded ? variants.filter(v => matches(fontLabel(v.name)) || matches(label + ' ' + v.style)) : variants
    if (!visible.length) continue
    const primary = visible.find(v => v.name === selected) ??
      visible.reduce((best, face) => priority(face) < priority(best) ? face : best)
    rows.push({ label, names: visible.map(v => v.name), primary: primary.name, expanded })
  }
  return rows
}
