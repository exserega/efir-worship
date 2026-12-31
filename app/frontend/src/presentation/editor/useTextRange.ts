import type { KeyboardEvent } from 'react'
import { useState } from 'react'
import type { TextBox } from '../../protocol'
import { formatRange, type Span } from '../../display/textRuns'
import type { BoxPatch } from './songObjects'

export function useTextRange(block: (TextBox & { text: string }) | undefined, key: string) {
  const [selection, set] = useState<(Span & { key: string; text: string })>()
  const range = selection?.key === key && selection.text === block?.text ? selection : undefined
  const excerpt = range?.text.slice(range.start, range.end)
  const face = range && block?.runs?.find(run => run.start <= range.start && run.end > range.start)
  const effective = face ? { ...block!, ...face } : block
  function select(span?: Span) {
    set(span && block ? { ...span, key, text: block.text } : undefined)
  }
  function patch(values: BoxPatch) {
    if (!range || !block || !Object.keys(values).every(k =>
      ['font', 'size', 'color', 'italic', 'bold', 'underline', 'strike'].includes(k))) return values
    return { runs: formatRange(block, block.text.length, range, values) }
  }
  function shortcut(event: KeyboardEvent, change: (patch: BoxPatch) => void) {
    if (!range || !effective || !(event.ctrlKey || event.metaKey) || event.altKey ||
        !(event.target as HTMLElement).closest('.canvas-entry')) return
    const key = event.code === 'KeyB' ? 'bold' : event.code === 'KeyI' ? 'italic' : event.code === 'KeyU' ? 'underline' : undefined
    if (!key) return
    event.preventDefault()
    change(patch({ [key]: !effective[key] }))
  }
  return { excerpt, select, effective, patch, shortcut }
}
