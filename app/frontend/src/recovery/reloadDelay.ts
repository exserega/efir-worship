export interface Attempts { count: number; at: number }

const delays = [2, 5, 15, 30]
const calm = 60_000

/** Повторы становятся реже. После минуты без сбоев счёт начинается заново. */
export function nextReload(previous: Attempts | null, now: number) {
  const count = previous && now - previous.at < calm + delays[3] * 1000 ? previous.count : 0
  return { delay: delays[Math.min(count, delays.length - 1)] * 1000, attempts: { count: count + 1, at: now } }
}
