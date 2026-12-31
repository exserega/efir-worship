import { useRef, type MouseEvent } from 'react'

function outside(event:MouseEvent<HTMLDialogElement>) {
  if (event.target !== event.currentTarget) return false
  const box = event.currentTarget.getBoundingClientRect()
  return event.clientX < box.left || event.clientX >= box.right ||
    event.clientY < box.top || event.clientY >= box.bottom
}

// Закрываем после отпускания, чтобы щелчок не дошёл до плитки показа.
export function useBackdrop(close:()=>void) {
  const started = useRef(false)
  return {
    onPointerDown(event:MouseEvent<HTMLDialogElement>) {
      started.current = event.button === 0 && outside(event)
    },
    onClick(event:MouseEvent<HTMLDialogElement>) {
      if (started.current && outside(event)) {
        event.stopPropagation()
        close()
      }
      started.current = false
    },
  }
}
