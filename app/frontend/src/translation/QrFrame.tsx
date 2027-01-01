import { uiText } from '../i18n.ts'
import { QRCodeSVG } from 'qrcode.react'
import type { CSSProperties } from 'react'
import { mediaUrl } from '../media/types'
import type { PropBlock, QrDesign } from '../props/types'
import './qr-frame.css'

export function QrFrame({ design, image }: { design: QrDesign; image?: PropBlock }) {
  const { position, vertical, size, caption, mode, darkness, url } = design
  const ready = mode === 'ready'
  const style = {
    '--qr-size': size + 'cqmin',
    '--qr-x': position / 100,
    '--qr-y': vertical / 100,
    '--qr-space': Math.max(position, 100 - position) / 100,
  } as CSSProperties
  return <div className="qr-frame" style={style}>
    {image?.asset_id && <img draggable={false} src={mediaUrl({id:image.asset_id})} alt=""
      style={{objectFit:ready ? 'contain' : image.fit, opacity:ready ? 1 : 1 - darkness / 100}}/>}
    {!ready && <>
      {caption && <div className="qr-caption" data-right={position < 50}>
        <span>{caption}</span>
      </div>}
      {url && <QRCodeSVG className="qr-code" value={url} level="M" marginSize={4} title={uiText("QR для перевода")}/>}
    </>}
  </div>
}
