/** Обычная смена слайда и стиха. Длительности выбранных эффектов хранит материал. */
export const softSlide = 320
export const softMedia = 400

const copies = '[data-copy]:not([data-entrance]), .verse-copy, .lower-third > *'

function opacity(node: Element) {
  return Number(getComputedStyle(node).opacity)
}

// Слои складываются через plus-lighter. Пока сумма долей равна единице, общий фон не темнеет.
export function appear(node: HTMLElement, duration: number) {
  node.style.opacity = ''
  node.animate([{ opacity: 0 }, { opacity: 1 }], { duration, easing: 'linear' })
}

export function vanish(node: HTMLElement, duration: number, delay = 0) {
  node.animate([{ opacity: opacity(node) }, { opacity: 0 }], { duration: duration - delay, delay, easing: 'linear', fill: 'forwards' })
}

function signature(node: Element) {
  const { x, y, width, height } = node.getBoundingClientRect()
  return [node.outerHTML, ...[x, y, width, height].map(Math.round)].join('|')
}

/** Старый текст уходит раньше, чем читается новый. Одинаковые подписи стоят на месте. */
export function swapCopies(previous: HTMLElement[], next: HTMLElement, duration: number) {
  const latest = previous.at(-1)
  const before = new Set([...latest?.querySelectorAll(copies) ?? []].map(signature))
  const entering = [...next.querySelectorAll(copies)]
  const kept = new Set(entering.map(signature).filter(value => before.has(value)))
  for (const layer of previous) for (const copy of layer.querySelectorAll(copies)) {
    if (layer === latest && kept.has(signature(copy))) continue
    copy.animate([{ opacity: opacity(copy) }, { opacity: 0 }], { duration: duration * .45, easing: 'ease-out', fill: 'forwards' })
  }
  for (const copy of entering) if (!kept.has(signature(copy))) {
    copy.animate([{ opacity: 0 }, { opacity: 0, offset: .3 }, { opacity: opacity(copy) }], duration)
  }
}

/** Ждём шрифт и первый кадр камеры, чтобы не проявить пустое место. Дольше четверти секунды показ не держим. */
export function whenDrawn(node: HTMLElement, start: () => void) {
  const deadline = performance.now() + 250
  let timer = 0
  function check() {
    const waiting = document.fonts.status === 'loading' ||
      [...node.querySelectorAll('img')].some(image => !image.complete) ||
      node.querySelector('.input-picture:not([data-signal])')
    if (waiting && performance.now() < deadline) timer = window.setTimeout(check, 16)
    else start()
  }
  check()
  return () => clearTimeout(timer)
}
