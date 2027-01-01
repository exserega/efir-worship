import { uiText } from '../../i18n.ts'
import { Check, Layers, X } from 'lucide-react'
import { EffectGallery } from './EffectGallery'
import { MotionPanel } from './MotionPanel'
import type { songMotion } from './animateBlock'
import type { BoxPatch } from './songObjects'
import type { TextBox } from '../../protocol'

interface Props {
  slideNumber?: number
  song?: ReturnType<typeof songMotion>
  mode: 'effects' | 'motion'
  box: TextBox & { text: string }
  index: number
  target?: string
  disabled: boolean
  close: () => void
  change: (patch: BoxPatch, group?: string) => void
}

export function DesignPanel({ slideNumber, song, mode, box, index, target = String(index), disabled, close, change }: Props) {
  const title = mode === 'effects' ? uiText("Эффекты") : uiText("Анимация")
  const action = !box.entrance && !song?.applied ? uiText("Убрать анимацию во всей песне")
    : box.entrance && song?.applied ? uiText("Применено ко всей песне") : uiText("Применить ко всей песне")
  return <section className="design-panel" aria-label={title}>
    <header className="studio-pane-heading"><h3>{title}</h3>
      <button type="button" className="icon-button" aria-label={uiText("Закрыть панель")} onClick={close}><X size={17}/></button>
    </header>
    {song && <div className="song-motion">
      <button type="button" className="button" onClick={song.apply} disabled={disabled || song.applied}
        data-applied={song.applied} title={`${uiText("Текст ")}${index + 1}${uiText(" · Слайдов в песне — ")}${song.count}`}>
        {song.applied && box.entrance ? <Check size={15}/> : <Layers size={15}/>}
        <span aria-live="polite">{action} · {song.count}</span>
      </button>
      {song.manual && <small>{uiText("Включены соседние песенные слайды с разными названиями.")}</small>}
      {song.fallback && <small>{uiText("Если нет «Текст ")}{index + 1}{uiText("», берём основной текст.")}</small>}
    </div>}
    <fieldset className="design-body" disabled={disabled} key={mode}>
      {mode === 'effects' ? <EffectGallery value={box.effects} multiline={box.text.includes('\n')}
        change={(effects, group) => change({ effects }, group)} /> :
        <>
          {slideNumber && <div className="motion-location">{uiText("Слайд ")}{slideNumber}{uiText(" · Текст ")}{index+1}</div>}
          <MotionPanel slideBlock={!!slideNumber} box={box} target={target} change={change}/>
        </>}
    </fieldset>
  </section>
}
