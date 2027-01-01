import { uiText } from '../i18n.ts'
import { createContext, useContext, useState, type ReactNode } from 'react'
import { BookOpen, LayoutGrid } from 'lucide-react'
import type { Verse } from '../protocol'

export function remember(name?: string) {
  try {
    const key = 'efir.manual.translation'
    if (name !== undefined) localStorage.setItem(key, name)
    return localStorage.getItem(key) || ''
  } catch { return '' }
}

function useFields() {
  const [query, setQuery] = useState('')
  const [translation, setTranslation] = useState(() => remember())
  return { query, setQuery, translation, setTranslation }
}
const Context = createContext<(ReturnType<typeof useFields> & {open:(v?:Verse)=>void}) | null>(null)

export function BibleSession({ children, open }: { children: ReactNode; open:(v?:Verse)=>void }) {
  return <Context.Provider value={{...useFields(), open}}>{children}</Context.Provider>
}

export function useManualFields() {
  const local = useFields()
  return useContext(Context) ?? local
}

export function ChapterLink({verse}:{verse:Verse}) {
  const session = useContext(Context)
  return session && <button type="button" className="icon-button" title={uiText("Открыть главу в центре")}
    aria-label={uiText("Открыть главу в центре")} onClick={() => session.open(verse)}><BookOpen size={16}/></button>
}

export function ContentsLink() {
  const session = useContext(Context)
  return session && <button type="button" className="icon-button" title={uiText("Оглавление Библии")}
    aria-label={uiText("Оглавление Библии")} onClick={() => session.open()}><LayoutGrid size={16}/></button>
}
