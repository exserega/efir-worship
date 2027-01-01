import { uiText } from '../../i18n.ts'
import type { SongLayout, TextBox } from '../../protocol'

const positions = [uiText("Слева сверху"),uiText("Сверху по центру"),uiText("Справа сверху"),
  uiText("Слева по центру"),uiText("В центре кадра"),uiText("Справа по центру"),uiText("Слева снизу"),uiText("Снизу по центру"),uiText("Справа снизу")]

export function FramePosition({ layout,box,change }:{
  layout:SongLayout;box:TextBox;change:(patch:Partial<TextBox>)=>void
}) {
  function place(index:number) {
    const col = index%3, row = Math.floor(index/3)
    const margin = layout.width*.05
    const width = Math.min(box.width,layout.width-2*margin)
    const x = [margin,(layout.width-width)/2,layout.width-width-margin][col]
    const gap = Math.min(layout.height*.06,Math.max(0,(layout.height-box.height)/2))
    const y = [gap,(layout.height-box.height)/2,layout.height-box.height-gap][row]
    const align = (['left','center','right'] as const)[col]
    change({ x,y,align,...(width===box.width ? {} : {width,sizing:'wrap'}) })
  }
  return <select className="frame-position" aria-label={uiText("Расположение в кадре")} value=""
    onChange={e => place(Number(e.target.value))}>
    <option value="" disabled>{uiText("Расположить в кадре…")}</option>
    {positions.map((name,i) => <option key={name} value={i}>{name}</option>)}
  </select>
}
