import { uiText } from '../i18n.ts'
import type { VoiceMatch } from '../scripture/useVoice'
import { api, json } from './http'

export async function searchMeaning(text: string, translation: string, signal: AbortSignal) {
  try {
    return await api<VoiceMatch[]>('/api/bible/semantic', {
      ...json({ text, translation: translation || null }), signal,
    })
  } catch (error) {
    if (error instanceof TypeError) throw new Error(uiText("Нет связи с сервером. Повторите поиск после подключения."))
    throw error
  }
}
