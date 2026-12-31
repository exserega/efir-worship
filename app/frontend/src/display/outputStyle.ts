import type { Display, Material, SongLayout, TextBox } from '../protocol'

// В шаблоне нет строк песни. Берём их из действующего языкового варианта,
// включая смену пары после показа. Несовместимый макет не скрывает перевод.
export function fillLayout(layout: SongLayout, source?: SongLayout | null): SongLayout {
  function block(box: TextBox, original?: TextBox) {
    return { ...box, runs:original?.runs, hidden:original?.hidden, layer:original?.layer, pinned:original?.pinned }
  }
  return { ...layout, primary:block(layout.primary, source?.primary),
    additional:layout.additional.map((box,i) => {
      const original = source?.additional[i]
      return { ...block(box,original), field:original?.field, text:original?.text ?? '' }
    }) }
}

export function forOutput(material: Material, surface: Display): Material {
  if (surface === 'scripture' || material.kind === 'scripture') return material
  const style = material.style?.outputs?.[surface]
  if (!style) return material
  const source = material.style?.composition
  const layout = style.composition
  const fields = !source && layout && layout.additional.every(b => b.field) ? { ...layout,
    additional:layout.additional.map(b => ({ ...b, text:material[b.field!] ?? '' })) } : source
  if ((layout?.additional.length ?? 0) !== (fields?.additional.length ?? 0)) return material
  const composition = layout ? fillLayout(layout, fields) : source
  return { ...material, style:{ ...style, composition, feeds:material.style?.feeds } }
}
