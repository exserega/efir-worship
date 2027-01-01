import { uiText } from '../../i18n.ts'
import { Move, Trash2 } from 'lucide-react'
import { surfaceNames, type SongLayout, type Surface, type TextBox, type VerseTemplate } from '../../protocol'
import { Metric, PositionFields, TextAlignment } from '../../presentation/editor/ObjectInspector'
import { AccentControls } from '../../presentation/editor/AccentControls'

const options = {
  'адрес':uiText("Адрес стиха"),'адрес и перевод':uiText("Адрес и перевод"),'перевод':uiText("Название перевода"),
  'книга':uiText("Книга"),'глава':uiText("Глава"),'глава и стих':uiText("Глава и стих"),'номер':uiText("Номер стиха"),'второй':uiText("Второй текст"),
  'второй перевод':uiText("Второй перевод"),'стих':uiText("Текст стиха"),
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
  const fields = [uiText("Текст стиха"),...layout.additional.map(b => fieldName(b.text))]
  const fit = actual < box.size-.1
  return <>
    <section className="vs-properties">
      <div className="vs-line">
        <strong>{uiText("Поле")}</strong>
        <select aria-label={uiText("Добавить поле")} value="" disabled={layout.additional.length>=20}
          onChange={e => add(e.target.value)}>
          <option value="" disabled>{uiText("+ Добавить")}</option>
          {Object.entries(options).map(([key,label]) => <option key={key} value={key}>{label}</option>)}
        </select>
      </div>
      <div className="vs-line">
        <select aria-label={uiText("Выбранное поле")} value={index} onChange={e => choose(+e.target.value)}>
          {fields.map((label,i) => <option key={i} value={i}>{label}</option>)}
        </select>
        <button disabled={!index} title={uiText("Убрать поле")} aria-label={uiText("Убрать поле")} onClick={remove}><Trash2 size={15}/></button>
      </div>
      <textarea aria-label={uiText("Текст из перевода")} readOnly value={text} rows={text.length>42 ? 2 : 1}
        placeholder={uiText("Нет данных для этого поля")}/>
      {fit && <p className="vs-fit">{uiText("Подогнано до ")}{Number(actual.toFixed(1))}{uiText(" px из ")}{Number(box.size.toFixed(1))} px</p>}
      <TextAlignment box={box} change={change}/>
      <div className="editor-grid">
        <Metric label={uiText("Строки")} value={box.line_height} min={.01} max={8} onChange={line_height => change({line_height})}/>
        <Metric label={uiText("Буквы")} value={box.tracking} onChange={tracking => change({tracking})}/>
      </div>
      <details className="vs-fold">
        <summary><Move size={14}/>{uiText("Положение и размер")}</summary>
        <div className="vs-properties"><PositionFields {...{layout,index,box,change}}/></div>
      </details>
      <details className="vs-fold">
        <summary>{uiText("Акцент в тексте")}</summary>
        <AccentControls box={box} change={change}/>
      </details>
    </section>
    <section className="vs-properties">
      <strong>{uiText("Фон кадра")}</strong>
      <div className="vs-line vs-background">
        <label><input type="checkbox" checked={value.background_enabled!==false}
          onChange={e => patch({background_enabled:e.target.checked})}/>{uiText(" Заливка")}</label>
        <input type="color" value={value.background} aria-label={uiText("Цвет фона кадра")}
          onChange={e => patch({background:e.target.value,background_enabled:true})}/>
        <input type="range" min="0" max="100" value={value.opacity} aria-label={uiText("Непрозрачность фона кадра")}
          disabled={value.background_enabled===false} onChange={e => patch({opacity:+e.target.value})}/>
        <output>{value.background_enabled===false ? uiText("Выкл.") : value.opacity+'%'}</output>
      </div>
    </section>
    <section className="vs-properties">
      <strong>{uiText("Длинные стихи")}</strong>
      <div className="editor-grid">
        <Metric label={uiText("Мин. кегль")} min={12} max={160} value={value.min_size ?? 36}
          onChange={n => patch({min_size:Math.round(n)})}/>
        <Metric label={uiText("Строк")} min={0} max={30} value={value.max_lines ?? 0}
          onChange={n => patch({max_lines:Math.round(n)})}/>
      </div>
      <p>{uiText("0 строк — по высоте области. ")}{surface==='audience' ? uiText("Длинный стих можно показывать по частям.") : uiText("Кегль подбирается под отрывок.")}</p>
    </section>
    <section className="vs-properties">
      <label className="vt-check"><input type="checkbox" checked={active} onChange={e => toggle(e.target.checked)}/>
        {uiText("Свой шаблон · ")}{surfaceNames[surface]}</label>
      {simple && <button onClick={simple}>{uiText("Простой макет")}</button>}
    </section>
  </>
}
