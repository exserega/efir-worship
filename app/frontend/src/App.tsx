import { DisplayViewer } from './display/DisplayViewer'
import { PresentationConsole } from './presentation/PresentationConsole'
import { surfaces } from './protocol'
import { DisplayBoundary } from './recovery/DisplayBoundary'
import { ConsoleBoundary } from './recovery/PanelBoundary'
import { ScriptureConsole } from './scripture/ScriptureConsole'
import { ScriptureAssistant } from './scripture/ScriptureAssistant'

export function App() {
  const surface = [...surfaces, 'scripture' as const].find((name) => location.pathname === '/display/' + name)
  if (surface) return <DisplayBoundary surface={surface}><DisplayViewer surface={surface}/></DisplayBoundary>
  return <ConsoleBoundary>
    {location.pathname === '/scripture/assistant' ? <ScriptureAssistant />
      : location.pathname === '/scripture' ? <ScriptureConsole /> : <PresentationConsole />}
  </ConsoleBoundary>
}
