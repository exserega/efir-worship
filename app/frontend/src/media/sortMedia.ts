import { uiText } from '../i18n.ts'
import { originalFile } from '../transport/mediaOrigins'
import { defaults, durationOf, type Row } from './options'

// Исходные пути остаются в профиле Windows. На сервер передаём только порядок ключей.
export async function sortMedia(rows:Row[], order:string) {
  const values = new Map<string, string | number>()
  const files = [...new Set(rows.flatMap(r=>r.file ? [r.file] : []))]
  async function collect() {
    for (let file = files.pop(); file; file = files.pop()) {
      const o = file.options ?? defaults
      if (order === 'path') {
        const {path} = await originalFile(file.source_id ?? file.id,'read')
        if (path) values.set(file.id,path)
      } else if (order === 'format') values.set(file.id,file.content_type)
      else if (order === 'layer') values.set(file.id,Number(o.foreground))
      else if (order === 'duration' || order === 'original') {
        if (file.kind === 'video') {
          const seconds = await durationOf(file).catch(()=>0)
          if (seconds) values.set(file.id,order==='original' ? seconds : ((o.stop || seconds)-o.start)/o.rate)
        } else if (order==='duration' && o.duration) values.set(file.id,o.duration)
      }
    }
  }
  await Promise.all(Array.from({length:4},collect))
  if (!values.size) throw new Error(order==='path' ?
    uiText("Путь не сохранён. В свойствах файла выберите «Указать файл…».") : uiText("В этом списке нет файлов с известной длительностью."))
  const collator = new Intl.Collator('ru',{numeric:true,sensitivity:'base'})
  return [...rows].sort((a,b)=>{
    const x = a.file && values.get(a.file.id)
    const y = b.file && values.get(b.file.id)
    if (x===undefined || y===undefined) return Number(x===undefined)-Number(y===undefined)
    return (typeof x==='number' && typeof y==='number' ? x-y : collator.compare(String(x),String(y)))
      || collator.compare(a.name,b.name)
  }).map(r=>r.key)
}
