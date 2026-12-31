import type { TranslationPhase } from '../transport/translation'
import type { useVoice } from '../scripture/useVoice'

export type ServiceStatus = {
  songs?: ReturnType<typeof useVoice>['phase'] | 'error' | 'silent' | 'found'
  voice: ReturnType<typeof useVoice>['phase'] | 'error'
  translation: TranslationPhase | 'offline' | 'warning'
}

export const summaries = {
  found:'Найдена', silent:'Нет сигнала',
  idle:'Выключен', starting:'Запуск…', listening:'Слушает', error:'Ошибка',
  off:'Выключен', connecting:'Связь…', waiting:'Ожидание', opening:'Ждём звук',
  running:'Идёт', stopping:'Остановка…', offline:'Нет связи', warning:'Проверьте',
}

export function indicator(phase: keyof typeof summaries) {
  if (phase === 'listening' || phase === 'running') return 'active'
  if (phase === 'off' || phase === 'idle') return 'off'
  return 'attention'
}
