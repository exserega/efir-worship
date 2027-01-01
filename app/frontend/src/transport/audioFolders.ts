import { uiText } from '../i18n.ts'
import type { MediaPlaylist } from '../media/types'
import { api, json } from './http'

export type FolderEdit = {
  action: 'create' | 'rename' | 'duplicate' | 'delete' | 'before' | 'after' | 'add' | 'move'
  folder?: string
  target?: string
  name?: string
  asset?: string
  entry?: string
}

export async function changeFolders(edit: FolderEdit) {
  try {
    return await api<MediaPlaylist[]>('/api/media/audio-folders', json(edit))
  } catch (error) {
    if (error instanceof TypeError) throw new Error(uiText("Нет связи с сервером. Проверьте список после подключения."))
    throw error
  }
}
