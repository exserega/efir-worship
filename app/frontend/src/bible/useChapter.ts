import { language, uiText } from '../i18n.ts'
import { useEffect, useState } from 'react'
import { books, chapter, translations, type Book, type Line } from '../transport/bible'
import { locate, type Place } from './passage'

const empty:Line[] = []

export function useChapter(preference:string, connected:boolean) {
  const [versions, setVersions] = useState<string[]>([])
  const [revision, refresh] = useState(0)
  const [translation, version] = useState(preference)
  const [parallel, second] = useState('')
  const [shelf, fill] = useState<Book[]>([])
  const [book, setBook] = useState('')
  const [number, setNumber] = useState(0)
  const [result, load] = useState<{key:string; rows:Line[]}>()
  const key = JSON.stringify([translation,parallel,book,number,revision])
  const rows = result?.key === key ? result.rows : empty
  const [problem, warn] = useState('')
  const [loading, busy] = useState(true)
  const [catalogError, fail] = useState('')
  const retry = () => refresh(i => i+1)
  useEffect(() => {
    if (!connected) return
    const c = new AbortController()
    translations(c.signal).then(names => {
      if (c.signal.aborted) return
      setVersions(names)
      version(v => names.includes(v) ? v : names.find(n => n === (language === 'en' ? 'Berean Standard Bible (BSB)' : 'Синодальный перевод')) || names[0] || '')
      if (!names.length) { warn(uiText("Нет переводов. Импортируйте перевод из файла.")); busy(false) }
    }).catch(() => { if (!c.signal.aborted) { warn(uiText("Не удалось открыть переводы.")); busy(false) } })
    return () => c.abort()
  }, [revision, connected])

  useEffect(() => {
    if (!translation || !connected) return
    const c = new AbortController()
    fill([])
    fail('')
    books(translation,c.signal).then(data => {
      if (c.signal.aborted) return
      fill(data)
      if (!data.length) fail(uiText("В переводе нет книг."))
    }).catch(() => { if (!c.signal.aborted) fail(uiText("Не удалось открыть оглавление.")) })
    return () => c.abort()
  }, [translation,revision,connected])

  useEffect(() => {
    if (!translation || !connected) return
    const c = new AbortController()
    warn('')
    busy(!!(book && number))
    if (!book || !number) return
    async function read() {
      const [lines, other] = await Promise.all([chapter(translation,book,number,c.signal),
        parallel ? chapter(parallel,book,number,c.signal) : Promise.resolve([])])
      if (!lines.length) throw Error(uiText("В этом переводе нет выбранной главы."))
      const matches = new Map(other.map(v => [v.number,v.text]))
      if (!c.signal.aborted) load({key,rows:parallel ? lines.map(v => ({...v,
        parallel_translation:parallel, parallel_text:matches.get(v.number)})) : lines})
    }
    read().catch(e => { if (!c.signal.aborted) warn(e instanceof TypeError ? uiText("Нет связи. Проверьте подключение.") : e.message) })
      .finally(() => { if (!c.signal.aborted) busy(false) })
    return () => c.abort()
  }, [translation, parallel, book, number, revision, connected])

  function switchEdition(name:string) {
    if (name === translation) return
    // Restore the previous chapter only after checking the new edition's shelf.
    fill([])
    setBook('')
    setNumber(0)
    version(name)
  }

  function open(place:Place) {
    const target = locate(place)
    if (!target) return
    version(place.translation)
    second(place.parallel_translation ?? '')
    setBook(target.book)
    setNumber(target.chapter)
    return target
  }
  useEffect(() => {
    if (!shelf.length || book) return
    const last = sessionStorage.getItem('efir.bible.book')
    const entry = shelf.find(b => b.name===last) ?? shelf[0]
    const n = Number(sessionStorage.getItem('efir.bible.chapter'))
    setBook(entry.name)
    setNumber(entry.name===last && entry.chapters.includes(n) ? n : entry.chapters[0])
  },[shelf,book])
  useEffect(() => {
    if (!rows.length) return
    sessionStorage.setItem('efir.bible.book',book)
    sessionStorage.setItem('efir.bible.chapter',String(number))
  },[book,number,rows.length])

  return {versions, translation, switchEdition, parallel, second, shelf, book, setBook,
    number, setNumber, rows, retry, open, catalogError,
    loading:connected && (loading || (!book && !problem && !catalogError)),
    problem:problem || (!book ? catalogError : ''),
    chapters:shelf.find(b => b.name === book)?.chapters ?? []}
}
