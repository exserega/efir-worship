import { uiText } from '../i18n.ts'
import type { Options } from './options'

export type Look = Pick<Options,'brightness'|'contrast'|'saturation'|'blur'|'hue'|'invert'>
const neutral:Look = {brightness:100, contrast:100, saturation:100, blur:0, hue:0, invert:false}
const builtins:Record<string,Look> = {
  [uiText('Без коррекции')]:neutral,
  [uiText('Тёмный фон')]: {...neutral,brightness:52,saturation:78},
  [uiText('Чёрно-белый')]: {...neutral,saturation:0,contrast:112},
  [uiText('Мягкий фон')]: {...neutral,brightness:75,blur:6},
  [uiText('Насыщенный')]: {...neutral,saturation:128,contrast:110},
  [uiText('Негатив')]: {...neutral,invert:true},
}

export function lookOptions(mine:Record<string,Look>) {
  return [...Object.entries(builtins).map(([name,look]) => ({ name,look,saved:false })),
    ...Object.entries(mine).map(([name,look]) => ({ name,look,saved:true }))]
}
