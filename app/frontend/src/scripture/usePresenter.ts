import { uiText } from '../i18n.ts'
import { verseMaterial } from './VerseNavigator'
import { useEffect, useRef, useState } from 'react'
import { api, json, sendCommand } from '../transport/http'
import { useFeed } from '../transport/useFeed'
import type { Verse, State } from '../protocol'

type Bridge = { port: number; version: string; template: 'missing' | 'invalid' | 'ready'; active: boolean }
const portKey = 'efir-propresenter-port'

export function usePresenter() {
  const [destination, setDestination] = useState<'efir' | 'propresenter'>(() =>
    new URLSearchParams(location.search).has('port') ? 'propresenter' : 'efir')
  const {snapshot, connected, accept} = useFeed<State>('/ws')
  const [port, setPort] = useState(() => new URLSearchParams(location.search).get('port') ?? localStorage.getItem(portKey) ?? '')
  const [bridge, setBridge] = useState<Bridge | null>(null)
  const [busy, setBusy] = useState(false)
  const [active, setActive] = useState<Verse | null>(null)
  const [notice, setNotice] = useState<{ text: string; error?: boolean } | null>(null)
  const pending = useRef(false)
  const configured = bridge && bridge.port === Number(port) ? bridge : null
  const validPort = /^\d{1,5}$/.test(port) && Number(port) >= 1 && Number(port) <= 65535

  async function run(action: () => Promise<void>) {
    if (pending.current) return
    pending.current = true
    setBusy(true)
    setNotice(null)
    try { await action() }
    catch (error) { setNotice({ text: (error as Error).message, error: true }) }
    finally { pending.current = false; setBusy(false) }
  }

  function check() {
    if (port && !validPort) return
    return run(async () => {
      setBridge(null)
      const result = await api<Bridge>('/api/propresenter' + (validPort ? '?port=' + Number(port) : ''))
      if (!result.active || bridge?.port !== result.port) setActive(null)
      setBridge(result)
      setPort(String(result.port))
      localStorage.setItem(portKey, String(result.port))
    })
  }

  useEffect(() => { if (destination === 'propresenter') void check(); else setNotice(null) }, [destination])

  function send(verse: Verse | null) {
    if (destination === 'efir') {
      if (!connected || !snapshot) return
      return run(async () => {
        accept(await sendCommand(snapshot, verse ? {action:'overlay', targets:'program', material: verseMaterial(verse) } : {action:'dismiss',targets:'program'}))
        setNotice({text:verse ? (snapshot.armed ? uiText("Стих на включённых выходах «Эфира».") : uiText("Стих в предпросмотре «Эфира».")) : uiText("Стих снят.")})
      })
    }
    if (!configured || (verse && configured.template !== 'ready')) return
    return run(async () => {
      const target = { port: configured.port }
      await api('/api/propresenter/' + (verse ? 'show' : 'hide'), json(verse ? { ...target, verse: {
        reference: verse.reference, text: verse.text,
      } } : target))
      setBridge({ ...configured, active: Boolean(verse) })
      setActive(verse)
      setNotice({ text: verse ? `${verse.reference}${uiText(" отправлен в ProPresenter")}` : uiText("Слой Писания скрыт") })
    })
  }

  const internal = destination === 'efir'
  const overlay = snapshot?.program.overlay
  const current = internal ? (overlay?.kind === 'scripture' ? overlay : null) : configured?.active ? active : null
  return { port, setPort, validPort, configured, current,
    showing:internal ? Boolean(snapshot?.program.overlay) : configured?.active, ready:internal ? connected && Boolean(snapshot) : configured?.template === 'ready',
    destination,setDestination,busy,notice,check,send }
}
