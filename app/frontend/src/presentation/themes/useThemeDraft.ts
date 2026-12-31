import { useState } from 'react'
import type { ThemeLayout } from '../slideTools'
import type { Words } from './sceneDraft'

export interface Draft {
  items:ThemeLayout[]
  active:number
  indices:number[]
  // Свои слова для примерки по ID слайда. В тему не сохраняются.
  words:Record<string,Words>
}
type Group = string | object | undefined
interface History { past:Draft[]; now:Draft; future:Draft[]; group:Group }

export function useThemeDraft(create:() => ThemeLayout[]) {
  const [state,set] = useState<History>(() =>
    ({ past:[],future:[],group:undefined,now:{ items:create(),active:0,indices:[0],words:{} } }))
  return {
    draft:state.now,
    canUndo:!!state.past.length,
    canRedo:!!state.future.length,
    // Один жест или серия нажатий в одном поле отменяется целиком.
    record(patch:Partial<Draft>, group?:Group) {
      set(({ past,now,group:last }) => ({ now:{ ...now,...patch },future:[],group,
        past:group !== undefined && group === last ? past : [...past.slice(-79),now] }))
    },
    select(indices:number[], active?:number) {
      set(state => ({ ...state,group:undefined,now:{ ...state.now,indices,active:active ?? state.now.active } }))
    },
    travel(redo:boolean) {
      set(state => {
        const { past,now,future } = state
        const next = redo ? future.at(-1) : past.at(-1)
        if (!next) return state
        return { now:next,group:undefined,past:redo ? [...past,now] : past.slice(0,-1),
          future:redo ? future.slice(0,-1) : [...future,now] }
      })
    },
  }
}
