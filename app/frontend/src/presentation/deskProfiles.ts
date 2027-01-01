import { uiText } from '../i18n.ts'
import { createContext, useContext, useState } from 'react'

export const profileNames = {
  usual: uiText("Обычная"), prepare: uiText("Подготовка"), singing: uiText("Пение"), sermon: uiText("Проповедь"), media: uiText("Мультимедиа"),
}
export type ProfileId = keyof typeof profileNames
export const profileIds = Object.keys(profileNames) as ProfileId[]
const splitIds = ['song-navigation', 'service-navigation', 'media-navigation', 'audio-navigation', 'output-preview'] as const
export type SplitId = typeof splitIds[number]
export type Pane = 'library' | 'outputs' | 'media'
type Settings = Partial<Record<Pane | SplitId, number>> & { mediaOpen?: boolean; libraryOpen?: boolean }
type Profiles = { active: ProfileId; saved: Partial<Record<ProfileId, Settings>> }

const storageKey = 'efir-desk-profiles-v1'
const height = innerHeight
const width = innerWidth
const normal = {
  library: Math.max(242, Math.min(400, Math.round(width * .174))),
  outputs: Math.min(560, Math.max(325, Math.round(width * .205))),
  media: Math.min(345, Math.max(205, Math.round(height * (height < 900 ? .25 : .28)))),
  mediaOpen: true, libraryOpen: true,
}
export const defaults = {
  usual: normal,
  prepare: { ...normal, library: Math.min(600, Math.round(width * .23)), media: Math.max(180, Math.round(height * .22)) },
  singing: { ...normal, library: Math.min(300, normal.library), outputs: Math.min(360, normal.outputs), mediaOpen: false },
  sermon: { ...normal, library: Math.min(600, Math.round(width * .26)),
    outputs: Math.min(640, Math.max(325, Math.round(width * .25))), mediaOpen: false },
  media: { ...normal, libraryOpen: false, media: Math.min(550, Math.round(height * .43)) },
}

function validated(value: unknown): Settings {
  const result: Settings = {}
  if (!value || typeof value !== 'object') return result
  const data = value as Record<string, unknown>
  for (const key of ['library', 'outputs', 'media', ...splitIds] as const) {
    const size = data[key]
    if (typeof size === 'number' && Number.isFinite(size) && size > 0) result[key] = size
  }
  for (const key of ['mediaOpen', 'libraryOpen'] as const) {
    if (typeof data[key] === 'boolean') result[key] = data[key]
  }
  return result
}

function read(key: string) {
  try { return JSON.parse(localStorage.getItem(key) ?? 'null') }
  catch { return null }
}

function initialProfiles(): Profiles {
  const data = read(storageKey)
  if (profileIds.includes(data?.active) && data.saved && typeof data.saved === 'object') {
    const saved: Profiles['saved'] = {}
    for (const id of profileIds) saved[id] = validated(data.saved[id])
    return { active: data.active, saved }
  }
  // Прежнее рабочее место остаётся доступным в «Обычной». Старые ключи не удаляем.
  const legacy = read('efir-desk-layout')
  const usual = validated(legacy)
  if (legacy?.mediaSized === false || usual.media === normal.media) delete usual.media
  for (const id of splitIds) {
    const size = read('efir-split-' + id)
    if (typeof size === 'number' && Number.isFinite(size) && size > 0) usual[id] = size
  }
  return { active: 'usual', saved: { usual } }
}

export function useDeskProfiles() {
  const [profiles, setProfiles] = useState(initialProfiles)
  const [sessionOnly, setSessionOnly] = useState(false)
  const { active, saved } = profiles
  const settings = saved[active] ?? {}
  function persist(next: Profiles) {
    setProfiles(next)
    try {
      localStorage.setItem(storageKey, JSON.stringify(next))
      setSessionOnly(false)
    } catch { setSessionOnly(true) }
  }
  function update(patch: Settings) {
    persist({ active, saved: { ...saved, [active]: validated({ ...settings, ...patch }) } })
  }
  function layout(id: ProfileId) {
    return { ...defaults[id], ...saved[id] }
  }
  return { active, settings, layout, current: layout(active), update, sessionOnly,
    select: (id: ProfileId) => persist({ active: id, saved }) }
}

export const DeskProfiles = createContext<ReturnType<typeof useDeskProfiles> | null>(null)
export function useDesk() {
  const desk = useContext(DeskProfiles)
  if (!desk) throw new Error(uiText("Нет настроек панелей пульта"))
  return desk
}
