import test from 'node:test'
import assert from 'node:assert/strict'
import { createRequire, registerHooks } from 'node:module'
import { foundSlide } from '../frontend/src/presentation/find/foundSlide.ts'

registerHooks({resolve(name,context,next) {
  const local = context.parentURL?.includes('/frontend/src/') && name.startsWith('.')
  return next(local && !name.endsWith('.ts') ? name+'.ts' : name,context)
}})
const require = createRequire(new URL('../frontend/package.json',import.meta.url))
const { act, createElement, useState } = require('react')
const { createRoot } = require('react-dom/client')
const { useSongHistory } = await import('../frontend/src/presentation/useSongHistory.ts')
const { useFeed } = await import('../frontend/src/transport/useFeed.ts')

globalThis.IS_REACT_ACT_ENVIRONMENT = true
globalThis.window = globalThis
globalThis.HTMLIFrameElement = class {}
globalThis.document = {
  nodeType:9, addEventListener(){}, defaultView:window, activeElement:null,
  documentElement:{style:{setProperty(){}}},
}
globalThis.location = {protocol:'http:', host:'test'}
let socket
globalThis.WebSocket = class {
  constructor() { socket = this }
  close() {}
}

function state(id,revision) {
  return {epoch:'desk',title:id,revision,
    library:{plan_id:'plan',presentation_id:id,item_id:null,items:[],presentations:[{id:'a'},{id:'b'}]},
    plan:['Tin sundial','Pocket compass','A round tower made of paper'].map((text,i)=>({id:id+i,text}))}
}

for (const order of ['message, render, answer','message, answer, render','answer, render, message']) {
  for (const kind of ['line','title','rail']) test(kind+' · '+order,async t=>{
    const root = createRoot({nodeType:1,tagName:'DIV',ownerDocument:document,addEventListener(){}})
    t.after(async()=>{ await act(()=>root.unmount()) })
    let open, answer, slide, mode
    function Desk() {
      const {snapshot,accept} = useFeed('/ws')
      const [selected,select] = useState('')
      const [overlay,setOverlay] = useState(null)
      const [monitor,setMonitor] = useState('program')
      function command(_,applied) {
        answer = next => {
          accept(next)
          applied(undefined,next)
        }
      }
      slide = snapshot?.plan.find(s=>s.id === selected) ?? snapshot?.plan[0]
      mode = monitor
      const history = useSongHistory(snapshot,true,command,{slide:slide?.id,overlay,monitor},select,setOverlay,setMonitor)
      open = () => history.libraryCommand({kind:'open_presentation',presentation_id:'b'},false,next=>{
        if (kind === 'rail') return
        setMonitor('draft')
        const hit = {kind:'song',sample:kind === 'line' ? 'round tower' : ''}
        const found = foundSlide(next.plan,hit,hit.sample || 'b')
        return found
      })
      return null
    }
    const send = data => socket.onmessage({data:JSON.stringify(data)})
    await act(()=>root.render(createElement(Desk)))
    await act(()=>send(state('a',1)))
    open()
    const next = state('b',2)
    if (order === 'message, render, answer') {
      await act(()=>send(next))
      await act(()=>answer(next))
    } else if (order === 'message, answer, render') {
      await act(()=>{ send(next); answer(next) })
    } else {
      await act(()=>answer(next))
      await act(()=>send(next))
    }
    assert.equal(slide.id,kind === 'line' ? 'b2' : 'b0')
    assert.equal(mode,kind === 'rail' ? 'program' : 'draft')
  })
}
