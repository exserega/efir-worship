export function cleanText(text: string) {
  return text.replace(/\r\n?|\u000b|\u000c|\u0085|\u2028|\u2029/g, '\n')
    .replace(/[\u0000-\u0008\u000e-\u001f\u007f\u00ad\u200b\u2060\ufeff]/g, '')
    .normalize('NFC')
}

export function cleanPaste(event: ClipboardEvent) {
  const field = event.target
  if (event.defaultPrevented || !(field instanceof HTMLElement)) return
  if (!field.isContentEditable && !field.matches('textarea:read-write, input:read-write:is([type=text], [type=search], :not([type]))')) return
  const original = event.clipboardData?.getData('text/plain')
  if (!original) return
  const text = cleanText(original)
  if (text === original) return
  event.preventDefault()
  // Нативная вставка сохраняет историю отмены и вызывает input у полей React.
  if (text) document.execCommand('insertText', false, text)
}
