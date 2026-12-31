import { useSyncExternalStore } from 'react'

const key = 'efir-show-library'
let sessionValue: boolean | undefined

function read() {
  if (sessionValue !== undefined) return sessionValue
  try { return localStorage.getItem(key) === 'true' }
  catch { return false }
}

function subscribe(refresh: () => void) {
  window.addEventListener(key, refresh)
  window.addEventListener('storage', refresh)
  return () => {
    window.removeEventListener(key, refresh)
    window.removeEventListener('storage', refresh)
  }
}

export function useLibraryVisibility() {
  return useSyncExternalStore(subscribe, read)
}

export function setLibraryVisibility(value: boolean) {
  try {
    localStorage.setItem(key, String(value))
    sessionValue = undefined
  } catch {
    sessionValue = value
  }
  window.dispatchEvent(new Event(key))
  return sessionValue === undefined
}
