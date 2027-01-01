import { uiText } from '../i18n.ts'
import { useEffect, useState } from 'react'
import { api } from './http'

export type Place = { path: string; bytes: number }
export type DataInfo = { database: Place; media: Place; backups: string; last_backup: string | null }
export type CatalogStatus = { configured: boolean; syncing: boolean; failed: boolean; synced_at: string | null }
export type PresenterStatus = { version: string; template: 'missing' | 'ready' | 'invalid'; port: number; active: boolean }

const post = { method: 'POST' }
export const dataInfo = (signal?: AbortSignal) => api<DataInfo>('/api/data', { signal })
export const makeBackup = () => api<Place>('/api/data/backup', post)
export const reveal = (target: 'database' | 'media' | 'backups') => api<boolean>('/api/data/reveal?target=' + target, post)
export const catalogStatus = (signal?: AbortSignal) => api<CatalogStatus>('/api/catalog/status', { signal })
export const refreshCatalog = () => api<{ requested: boolean }>('/api/catalog/refresh', post)
export const presenterPort = () => api<{ port: number }>('/api/propresenter/port')
export const presenterStatus = (port?: number) => api<PresenterStatus>('/api/propresenter' + (port == null ? '' : '?port=' + port))

export function useCatalogStatus(connected: boolean) {
  const [status, setStatus] = useState<CatalogStatus>()
  useEffect(() => {
    if (!connected) return
    const controller = new AbortController()
    let timer: number
    async function load() {
      const next = await catalogStatus(controller.signal).catch(() => undefined)
      if (controller.signal.aborted) return
      setStatus(next)
      timer = window.setTimeout(load, 2000)
    }
    void load()
    return () => {
      controller.abort()
      window.clearTimeout(timer)
    }
  }, [connected])
  return connected ? status : undefined
}

export function formatBytes(value: number) {
  const units = [uiText("Б"), uiText("КБ"), uiText("МБ"), uiText("ГБ"), uiText("ТБ")]
  let size = value
  let unit = 0
  while (size >= 1024 && unit < units.length - 1) {
    size /= 1024
    unit++
  }
  return (unit ? size.toFixed(size < 10 ? 1 : 0) : String(size)).replace('.', ',') + ' ' + units[unit]
}
