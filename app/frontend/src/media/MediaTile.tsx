import { uiText } from '../i18n.ts'
import { CircleDot, Film, ImageIcon, MonitorPlay, SkipForward } from 'lucide-react'
import type { ButtonHTMLAttributes } from 'react'
import { MediaThumbnail } from './MediaBackdrop'
import type { MediaAsset, MediaFit } from './types'

interface Props {
  file: MediaAsset
  name: string
  number: number
  fit: MediaFit
  list: boolean
  follows: boolean
  selected: boolean
  active: boolean
  removes: boolean
  routes?: string[]
  disabled: boolean
  take: () => void
  handlers: ButtonHTMLAttributes<HTMLButtonElement>
}

// «Активен» — файл стоит в программе. Подпись выходов берётся из фактических кадров.
export function MediaTile({ file, name, number, fit, list, follows, selected, active, removes, routes, disabled, take, handlers }: Props) {
  const outputs = routes?.join(' · ')
  const badge = outputs ?? (active ? uiText("В программе") : '')
  const action = removes ? uiText("Снять с экрана") : active ? uiText("Применить новые настройки") : uiText("Показать")
  const route = outputs && uiText("На выходе · ") + outputs
  const foreground = file.options?.foreground
  const Kind = file.kind === 'image' ? ImageIcon : Film
  const live = badge && <span className="media-live" title={route || badge}><CircleDot size={13}/><span>{badge}</span></span>
  return <button type="button" className="media-tile" {...handlers}
    title={[action, route, name].filter(Boolean).join(' · ')} aria-label={name} aria-pressed={active}
    aria-description={[foreground ? uiText("Передний план") : uiText("Фон"), follows && uiText("Автосмена"), action, route].filter(Boolean).join(' · ')}
    data-selected={selected} data-live={Boolean(badge)} disabled={disabled}
    onClick={event => {
      // Второй щелчок двойного нажатия не должен снять только что показанный файл.
      if (event.detail < 2) take()
    }}>
    {list ? <>
      <Kind size={15}/>
      {foreground && <MonitorPlay size={15} aria-label={uiText("Передний план")}/>}
      {follows && <SkipForward size={15} aria-label={uiText("Автосмена")}/>}
    </> : <span className="media-thumb">
      <MediaThumbnail file={file} fit={fit}/>
      {file.kind === 'video' && <Film aria-hidden="true" size={16}/>}
      {foreground && <MonitorPlay className="cue-mode" size={17} aria-label={uiText("Передний план")}/>}
      {follows && <SkipForward className="cue-next" size={17} aria-label={uiText("Автосмена")}/>}
      {live}
    </span>}
    <span className="media-name"><b>{number}</b>{name}</span>
    {list && live}
  </button>
}
