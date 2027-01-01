import { uiText } from './i18n.ts'
export function Identity() {
  return <h1 className="identity">
    <img src="/assets/ether.png" alt={uiText("Эфир")} width="1254" height="1254" />
  </h1>
}

export function StartingConsole() {
  return <main className="starting">
    <Identity />
    <p role="status">{uiText("Подключаем пульт к локальному серверу…")}</p>
  </main>
}
