import { useLayoutEffect, useState, type CSSProperties } from 'react'
import type { Material } from '../protocol'
import type { MediaCue } from '../media/types'
import './output-fade.css'

const duration = 450
const style = { '--output-fade': duration + 'ms' } as CSSProperties

// Keep the existing DOM (especially the playing video) until its visual exit ends.
// A different output, epoch or immediate blackout must never inherit an old frame.
function useLeaving<T>(value: T | null | undefined, scope: string | null) {
  const [last, remember] = useState<{ value: T; scope: string }>()
  useLayoutEffect(() => {
    if (scope && value) remember({ value, scope })
    else if (!scope || scope !== last?.scope) remember(undefined)
    else {
      const timer = window.setTimeout(() => remember(undefined), duration)
      return () => clearTimeout(timer)
    }
  }, [scope, value, last?.scope])
  return !value && last?.scope === scope ? last.value : undefined
}

export function useOutputFade(scope: string | null, material?: Material | null, media?: MediaCue | null) {
  const oldSlide = useLeaving(material, scope)
  const oldMedia = useLeaving(media, scope)
  return {
    material: material ?? oldSlide,
    media: media ?? oldMedia,
    leavingSlide: !!oldSlide,
    leavingMedia: !!oldMedia,
    leaving: !!(oldSlide || oldMedia),
    style,
    classes: (media || oldMedia ? ' has-background' : '') +
      (oldSlide ? ' leaving-slide' : '') + (oldMedia ? ' leaving-media' : ''),
  }
}
