import { useRef, useState } from 'react'
import type { DragEvent, MouseEvent } from 'react'

export type PlaceTile = (moving: string, anchor: string, after: boolean) => void

export function useTileReorder(group: string, horizontal: boolean, place: PlaceTile) {
  const source = useRef<{ group: string; key: string } | null>(null)
  const dragged = useRef(false)
  const [marker, setMarker] = useState<{ key: string; edge: string } | null>(null)

  function side(event: DragEvent<HTMLElement>) {
    const rect = event.currentTarget.getBoundingClientRect()
    return horizontal ? event.clientX > rect.left + rect.width / 2 : event.clientY > rect.top + rect.height / 2
  }

  return (key: string, enabled: boolean, exportTile?: (data: DataTransfer) => void) => ({
    draggable: enabled,
    'data-drop-edge': marker?.key === key ? marker.edge : undefined,
    onPointerDown: () => { dragged.current = false },
    onClickCapture: (event: MouseEvent) => {
      if (dragged.current && event.detail) { event.preventDefault(); event.stopPropagation() }
    },
    onDragStart: (event: DragEvent) => {
      if (!enabled) { event.preventDefault(); return }
      source.current = { group, key }
      dragged.current = true
      event.dataTransfer.setData('application/x-efir-tile', key)
      exportTile?.(event.dataTransfer)
      event.dataTransfer.effectAllowed = 'copyMove'
    },
    onDragOver: (event: DragEvent<HTMLElement>) => {
      if (!enabled || source.current?.group !== group || !event.dataTransfer.types.includes('application/x-efir-tile')) return
      event.preventDefault()
      event.dataTransfer.dropEffect = 'move'
      const after = side(event)
      setMarker({ key, edge: horizontal ? after ? 'right' : 'left' : after ? 'bottom' : 'top' })
    },
    onDragLeave: () => setMarker(null),
    onDrop: (event: DragEvent<HTMLElement>) => {
      const moving = source.current
      if (!enabled || moving?.group !== group || !event.dataTransfer.types.includes('application/x-efir-tile')) return
      event.preventDefault()
      setMarker(null)
      if (moving.key !== key) place(moving.key, key, side(event))
    },
    onDragEnd: () => { source.current = null; setMarker(null) },
  })
}
