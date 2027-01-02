import { useEffect, useState } from 'react'

const quietest = -47  // дБФС

/** Вход открыт, но звука на нём нет дольше указанного времени. */
export function useSilence(listening: boolean, level: number | null, patience: number) {
  const [long, setLong] = useState(false)
  const silent = listening && (level === null || level <= quietest)
  useEffect(() => {
    setLong(false)
    if (!silent) return
    const timer = setTimeout(() => setLong(true), patience)
    return () => clearTimeout(timer)
  }, [silent, patience])
  return silent && long
}
