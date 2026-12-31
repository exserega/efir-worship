// Часы Windows могут поправиться посреди службы. Отсчёт ведём по ровным часам сервера.
let base = performance.timeOrigin

export function showNow() {
  return Math.round(base + performance.now())
}

export function syncShowClock(server?: number) {
  if (server === undefined || Math.abs(server - showNow()) <= 250) return
  base = server - performance.now()
}
