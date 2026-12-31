import { Move, Trash2 } from 'lucide-react'
import { surfaceNames, type SongLayout, type Surface, type TextBox, type VerseTemplate } from '../../protocol'
import { Metric, PositionFields, TextAlignment } from '../../presentation/editor/ObjectInspector'
import { AccentControls } from '../../presentation/editor/AccentControls'

const options = {
  'адрес':'Адрес стиха','адрес и перевод':'Адрес и перевод','перевод':'Название перевода',
  'книга':'Книга','глава':'Глава','глава и стих':'Глава и стих','номер':'Номер стиха','второй':'Второй текст',
  'второй перевод':'Второй перевод','стих':'Текст стиха',
}

export function fieldName(token:string) {
  const key = token.replace(/[{}]/g,'').replace('адрес · перевод','адрес и перевод')
  return Object.hasOwn(options,key) ? options[key as keyof typeof options] : key.slice(0,38)
}

interface Props {
  layout:SongLayout
  index:number
  box:TextBox
  actual:number
  text:string
  change:(changes:Partial<TextBox>) => void
  add:(key:string) => void
  choose:(index:number) => void
  remove:() => void
  value:VerseTemplate
  patch:(changes:Partial<VerseTemplate>) => void
  surface:Surface
  active:boolean
  toggle:(enable:boolean) => void
  simple?:() => void
}

export function VerseInspector({layout,index,box,actual,text,change,add,choose,remove,value,patch,
  surface,active,toggle,simple}:Props) {
  const fields = ['Текст стиха',...layout.additional.map(b => fieldName(b.text))]
  const fit = actual < box.size-.1
  return <>
    <section className="vs-properties">
      <div className="vs-line">
        <strong>Поле</strong>
        <select aria-label="Добавить поле" value="" disabled={layout.additional.length>=20}
          onChange={e => add(e.target.value)}>
          <option value="" disabled>+ Добавить</option>
          {Object.entries(options).map(([key,label]) => <option key={key} value={key}>{label}</option>)}
        </select>
      </div>
      <div className="vs-line">
        <select aria-label="Выбранное поле" value={index} onChange={e => choose(+e.target.value)}>
          {fields.map((label,i) => <option key={i} value={i}>{label}</option>)}
        </select>
        <button disabled={!index} title="Убрать поле" aria-label="Убрать поле" onClick={remove}><Trash2 size={15}/></button>
      </div>
      <textarea aria-label="Текст из перевода" readOnly value={text} rows={text.length>42 ? 2 : 1}
        placeholder="Нет данных для этого поля"/>
      {fit && <p className="vs-fit">Подогнано до {Number(actual.toFixed(1))} px из {Number(box.size.toFixed(1))} px</p>}
      <TextAlignment box={box} change={change}/>
      <div className="editor-grid">
        <Metric label="Строки" value={box.line_height} min={.01} max={8} onChange={line_height => change({line_height})}/>
        <Metric label="Буквы" value={box.tracking} onChange={tracking => change({tracking})}/>
      </div>
      <details className="vs-fold">
        <summary><Move size={14}/>Положение и размер</summary>
        <div className="vs-properties"><PositionFields {...{layout,index,box,change}}/></div>
      </details>
      <details className="vs-fold">
        <summary>Акцент в тексте</summary>
        <AccentControls box={box} change={change}/>
      </details>
    </section>
    <section className="vs-properties">
      <strong>Фон кадра</strong>
      <div className="vs-line vs-background">
        <label><input type="checkbox" checked={value.background_enabled!==false}
          onChange={e => patch({background_enabled:e.target.checked})}/> Заливка</label>
        <input type="color" value={value.background} aria-label="Цвет фона кадра"
          onChange={e => patch({background:e.target.value,background_enabled:true})}/>
        <input type="range" min="0" max="100" value={value.opacity} aria-label="Непрозрачность фона кадра"
          disabled={value.background_enabled===false} onChange={e => patch({opacity:+e.target.value})}/>
        <output>{value.background_enabled===false ? 'Выкл.' : value.opacity+'%'}</output>
      </div>
    </section>
    <section className="vs-properties">
      <strong>Длинные стихи</strong>
      <div className="editor-grid">
        <Metric label="Мин. кегль" min={12} max={160} value={value.min_size ?? 36}
          onChange={n => patch({min_size:Math.round(n)})}/>
        <Metric label="Строк" min={0} max={30} value={value.max_lines ?? 0}
          onChange={n => patch({max_lines:Math.round(n)})}/>
      </div>
      <p>0 строк — по высоте области. {surface==='audience' ? 'Длинный стих можно показывать по частям.' : 'Кегль подбирается под отрывок.'}</p>
    </section>
    <section className="vs-properties">
      <label className="vt-check"><input type="checkbox" checked={active} onChange={e => toggle(e.target.checked)}/>
        Свой шаблон · {surfaceNames[surface]}</label>
      {simple && <button onClick={simple}>Простой макет</button>}
    </section>
  </>
}
