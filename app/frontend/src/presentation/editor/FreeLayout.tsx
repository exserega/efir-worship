import { uiText } from '../../i18n.ts'
import { useLayoutEffect, useRef } from 'react'
import { SlideContent } from '../../display/SlideContent'
import type { Material, SlideStyle, SongLayout } from '../../protocol'
import { newLayout } from './songObjects'
import { fitText } from './textFit'

export function freeLayout(material: Material, style: SlideStyle): SongLayout {
  const heading = material.kind === 'title'
  const field: 'title' | 'reference' = heading || !material.reference ? 'title' : 'reference'
  const text = material[field]
  const label = text && (heading || field === 'reference' || style.theme !== 'black')
  const layout = newLayout({ ...style, layout: undefined }, material.text)
  const ink = style.theme === 'sand' ? '#39392d' : '#ffffff'
  const size = style.text_size ?? (material.text.length > 180 ? 48 : heading ? 58 : 86)
  const y = heading ? 650 : style.vertical === 'top' ? 150 : style.vertical === 'bottom' ? (label ? 750 : 900) : 510
  const primary = fitText({ ...layout.primary, color: ink, size, sizing: 'wrap' as const,
    vertical: 'center' as const, x: 120, width: 1680, y: y - 60, height: 120, ...style.body_format }, material.text, 1920)
  const caption = fitText({ ...primary, field, text, size: heading ? 112 : 46, bold: heading,
    effects: undefined, y: heading ? 240 : Math.min(900, primary.y + primary.height + 40), height: 140, ...style.label_format }, text, 1920)
  return { ...layout, primary, additional: label ? [caption] : [] }
}

export function FreeLayout({ material, style, close, apply }: {
  material: Material
  style: SlideStyle
  close: () => void
  apply: (composition: SongLayout) => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  useLayoutEffect(() => {
    const node = dialog.current!
    node.showModal()
    return () => node.close()
  }, [])
  const composition = freeLayout(material, style)
  return <dialog className="free-dialog" ref={dialog} aria-label={uiText("Свободная компоновка")}
    onCancel={e => { e.preventDefault(); e.stopPropagation(); close() }}>
    <h2>{uiText("Свободная компоновка")}</h2>
    <p>{uiText("Текст и подписи станут отдельными блоками. Декор шаблона исчезнет. Изменение можно отменить.")}</p>
    <div className="free-preview"><SlideContent material={{ ...material, style: { ...style, composition } }} /></div>
    <footer><button className="button" type="button" onClick={close}>{uiText("Отмена")}</button>
      <button className="button primary" type="button" onClick={() => apply(composition)}>{uiText("Создать объекты")}</button></footer>
  </dialog>
}
