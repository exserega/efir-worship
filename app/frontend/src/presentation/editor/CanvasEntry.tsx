import { uiText } from '../../i18n.ts'
import { writeRuns, type Span } from '../../display/textRuns'
import type { TextBox } from '../../protocol'
import { useEffectEvent, useLayoutEffect, useRef } from 'react'

export interface EntryPoint { x: number; y: number }

interface Props {
  box?: TextBox
  range?: (span?: Span) => void
  text: string
  point: EntryPoint | null
  offset?: number
  selectAll?: boolean
  maxLength: number
  disabled: boolean
  change: (text: string) => void
  finish: (restore: boolean, offset: number) => void
}

function placeCaret(node: HTMLElement, offset: number, extend = false) {
  function move(target: Node, at: number) {
    const selection = window.getSelection()
    if (extend) selection?.extend(target, at)
    else selection?.collapse(target, at)
  }
  const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT)
  while (walker.nextNode()) {
    const length = walker.currentNode.textContent?.length ?? 0
    if (offset <= length) return move(walker.currentNode, offset)
    offset -= length
  }
  move(node, node.childNodes.length)
}

export function offsets(node: HTMLElement) {
  const selection = window.getSelection()
  if (!selection?.rangeCount) return
  const range = selection.getRangeAt(0)
  if (!node.contains(range.commonAncestorContainer)) return
  const prefix = range.cloneRange()
  prefix.selectNodeContents(node)
  prefix.setEnd(range.startContainer, range.startOffset)
  const start = prefix.toString().length
  return { start, end: start + range.toString().length }
}

// Во время набора узлами текста управляет Chromium, React синхронизирует только внешнюю отмену.
export function CanvasEntry({ box, range: report, text, point, offset, maxLength, disabled, change, finish, selectAll }: Props) {
  const element = useRef<HTMLSpanElement>(null)
  const composing = useRef(false)
  const last = useRef(offset ?? text.length)
  const updateSelection = useEffectEvent((span: Span) => report?.(span.end > span.start ? span : undefined))
  useLayoutEffect(() => {
    const node = element.current!
    writeRuns(node, text, box)
    node.focus({ preventScroll: true })
    const range = point && document.caretRangeFromPoint(point.x, point.y)
    if (selectAll) window.getSelection()?.selectAllChildren(node)
    else if (range && node.contains(range.startContainer)) {
      window.getSelection()?.collapse(range.startContainer, range.startOffset)
    } else placeCaret(node, last.current)
    function remember() {
      const span = offsets(node)
      if (!span || document.activeElement !== node) return
      last.current = span.end
      updateSelection(span)
    }
    remember()
    document.addEventListener('selectionchange', remember)
    return () => document.removeEventListener('selectionchange', remember)
  }, [])

  const previous = useRef(box?.runs)
  useLayoutEffect(() => {
    const node = element.current!
    if (!composing.current && (node.textContent !== text || previous.current !== box?.runs)) {
      const current = offsets(node)
      const retain = node.textContent === text && current && current.end > current.start
      writeRuns(node, text, box)
      if (document.activeElement === node) {
        if (retain) {
          placeCaret(node, current.start)
          placeCaret(node, current.end, true)
        } else placeCaret(node, Math.min(text.length, current?.end ?? last.current))
      }
    }
    previous.current = box?.runs
  }, [text, box?.runs])

  function input(node: HTMLElement) {
    const value = node.textContent ?? ''
    if (value.length > maxLength) {
      writeRuns(node, text, box)
      placeCaret(node, text.length)
      return
    }
    report?.()
    change(value)
  }

  return <span className="canvas-entry" ref={element} contentEditable={disabled ? false : "plaintext-only"} role="textbox"
    aria-multiline="true" aria-label={uiText("Текст на холсте")} spellCheck={false}
    onDoubleClick={event => event.stopPropagation()}
    onBlur={() => finish(false, last.current)}
    onCompositionStart={() => { composing.current = true }}
    onCompositionEnd={event => { composing.current = false; input(event.currentTarget) }}
    onInput={event => { if (!composing.current) input(event.currentTarget) }}
    onKeyDown={event => {
      if (event.nativeEvent.isComposing) return
      if (event.key === 'Escape' || (event.key === 'Enter' && maxLength < 1600)) {
        event.preventDefault()
        event.stopPropagation()
        report?.()
        finish(true, last.current)
      }
    }} />
}
