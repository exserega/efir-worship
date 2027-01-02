import { uiText } from '../../i18n.ts'
import { languageSlides } from '../languages/layout'
import { fontFamily } from '../../display/fonts'
import { standard } from '../editor/songTemplate'
import { fitText } from '../editor/textFit'
import type { CatalogEntry } from '../libraryProtocol'

// Размер шрифта общий для песни. Рамки учитывают переносы конкретного текста.
export async function layoutEntries(entries: CatalogEntry[]) {
  entries = await Promise.all(entries.map(async entry => {
    const {phrasesV1,frames,...rest} = entry
    return phrasesV1 ? {...rest, slides:await languageSlides(phrasesV1,entry.title!)} : entry
  }))
  if (!entries.some(entry => entry.frames?.length)) return entries
  const { primary, width, height } = standard(1080, false)
  const sample = entries.flatMap(e => e.frames?.map(f => f.text) ?? []).join('')
  await document.fonts.load(`700 ${primary.size}px ${fontFamily(primary.font)}`, sample).catch(() => [])
  return entries.map(entry => {
    if (!entry.frames) return entry
    function fit(text:string, start:number) {
      for (let size = start; size >= 24; size -= 4) {
        const box = fitText({ ...primary, size }, text, width)
        if (box.height <= height * .88) return box
      }
      throw new Error(entry.title + uiText(" · Разделите длинные строки перед добавлением."))
    }
    let shared = primary.size
    const frames = entry.frames.map(frame => {
      const box = fit(frame.text, frame.disabled ? primary.size : shared)
      if (!frame.disabled) shared = box.size
      return { ...frame, primary:box }
    })
    for (const frame of frames) {
      if (!frame.disabled && frame.primary.size !== shared) frame.primary = fit(frame.text, shared)
    }
    return { ...entry, frames }
  })
}
