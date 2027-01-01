import { uiText } from '../i18n.ts'
import type { TranslationPhase } from '../transport/translation'
import type { useVoice } from '../scripture/useVoice'

export type ServiceStatus = {
  songs?: ReturnType<typeof useVoice>['phase'] | 'error' | 'silent' | 'found'
  voice: ReturnType<typeof useVoice>['phase'] | 'error'
  translation: TranslationPhase | 'offline' | 'warning'
}

export const summaries = {
  found:uiText("Найдена"), silent:uiText("Нет сигнала"),
  idle:uiText("Выключен"), starting:uiText("Запуск…"), listening:uiText("Слушает"), error:uiText("Ошибка"),
  off:uiText("Выключен"), connecting:uiText("Связь…"), waiting:uiText("Ожидание"), opening:uiText("Ждём звук"),
  running:uiText("Идёт"), stopping:uiText("Остановка…"), offline:uiText("Нет связи"), warning:uiText("Проверьте"),
}

export function indicator(phase: keyof typeof summaries) {
  if (phase === 'listening' || phase === 'running') return 'active'
  if (phase === 'off' || phase === 'idle') return 'off'
  return 'attention'
}
