import { uiText } from './i18n.ts'
import { ArrowLeft, ServerOff } from 'lucide-react'
import type { ReactNode } from 'react'
import { useHeaderMark } from './useHeaderMark'
import { AppMenu } from './AppMenu'
import { stageHost } from './presentation/StageMonitors'
import { Identity } from './Identity'
import './styles/console-header.css'

type Props = { connected: boolean; scripture?: boolean; children?: ReactNode; appMenu?: () => void }

export function ConsoleHeader({ connected, scripture = false, children, appMenu }: Props) {
  const header = useHeaderMark()
  const status = connected ? uiText("Сервер подключён") : uiText("Восстанавливаем связь")
  return <header className="topbar" ref={header}>
    {appMenu && !stageHost && <AppMenu onSettings={appMenu}/>}
    {scripture && <>
      <Identity/>
      <a href="/" className="return-console"><ArrowLeft size={16}/>{uiText("К пульту")}</a>
    </>}
    {children}
    <span className="server-state" title={status} data-connected={connected}>
      <span className="connection" role="status">{status}</span>
      {!connected && <><ServerOff size={17}/><span aria-hidden="true">{uiText("Нет связи")}</span></>}
    </span>
  </header>
}
