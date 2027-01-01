import { uiText } from '../i18n.ts'
import './playback-controls.css'

type Control = 'start' | 'previous' | 'next' | 'play' | 'pause' | 'back' | 'forward' | 'end'

const symbols = {
  play: <path d="M6.5 4.85c0-1.34 1.47-2.15 2.6-1.44l11 7.14a1.72 1.72 0 0 1 0 2.9l-11 7.14c-1.13.71-2.6-.1-2.6-1.44Z"/>,
  pause: <><rect x="5" y="4" width="5" height="16" rx="1.2"/><rect x="14" y="4" width="5" height="16" rx="1.2"/></>,
  step: <>
    <path d="M4.3 5.25c0-.94 1.06-1.48 1.82-.93l9.45 6.74a1.16 1.16 0 0 1 0 1.88l-9.45 6.74c-.76.55-1.82.01-1.82-.93Z"/>
    <rect x="17.5" y="4" width="2.6" height="16" rx="1"/>
  </>,
  edge: <>
    <path d="M2 6c0-.83.94-1.3 1.6-.8l7 5.25V6c0-.83.94-1.3 1.6-.8l8 6a1 1 0 0 1 0 1.6l-8 6c-.66.5-1.6.03-1.6-.8v-4.45l-7 5.25c-.66.5-1.6.03-1.6-.8Z"/>
    <rect x="21" y="5" width="2.2" height="14" rx=".9"/>
  </>,
}

export function Glyph({ name }: { name: Control }) {
  if (name === 'back' || name === 'forward') {
    return <svg width="26" height="26" viewBox="0 0 28 28" aria-hidden="true"
      fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round">
      <path transform={name === 'forward' ? 'translate(28) scale(-1 1)' : undefined}
        strokeWidth="1.85" d="M10.4 5.2A10.3 10.3 0 1 1 4 12M13.6 1.8l-4.5 3.7 5.1 2.8"/>
      <path strokeWidth="1.65" d="m8.7 13 2.3-1.6v7m8-7h-4.1l-.35 3.15c3.5-1.4 5.35.79 4.22 2.82-.73 1.36-2.95 1.55-4.55.53"/>
    </svg>
  }
  const mirror = name === 'start' || name === 'previous'
  const symbol = name === 'start' || name === 'end' ? 'edge' :
    name === 'previous' || name === 'next' ? 'step' : name
  return <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <g transform={mirror ? 'translate(24) scale(-1 1)' : undefined}>{symbols[symbol]}</g>
  </svg>
}

interface Props {
  playing: boolean
  enabled: boolean
  canStep?: boolean
  toggle: () => void
  step?: (delta: number) => void
  skip: (seconds: number) => void
  first: () => void
  last: () => void
}

export function PlaybackControls({ playing, enabled, canStep, toggle, step, skip, first, last }: Props) {
  function button(name: Control, title: string, run: () => void, disabled = false) {
    return <button type="button" aria-label={title} title={title} data-control={name}
      disabled={!enabled || disabled} onClick={run}><Glyph name={name}/></button>
  }
  return <div className="cue-controls" role="group" aria-label={uiText("Управление предпросмотром")}>
    {button('start', uiText("К началу"), first)}
    {!step && button('back', uiText("Назад на 15 секунд"), () => skip(-15))}
    {step && button('previous', uiText("Предыдущий кадр"), () => step(-1), !canStep)}
    {step && button('next', uiText("Следующий кадр"), () => step(1), !canStep)}
    {button(playing ? 'pause' : 'play', playing ? uiText("Пауза") : step ? uiText("Смотреть") : uiText("Прослушать"), toggle)}
    {step && button('back', uiText("Назад на 15 секунд"), () => skip(-15))}
    {button('forward', uiText("Вперёд на 15 секунд"), () => skip(15))}
    {button('end', uiText("К концу"), last)}
  </div>
}
