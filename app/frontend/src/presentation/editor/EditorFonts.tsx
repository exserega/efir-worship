import { uiText } from '../../i18n.ts'
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { bundledFonts, fontLabel, fontName, localFace } from '../../display/fonts'
import type { Material } from '../../protocol'
import { getSystemFonts, getLocalFonts, getFontFaces, uploadFont, type FontFaceInfo } from '../../transport/http'

export interface FontGroup {
  id: string
  title: string
  names: string[]
}

const storageKey = 'efir.font-groups.v1'

function savedGroups(): FontGroup[] {
  try {
    const data = JSON.parse(localStorage.getItem(storageKey) ?? '[]')
    return Array.isArray(data) ? data.filter(g => g && typeof g.id === 'string' && typeof g.title === 'string'
      && Array.isArray(g.names) && g.names.every((name: unknown) => typeof name === 'string')) : []
  } catch { return [] }
}

function useLibrary(slides: Material[]) {
  const used = [...new Set(slides.flatMap(slide => {
    const layout = slide.style?.composition
    return layout ? [layout.primary, ...layout.additional].flatMap(box =>
      [fontName(box.font), ...(box.runs ?? []).flatMap(run => run.font ? [fontName(run.font)] : [])])
      : [slide.style?.font,slide.style?.body_format?.font,slide.style?.label_format?.font]
        .flatMap(name => name ? [fontName(name)] : [])
  }))]
  const [local, setLocal] = useState<string[]>([])
  const [faces, setFaces] = useState(new Map<string, FontFaceInfo>())
  const [system, setSystem] = useState<string[]>([])
  const [collections, setCollections] = useState(savedGroups)
  const [message, setMessage] = useState('')
  const [errors, setErrors] = useState<string[]>([])
  const [busy, setBusy] = useState(false)

  async function refreshFonts(signal?: AbortSignal) {
    const info = await getFontFaces(signal).catch(() => null)
    if (signal?.aborted) return
    const names = info ? info.map(face => face.name) : await getLocalFonts(signal)
    if (info) setFaces(prev => new Map([...prev, ...info.map(face => [face.name, face] as const)]))
    setLocal(prev => [...new Set([...prev, ...names])])
  }

  useEffect(() => {
    const controller = new AbortController()
    refreshFonts(controller.signal).catch(() => {
      if (!controller.signal.aborted) setMessage(uiText("Не удалось получить добавленные шрифты."))
    })
    getSystemFonts(controller.signal).then(names => {
      setSystem(names.filter(name => !bundledFonts.includes(fontName(name))))
    }).catch(() => { /* Встроенные шрифты доступны без запроса к Windows. */ })
    return () => controller.abort()
  }, [])

  function saveGroups(next: FontGroup[]) {
    try {
      localStorage.setItem(storageKey, JSON.stringify(next))
      setCollections(next)
      return true
    } catch { return false }
  }

  async function importFiles(files: File[], group?: FontGroup) {
    if (!files.length || busy) return false
    setBusy(true)
    setErrors([])
    const failed: string[] = []
    const known = new Set(local)
    const loaded = new Set<string>()
    let duplicates = 0
    // Не распаковываем все файлы в память одновременно. Ошибка относится только к своему файлу.
    for (const [i, file] of files.entries()) {
      setMessage(uiText("Загрузка ") + (i + 1) + uiText(" из ") + files.length + ' · ' + file.name)
      try {
        if (!/\.(ttf|otf|woff2?)$/i.test(file.name)) throw new Error(uiText("Нужен TTF, OTF, WOFF или WOFF2."))
        if (file.size > 12 * 1024 * 1024) throw new Error(uiText("Файл больше 12 МиБ."))
        await new FontFace('EfirUpload', await file.arrayBuffer()).load()
        const name = await uploadFont(file)
        if (known.has(name)) duplicates++
        loaded.add(name)
        known.add(name)
        await localFace(name, true)?.load().catch(() => {
          failed.push(file.name + uiText(" — сохранён, но образец не загрузился."))
        })
      } catch (error) {
        const reason = error instanceof DOMException ? uiText("Не удалось прочитать шрифт.")
          : error instanceof TypeError ? uiText("Нет связи с сервером.")
          : error instanceof Error ? error.message : uiText("Ошибка загрузки.")
        failed.push(file.name + ' — ' + reason)
      }
    }
    const names = [...loaded]
    if (names.length) {
      await refreshFonts().catch(() => failed.push(uiText("Не удалось обновить список начертаний.")))
      setLocal(prev => [...new Set([...names, ...prev])])
    }
    let grouped = 0
    if (group && names.length) {
      const next = collections.map(g => g.id === group.id ? { ...g, names: [...new Set([...names, ...g.names])] } : g)
      if (saveGroups(next)) grouped = names.filter(name => !group.names.includes(name)).length
      else failed.push(uiText("Шрифты в «Добавленных». Не удалось сохранить группу в браузере."))
    }
    const count = known.size - local.length
    const summary = files.length === 1 && count ? uiText("Добавлен ") + fontLabel(names[0]) : uiText("Добавлено ") + count
    setMessage(group && names.length ? uiText("В группу «") + group.title + uiText("» добавлено ") + grouped + uiText(" · Новых файлов ") + count
      : summary + (duplicates ? uiText(" · Уже есть ") + duplicates : ''))
    setErrors(failed)
    setBusy(false)
    return names.length > 0
  }

  return { used, local, faces, system, collections, saveGroups, busy, message, errors, importFiles }
}

const Library = createContext<ReturnType<typeof useLibrary> | null>(null)

export function useEditorFonts() {
  const library = useContext(Library)
  if (!library) throw new Error(uiText("Каталог шрифтов недоступен"))
  return library
}

export function EditorFonts({ children, slides = [] }: { children: ReactNode; slides?: Material[] }) {
  const library = useLibrary(slides)
  return <Library.Provider value={library}>{children}</Library.Provider>
}
