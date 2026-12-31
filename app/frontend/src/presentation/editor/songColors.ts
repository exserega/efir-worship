import type { Slide } from '../../protocol'

// Сначала цвета, которые встречаются в песне чаще остальных.
export function songColors(slides: Slide[]) {
  const counts = new Map<string, number>()
  for (const { style } of slides) {
    if (!style?.composition) continue
    for (const box of [style.composition.primary, ...style.composition.additional]) {
      for (const color of [box.color, ...(box.runs ?? []).flatMap(run => run.color ?? [])]) {
        counts.set(color.toLowerCase(), (counts.get(color.toLowerCase()) ?? 0) + 1)
      }
    }
  }
  return [...counts].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([color]) => color)
}
