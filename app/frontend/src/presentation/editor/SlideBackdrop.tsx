import { uiText } from '../../i18n.ts'
import { Film } from 'lucide-react'
import { useState } from 'react'
import type { Slide } from '../../protocol'
import { MediaChoice } from '../SlideActions'
import { HallPicture, type Hall } from './hallBackdrop'

// Действие «Мультимедиа» включает фон вместе со слайдом. Он остаётся до следующей команды.
export function SlideBackdrop({ slide, first, hall, saving, change }: {
  slide: Slide
  first?: Slide
  hall?: Hall
  saving: boolean
  change: (slide: Slide, media: string) => void
}) {
  const [open, show] = useState(false)
  const [whole, setWhole] = useState(true)
  const target = whole && first ? first : slide
  return <section className="slide-backdrop" aria-label={uiText("Фон слайда")}>
    <h4>{uiText("Фон")}</h4>
    <button type="button" className="backdrop-current" aria-expanded={open} disabled={saving} onClick={() => show(!open)}>
      <span className="has-background"><HallPicture hall={hall ?? {}}/>{!hall?.file && <Film size={18}/>}</span>
      <span>{hall?.file?.name ?? uiText("Чёрный или текущий фон зала")}<small>{open ? uiText("Свернуть") : uiText("Выбрать")}</small></span>
    </button>
    {open && <fieldset disabled={saving}>
      {first && first !== slide && <div className="scope-switch" role="group" aria-label={uiText("С какого слайда")}>
        <button type="button" aria-pressed={whole} onClick={() => setWhole(true)}>{uiText("С начала песни")}</button>
        <button type="button" aria-pressed={!whole} onClick={() => setWhole(false)}>{uiText("С этого слайда")}</button></div>}
      <MediaChoice audio={false} source={target.actions?.media ?? ''} set={media => change(target, media)}/>
    </fieldset>}
  </section>
}
