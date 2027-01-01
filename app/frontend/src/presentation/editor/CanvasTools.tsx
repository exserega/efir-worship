import { uiText } from '../../i18n.ts'
import { Move, Plus, Scissors, Sparkles, WandSparkles } from 'lucide-react'
import type { ComponentProps, ReactNode } from 'react'
import { TextTools } from './TextTools'

interface Props {
  // Для нескольких блоков показываем их общее выравнивание, для одного — полный набор.
  group: ReactNode
  text?: ComponentProps<typeof TextTools> & { key: string }
  mode?: 'effects' | 'motion'
  animated: boolean
  tool: (mode: 'effects' | 'motion') => void
  arrange: () => void
  split?: () => void
  canSplit: boolean
  add: () => void
  // В теме кнопка ставит постоянную надпись, а не строку песни.
  addLabel?: string
  canAdd: boolean
}

export function CanvasTools({ group, text, mode, animated, tool, arrange, split, canSplit, add, addLabel, canAdd }: Props) {
  const { key, ...format } = text ?? {}
  return <>
    {group}
    {text && <>
      <TextTools key={key} {...format as ComponentProps<typeof TextTools>}/>
      <button className="button tool-caption" type="button" aria-label={uiText("Эффекты")} title={uiText("Эффекты")}
        aria-pressed={mode === 'effects'} onClick={() => tool('effects')}><WandSparkles size={16}/><span>{uiText("Эффекты")}</span></button>
      <button className="button animation-tool" type="button" aria-label={uiText("Анимация")} title={uiText("Анимация выбранного текста")}
        aria-pressed={mode === 'motion'} data-set={animated} onClick={() => tool('motion')}>
        <Sparkles size={15}/>{uiText("Анимация")}</button>
      <button className="button tool-caption" type="button" aria-label={uiText("Расположение")} title={uiText("Расположение")} onClick={arrange}>
        <Move size={16}/><span>{uiText("Расположение")}</span></button>
      {split && <button type="button" className="button" aria-label={uiText("Разделить рамку")}
        title={uiText("Разделить рамку в месте курсора (Ctrl+Enter) или по первой строке")} disabled={!canSplit}
        onMouseDown={e => e.preventDefault()} onClick={split}><Scissors size={16}/></button>}
    </>}
    <button type="button" className="button" disabled={!canAdd} aria-label={addLabel ?? uiText("Добавить текст")} title={addLabel ?? uiText("Добавить текст")} onClick={add}>
      <Plus size={16}/>{addLabel ?? (group || text ? uiText("Текст") : uiText("Добавить текст"))}</button>
  </>
}
