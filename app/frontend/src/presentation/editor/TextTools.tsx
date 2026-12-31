import {
  AlignCenter, AlignLeft, AlignRight, Bold, CaseUpper, Italic, List, ListOrdered,
  Minus, PaintRoller, Plus, Sparkles, Strikethrough, Underline, Blend, MoveVertical, X,
} from 'lucide-react'
import { FontPicker, SongFontButton } from './FontPicker'
import { InkPicker } from './InkPicker'
import { Metric, type InspectorProps } from './ObjectInspector'
import { ToolMenu as Menu } from './ToolMenu'

const formats = [
  ['bold', 'Полужирный', Bold], ['italic', 'Курсив', Italic], ['underline', 'Подчёркнутый', Underline],
  ['strike', 'Зачёркнутый', Strikethrough], ['caps', 'Прописные', CaseUpper],
] as const

const alignments = [
  ['left', 'Слева', AlignLeft], ['center', 'По центру строки', AlignCenter], ['right', 'Справа', AlignRight],
] as const

interface Props extends Pick<InspectorProps, 'box' | 'text' | 'disabled' | 'change' | 'previewFont'> {
  readOnlyText?: boolean
  allFonts?: (font: string) => void
  colors?: string[]
  copy?: () => void
  painting: boolean
  motion?: boolean
  animate?: () => void
}

export function TextTools({ readOnlyText, allFonts, colors, box, text, disabled, change, previewFont, copy, painting, motion, animate }: Props) {
  const Align = alignments.find(a => a[0] === box.align)![2]

  function list(mode: 'bullets' | 'numbers' | 'clear') {
    let number = 0
    return text.split('\n').map(line => {
      const value = line.replace(/^(?:•|\d+\.)\s+/, '')
      if (!value.trim() || mode === 'clear') return value
      return (mode === 'numbers' ? ++number + '. ' : '• ') + value
    }).join('\n')
  }

  return <fieldset className="text-tools" disabled={disabled}>
    <div className="font-and-size">
      <FontPicker sample={text} preview={previewFont} value={box.font} onChange={font => change({ font })} />
      <div className="size-step">
        <button type="button" aria-label="Уменьшить шрифт" title="Уменьшить шрифт" disabled={box.size <= 1}
          onClick={() => change({ size: Math.max(1, box.size - 1) })}><Minus size={14} /></button>
        <Metric label="Размер, px" symbol="" value={box.size} min={.01} max={1024} onChange={size => change({ size })} />
        <button type="button" aria-label="Увеличить шрифт" title="Увеличить шрифт" disabled={box.size >= 1024}
          onClick={() => change({ size: Math.min(1024, box.size + 1) })}><Plus size={14} /></button>
      </div>
    </div>
    {allFonts && <SongFontButton font={box.font} apply={allFonts} disabled={painting}/>}
    <div className="tool-set">
      <InkPicker color={box.color} song={colors} change={color => change({ color })}/>
      {formats.map(([key, label, Icon]) => <button key={key} type="button" className="icon-button" aria-label={label}
        title={label} aria-pressed={!!box[key]} onClick={() => change({ [key]: !box[key] })}><Icon size={17} /></button>)}
    </div>
    <div className="tool-set">
      <Menu label="Выравнивание текста" icon={<Align size={18} />}>
        {alignments.map(([align, name, Icon]) => <button key={align} type="button" aria-pressed={box.align === align}
          onClick={() => change({ align })}><Icon size={16} />{name}</button>)}
      </Menu>
      {!readOnlyText && <Menu label="Список" icon={<List size={18} />}>
        {([['bullets', 'Маркированный', List], ['numbers', 'Нумерованный', ListOrdered], ['clear', 'Без списка', X]] as const)
          .map(([key, name, Icon]) => <button key={key} type="button" disabled={list(key).length > 1600}
            onClick={() => change({ text: list(key) }, 'list-' + key)}><Icon size={16}/>{name}</button>)}
        <small>Маркеры войдут в текст слайда.</small>
      </Menu>}
      <Menu label="Интервалы" icon={<MoveVertical size={17} />}>
        <Metric label="Между буквами, px" value={box.tracking} onChange={tracking => change({ tracking })} />
        <Metric label="Между строками" value={box.line_height} min={.01} max={8} onChange={line_height => change({ line_height })} />
      </Menu>
      <Menu label="Прозрачность" icon={<Blend size={17} />}>
        <label>Непрозрачность <output>{box.opacity ?? 100}%</output>
          <input type="range" aria-label="Непрозрачность текста" min={0} max={100} value={box.opacity ?? 100}
            onChange={e => change({ opacity: +e.target.value })} /></label>
      </Menu>
      {animate && <button type="button" className="icon-button" aria-label="Анимация" title="Анимация" aria-pressed={motion}
        onClick={animate}><Sparkles size={17} /></button>}
    </div>
    {copy && <div className="tool-set">
      <button type="button" className="icon-button" title={painting ? 'Отменить перенос (Esc)' : 'Скопировать стиль и нанести на другой текст'}
        aria-label="Копировать стиль" aria-pressed={painting} onClick={copy}><PaintRoller size={17}/></button>
    </div>}
  </fieldset>
}
