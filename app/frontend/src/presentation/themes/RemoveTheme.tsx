import { closingQuote, uiText } from '../../i18n.ts'
import { useLayoutEffect, useRef } from 'react'
import { Trash2 } from 'lucide-react'

export function RemoveTheme({ name,cancel,remove }:{ name:string; cancel:() => void; remove:() => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  useLayoutEffect(() => {
    const node = dialog.current!
    node.showModal()
    return () => node.close()
  },[])
  return <dialog ref={dialog} className="editor-leave" aria-labelledby="remove-theme"
    onCancel={e => { e.preventDefault(); e.stopPropagation(); cancel() }} onKeyDown={e => e.stopPropagation()}>
    <h2 id="remove-theme">{uiText("Удалить тему «")}{name}{closingQuote}?</h2>
    <p>{uiText("Слайды, к которым она уже применена, не изменятся. Вернуть тему после удаления нельзя.")}</p>
    <footer>
      <button type="button" className="button" autoFocus onClick={cancel}>{uiText("Оставить")}</button>
      <button type="button" className="button discard" onClick={remove}><Trash2 size={15}/>{uiText("Удалить тему")}</button>
    </footer>
  </dialog>
}
