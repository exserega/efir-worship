import { fitted, verseHeight } from '../../display/verseLayout'
import type { ScriptureText, SongLayout, TextBox, VerseTemplate } from '../../protocol'
import type { Rect } from '../../presentation/editor/alignment'
import { boxes } from '../../presentation/editor/songStyles'

// У длинной строки короткая сторона тоже управляет кеглем. При движении
// вдоль диагонали берём больший вклад, чтобы масштаб не удваивался.
function scaleFor(box:TextBox, rect:Rect) {
  const span = Math.min(Math.max(box.width,box.height),box.size*4)
  const dx = (rect.width-box.width)/Math.max(span,box.width)
  const dy = (rect.height-box.height)/Math.max(span,box.height)
  return Math.max(0,dx,dy) + Math.min(0,dx,dy) + 1
}

function room(layout:SongLayout, index:number, box:TextBox) {
  // Оставляем поля у края экрана, если они были в исходном макете.
  let left = Math.max(0,Math.min(box.x,layout.width*.03))
  let right = Math.min(layout.width,Math.max(box.x+box.width,layout.width*.97))
  let top = Math.max(0,Math.min(box.y,layout.height*.035))
  let bottom = Math.min(layout.height,Math.max(box.y+box.height,layout.height*.965))
  const gap = Math.min(12,layout.height*.02)
  boxes(layout).forEach((other,i) => {
    if (i===index || other.hidden) return
    if (other.y+other.height <= box.y) top = Math.max(top,Math.min(box.y,other.y+other.height+gap))
    else if (other.y >= box.y+box.height) bottom = Math.min(bottom,Math.max(box.y+box.height,other.y-gap))
    else if (other.x+other.width <= box.x) left = Math.max(left,Math.min(box.x,other.x+other.width+gap))
    else if (other.x >= box.x+box.width) right = Math.min(right,Math.max(box.x+box.width,other.x-gap))
  })
  return {left,right,top,bottom}
}

export function resizeVerse(box:TextBox, rect:Rect, edge:string, layout:SongLayout, index:number,
  text:string, verse:ScriptureText, template:VerseTemplate):TextBox {
  if (edge.length===1) return {...box,...rect}
  const scale = Math.min(1024/box.size,Math.max(1/box.size,scaleFor(box,rect)))
  const size = box.size*scale
  const tracking = box.tracking*scale
  const {left,right,top,bottom} = room(layout,index,box)
  const width = Math.max(1,Math.min(right-left,box.width*scale))
  const available = Math.max(1,bottom-top)
  const next = {...box,width,height:available,size,tracking}
  const token = layout.additional[index-1]?.text
  const limit = index===0 ? template.max_lines : token==='{{адрес}}' || token==='{{глава и стих}}' ? 1 : 0
  const copies = [text]
  const columns = !index && verse.parallel_text && !layout.additional.some(b => b.text.includes('{{второй}}'))
  if (columns) copies.push(verse.parallel_text!)
  const column = columns ? {...next,width:(width-Math.min(width*.06,42))/2} : next
  const sizes = copies.map(copy => fitted(column,copy,limit).size)
  const actual = Math.max(...sizes)
  const rows = copies.map((copy,i) => verseHeight(column,copy,sizes[i]))
  // При достижении края не обрезаем строку. Растём в высоту за счёт переноса.
  const height = Math.min(available,Math.max(box.height*actual/box.size,...rows.map(h => h+1)))
  const x = edge.includes('w') ? box.x+box.width-width : box.x
  const y = edge.includes('n') ? box.y+box.height-height : box.y
  return {...next,size:actual,height,
    x:Math.max(left,Math.min(x,right-width)), y:Math.max(top,Math.min(y,bottom-height))}
}
