import { Languages, Radio } from 'lucide-react'

// Draw each symbol in the same 24-unit box, using the button's current color.
const symbols = {
  themes: <>
    <rect x="2" y="3" width="12" height="18" rx="1.5" fill="currentColor" fillOpacity=".16"/>
    <path d="M5 8h6m-6 4h4" strokeWidth="2"/>
    <rect x="17" y="3" width="5" height="8" rx="1" fill="currentColor"/>
    <rect x="17" y="14" width="5" height="7" rx="1" fill="currentColor" fillOpacity=".4"/>
  </>,
  search: <>
    <circle cx="10" cy="10" r="7" strokeWidth="2.2"/>
    <circle cx="10" cy="10" r="5.8" fill="currentColor" fillOpacity=".18" stroke="none"/>
    <path d="m15.4 15.4 5.3 5.3" strokeWidth="3.2"/>
  </>,
  text: <>
    <path d="M2 19 8 5l6 14M4.5 14h7M16 11c6-3 6 1 6 3v5m0-5c-9-1-7 8 0 4" strokeWidth="2"/>
  </>,
  editor: <>
    <path fill="currentColor" stroke="none" d="m4 14.2-.8 4 4-.8L18.4 6.2 15 2.8zM16 1.8l3.4 3.4.9-.9q1-1 0-2L19 .9q-1-1-2 0z"/>
    <path d="M3 21h18" strokeOpacity=".64" strokeWidth="2.5"/>
  </>,
  songs: <>
    <path d="M8 17V5l13-3v13M8 9l13-3" strokeWidth="2.2"/>
    <ellipse cx="5" cy="18" rx="3.6" ry="3" fill="currentColor" stroke="none"/>
    <ellipse cx="18" cy="15" rx="3.6" ry="3" fill="currentColor" stroke="none"/>
  </>,
  bible: <>
    <path fill="currentColor" stroke="none" d="M4 5q0-3 3-3h12v15H7q-2 0-3 1z"/>
    <path stroke="var(--toolbar-face)" d="M12 5.5v8M9 8.5h6"/>
    <path d="M5 16v2.5q0 2.5 2.5 2.5H19" strokeWidth="2"/>
  </>,
  voice: <>
    <rect x="8.2" y="1.5" width="7.6" height="12.5" rx="3.8" fill="currentColor" stroke="none"/>
    <path d="M5 10.5a7 7 0 0 0 14 0M12 18v3.5M9 21.5h6"/>
  </>,
  media: <>
    <rect x="5.5" y="3" width="16" height="14" rx="2" fill="currentColor" fillOpacity=".15"/>
    <circle cx="10" cy="7.7" r="1.65" fill="currentColor" stroke="none"/>
    <path d="m6 15 4-4 2.4 2.3L17 8.7l4 4V16H6z" fill="currentColor" stroke="none"/>
    <path d="M2 7v11a3 3 0 0 0 3 3h13" strokeOpacity=".78"/>
  </>,
  outputs: <>
    <rect x="2" y="3" width="15" height="11" rx="1.5" fill="currentColor" fillOpacity=".3"/>
    <path d="M5 18h4m-2 0v-4"/>
    <rect x="11" y="10" width="11" height="8" rx="1" fill="var(--toolbar-face)"/>
    <path d="M16.5 18v3M14 21h5"/>
  </>,
  audience: <>
    <rect x="1.5" y="4" width="21" height="13" rx="1.5" fill="currentColor" fillOpacity=".26"/>
    <path d="M7.5 20.5h9"/>
  </>,
  stage: <>
    <path d="M3 4h18v13H3z" fill="currentColor" fillOpacity=".16"/>
    <path d="M2 4h20M9 17l-2.5 4M15 17l2.5 4M7 9h10M7 12.5h6"/>
  </>,
}

type Name = keyof typeof symbols | 'translation' | 'obs'

function Glyph({ name }: { name: Name }) {
  if (name === 'translation') return <Languages/>
  if (name === 'obs') return <Radio/>
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9"
    strokeLinecap="round" strokeLinejoin="round">{symbols[name]}</svg>
}

export function ToolbarIcon({ name, status }: { name: Name; status?: string }) {
  return <span className="toolbar-symbol" aria-hidden="true">
    <Glyph name={name}/>
    {status && <small>{status}</small>}
  </span>
}
