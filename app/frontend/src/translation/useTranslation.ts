import { useSyncExternalStore } from 'react'
import type { Languages, TranslationStatus } from '../transport/translation'
import { useFeed } from '../transport/useFeed'

export function useTranslationFeed() {
  return useFeed<TranslationStatus>('/ws/translation')
}

export type TranslationFeed = ReturnType<typeof useTranslationFeed>

const changed = 'efir-translation-languages'
function subscribe(listener: () => void) {
  window.addEventListener(changed, listener)
  return () => window.removeEventListener(changed, listener)
}

// Общий черновик для настроек и пульта. Согласие и запуск остаются у оператора.
export function useLanguages(status: TranslationStatus) {
  const key = 'efir-translation-' + status.epoch
  const saved = useSyncExternalStore(subscribe, () => sessionStorage.getItem(key))
  const options: Languages = saved ? JSON.parse(saved) : { source: status.source, langs: status.langs }
  function change(next: Languages) {
    sessionStorage.setItem(key, JSON.stringify(next))
    window.dispatchEvent(new Event(changed))
  }
  return { options, change }
}
