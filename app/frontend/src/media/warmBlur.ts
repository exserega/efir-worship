/** Первое размытие в новом окне видеокарта готовит до 85 мс, и ролик терял кадры на старте. Готовим его до показа. */
export function warmBlur() {
  const source = document.createElement('canvas')
  source.width = source.height = 8
  source.getContext('2d')?.fillRect(0, 0, 8, 8)
  const canvas = document.createElement('canvas')
  canvas.width = 256
  canvas.height = 94
  const context = canvas.getContext('2d', {alpha:false})
  if (!context) return () => {}
  context.filter = 'blur(1.3px)'
  context.drawImage(source, 0, 0, canvas.width, canvas.height)
  // Невидимый холст браузер не рисует, поэтому он почти прозрачен и живёт долю секунды.
  Object.assign(canvas.style, { position:'fixed', inset:'0', opacity:'.01', pointerEvents:'none' })
  document.body.append(canvas)
  const timer = setTimeout(() => canvas.remove(), 400)
  return () => { clearTimeout(timer); canvas.remove() }
}
