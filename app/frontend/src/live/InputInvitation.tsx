import { uiText } from '../i18n.ts'
import { forwardRef, useState } from 'react'
import { QRCodeSVG } from 'qrcode.react'

/** QR-приглашение телефона: код, копирование ссылки и помощь, если страница не открывается. */
export const InputInvitation = forwardRef<HTMLDivElement, {
  url: string; certificate?: string; fail: (message: string) => void
}>(function InputInvitation({ url, certificate, fail }, ref) {
  const [copied, setCopied] = useState(false)
  return <div className="live-qr" ref={ref}>
    <QRCodeSVG value={url} size={208} marginSize={4} title={uiText("Подключить телефон")}/>
    <div><strong>{uiText("Отсканируйте код камерой телефона")}</strong>
      <p>{uiText("Откройте ссылку, нажмите «Включить камеру», затем «Передать оператору». Подтвердите подключение на ПК.")}</p>
      <p>{uiText("Код действует 3 минуты и подходит для одного подключения.")}</p>
      <button type="button" onClick={async () => {
        try {
          await navigator.clipboard.writeText(url)
          setCopied(true)
          fail('')
        } catch { fail(uiText("Не удалось скопировать ссылку. Отсканируйте код камерой телефона.")) }
      }}>{copied ? uiText("Ссылка скопирована") : uiText("Скопировать ссылку")}</button>
      <details><summary>{uiText("Страница не открывается?")}</summary>
        <p>{uiText("Если камера не сканирует QR, откройте одноразовую ссылку на телефоне и выберите «Проверить без камеры». Ссылку может использовать тот, кто её получил.")}</p>
        <p>{uiText("Подключите ПК к роутеру по кабелю или Wi-Fi. Если интернет раздаёт другой телефон, адрес ПК может быть недоступен. Для смены адреса отключите вход и выберите другую сеть.")}</p>
        {certificate && <p>{uiText("При предупреждении о безопасности нужен доверенный сертификат на телефоне. Файл на ПК")}<br/>{certificate}</p>}
      </details>
    </div>
  </div>
})
