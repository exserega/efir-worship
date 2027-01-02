import { uiText } from '../i18n.ts'
import type { useVoice } from '../scripture/useVoice'

export type ServiceStatus = {
  songs?: ReturnType<typeof useVoice>['phase'] | 'error' | 'silent' | 'found'
  voice: ReturnType<typeof useVoice>['phase'] | 'error' | 'silent'
}

export const summaries = {
  found:uiText("Найдена"), silent:uiText("Нет сигнала"),
  idle:uiText("Выключен"), starting:uiText("Запуск…"), listening:uiText("Слушает"), error:uiText("Ошибка"),
  stopping:uiText("Остановка…"),
}

export function indicator(phase: keyof typeof summaries) {
  if (phase === 'listening') return 'active'
  if (phase === 'idle') return 'off'
  return 'attention'
}
