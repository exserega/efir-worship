import { uiText } from '../../i18n.ts'
import { Search, X } from 'lucide-react'

export function LocalFilter({ label, value, change, returnTo }: {
  label:string; value:string; change:(value:string | undefined) => void; returnTo:string
}) {
  function close() {
    change(undefined)
    document.querySelector<HTMLButtonElement>(returnTo)?.focus({preventScroll:true})
  }
  return <div className="rail-filter">
    <label className="deck-search catalog-search">
      <Search size={13}/>
      <input type="search" autoFocus aria-label={label} placeholder={label} value={value}
        onChange={e => change(e.target.value)} onKeyDown={e => {
          if (e.key !== 'Escape') return
          e.preventDefault()
          e.stopPropagation()
          close()
        }}/>
    </label>
    <button type="button" className="icon-button" aria-label={uiText("Закрыть фильтр")} title={uiText("Сбросить и закрыть · Esc")}
      onClick={close}><X size={14}/></button>
  </div>
}
