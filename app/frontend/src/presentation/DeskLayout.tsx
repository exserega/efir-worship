import { uiText } from '../i18n.ts'
import { createContext, useLayoutEffect, useRef, useState } from 'react'
import type { CSSProperties, ReactNode } from 'react'
import { PaneDivider } from './PaneDivider'
import { defaults as presets, useDesk, type Pane } from './deskProfiles'

export const LibraryWidth = createContext(220)
const minimum = { library: 224, outputs: 266, media: 180 }
const centerMinimum = 328
const dividerSize = 1

const clamp = (size: number, lower: number, upper: number) => Math.max(lower, Math.min(Math.round(size), upper))

export function DeskLayout({ children }: { children: ReactNode }) {
  const desk = useRef<HTMLDivElement>(null)
  const { active, current, settings, update } = useDesk()
  const defaults = presets[active]
  const { mediaOpen, libraryOpen } = current
  const [drag, setDrag] = useState<Partial<Record<Pane, number>>>({})
  const layout = { ...current, ...drag }
  const [{ width, height }, setBounds] = useState({ width: 1440, height: 780 })

  useLayoutEffect(() => {
    const element = desk.current
    if (!element) return
    const measure = () => setBounds({ width: element.clientWidth, height: element.clientHeight })
    const observer = new ResizeObserver(measure)
    measure()
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  const sides = width - centerMinimum - dividerSize * (libraryOpen ? 2 : 1)
  const library = clamp(layout.library, minimum.library, Math.min(600, sides - minimum.outputs))
  const maxOutputs = Math.max(minimum.outputs, sides - (libraryOpen ? library : 0))
  const outputs = clamp(layout.outputs, minimum.outputs, maxOutputs)
  const maxLibrary = Math.max(minimum.library, Math.min(600, sides - outputs))
  const maxMedia = Math.max(minimum.media, height - 154 - dividerSize)
  const media = clamp(layout.media, minimum.media, maxMedia)

  function resize(pane: Pane, size: number, done: boolean) {
    setDrag(done ? {} : { [pane]: size })
    if (done) update({ [pane]: size === defaults[pane] ? undefined : size })
  }

  const style = {
    '--library-width': `${library}px`, '--outputs-width': `${outputs}px`, '--media-height': `${media}px`,
    '--desk-divider': `${dividerSize}px`,
  } as CSSProperties

  return <div ref={desk} className={'desk deck-desk' + (mediaOpen ? ' desk-with-media' : '')}
    data-library={libraryOpen} data-media-sized={!!(settings.media || drag.media || active === 'media') || undefined} style={style}>
    <LibraryWidth.Provider value={library}>{children}</LibraryWidth.Provider>
    {libraryOpen && <PaneDivider pane="library" label={uiText("Ширина библиотеки")} controls="presentation-library"
      value={library} min={minimum.library} max={maxLibrary} defaultValue={defaults.library}
      onResize={(size, done) => resize('library', size, done)} />}
    <PaneDivider pane="outputs" label={uiText("Ширина панели выхода")} controls="presentation-output-dock" reverse
      value={outputs} min={minimum.outputs} max={maxOutputs} defaultValue={defaults.outputs}
      onResize={(size, done) => resize('outputs', size, done)} />
    {mediaOpen && <PaneDivider pane="media" label={uiText("Высота медиатеки")} controls="media-shelf" horizontal reverse
      value={media} min={minimum.media} max={maxMedia} defaultValue={defaults.media}
      onResize={(size, done) => resize('media', size, done)} />}
  </div>
}
