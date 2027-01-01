import { uiText } from '../../i18n.ts'
import { visibleSlide, stageShowsSlide } from '../../display/frame'
import { protectionHint, useProtected } from '../serviceGuard'
import { Advance } from '../SlideIndicators'
import { RefreshCw } from 'lucide-react'
import { useMemo } from 'react'
import type { Command, Material, Slide, State, TextBox } from '../../protocol'
import { alignForSave } from '../../display/textRuns'
import { useOutputNames } from '../../screens/OutputNames'
import { ToolbarIcon } from '../ToolbarIcon'
import { problem } from './useEditorHistory'
import { sameSlide } from './songStyles'
import { editorFrame } from './songStack'

interface Props {
  state: State
  presentationId?: string
  slide: Slide
  disabled: boolean
  command: (payload: Command) => Promise<boolean>
}

// В ответе сервера необязательные свойства с исходными значениями опущены.
function boxDefaults(box: TextBox) {
  return { ...box, italic: !!box.italic, underline: !!box.underline, strike: !!box.strike,
    hidden: !!box.hidden, pinned: !!box.pinned, opacity: box.opacity ?? 100, runs: box.runs ?? [],
    effects: box.effects ? { ...box.effects, curve: box.effects.curve ?? 0 } : undefined }
}

// Метки, действия и номер показа не входят в изображение на выходе.
function snapshot({ kind, title, text, reference, translation, style, view }: Material): Slide {
  const layout = style?.composition
  const composition = layout ? { ...layout, primary: boxDefaults(layout.primary),
    additional: layout.additional.map(box => ({ ...boxDefaults(box), text: box.text })) } : undefined
  return { id: '', section: '', kind, title: title.trim(), text: text.trim(), reference, translation, view,
    style: style ? { ...style, composition, effects: style.effects ?? undefined, font: style.font ?? undefined,
      vertical: style.vertical ?? undefined, text_size: style.text_size ?? undefined, bold: style.bold ?? undefined,
      section_color: undefined } : undefined }
}

export function EditorOutputs({ state, slide, presentationId, disabled, command }: Props) {
  const names = useOutputNames()
  const locked = useProtected()
  const draft = useMemo(() => alignForSave(slide), [slide])
  const invalid = problem(draft) || (draft.disabled && uiText("Слайд отключён"))
  return <div className="editor-outputs" role="group" aria-label={uiText("Показ выбранного слайда")}>
    {state.advance_ms && <Advance deadline={state.advance_ms} disabled={disabled}
      cancel={() => void command({ action: 'cancel_advance' })}/>}
    {(['audience', 'stage'] as const).map(surface => {
      const label = surface === 'audience' ? uiText("в зале") : uiText("на сцене")
      const out = state.outputs[surface]
      const active = state.armed && out.enabled
      const route = active ? out : state.program
      const timer = surface === 'stage' && !stageShowsSlide(route.layers && { ...route.layers, hidden: false })
      const blocked = route.black || route.frozen
      const shown = visibleSlide(state, surface)
      const current = Boolean(!blocked && !out.layers?.hidden && !out.media?.clip &&
        shown?.id === draft.id && shown.presentation === presentationId)
      const changed = current && !sameSlide(snapshot(draft), editorFrame(snapshot(out.base!)))
      const reason = (locked && !active && protectionHint) || invalid ||
        (timer && uiText("Выберите макет сцены с текущим слайдом.")) || (blocked && uiText("Снимите затемнение или удержание на пульте"))
      const remove = current && surface === 'audience'
      const stop = remove && Boolean(state.advance_ms)
      const send = (refresh: boolean) => {
        if (!presentationId) return
        if (remove && !refresh) {
          void command({ action: stop ? 'editor_stop_clear' : 'editor_clear', presentation_id: presentationId, surface, slide_id: draft.id })
        } else {
          void command({ action: 'editor_take', presentation_id: presentationId, slide: draft, surface, refresh })
        }
      }
      const title = stop ? uiText("Остановить автопереход и снять слайд в зале") : remove ? uiText("Снять слайд в зале") : current ? uiText("Этот слайд ") + label : (active ? uiText("Показать выбранный слайд ") :
        uiText("Включить выход и показать выбранный слайд ")) + label
      return <div key={surface} data-surface={surface}>
        <button type="button" title={remove ? title : reason || title} aria-pressed={current} aria-label={stop ? title : names[surface]} aria-description={title}
          disabled={disabled || !presentationId || (!remove && (!!reason || current))} onClick={() => send(false)}>
          <ToolbarIcon name={surface}/><span>{stop ? uiText("Стоп и снять в зале") : names[surface]}</span>
        </button>
        {changed && <button type="button" className="refresh-slide" title={uiText("Обновить слайд ") + label}
          aria-label={uiText("Обновить слайд ") + label} disabled={disabled || !!reason} onClick={() => send(true)}>
          <RefreshCw size={17}/><span>{uiText("Обновить")}</span>
        </button>}
      </div>
    })}
  </div>
}
