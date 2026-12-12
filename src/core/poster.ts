import QRCode from 'qrcode'

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)

/**
 * Opens a printable A4 poster with a QR code for the shop page, for the counter, door or delivery bags.
 * Returns false when the browser blocked the new window.
 */
export async function printShopPoster(options: { name: string; url: string; logo?: string | null; hours?: string | null; accent?: string }) {
  const w = window.open('', '_blank', 'width=720,height=960')
  if (!w) return false
  const qr = await QRCode.toString(options.url, { type: 'svg', margin: 0, errorCorrectionLevel: 'M' })
  const accent = options.accent ?? '#0d9488'
  w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>${esc(options.name)} · Order online</title>
  <style>
    @page { size: A4; margin: 0 }
    * { box-sizing: border-box }
    body { margin: 0; font-family: system-ui, -apple-system, 'Segoe UI', sans-serif; color: #111 }
    .page { width: 210mm; min-height: 297mm; padding: 22mm 18mm; display: flex; flex-direction: column; align-items: center; text-align: center; gap: 8mm }
    .logo { width: 28mm; height: 28mm; object-fit: contain }
    h1 { font-size: 30pt; margin: 0; letter-spacing: -0.02em }
    .lead { font-size: 40pt; font-weight: 800; margin: 4mm 0 0; color: ${accent}; letter-spacing: -0.02em }
    .sub { font-size: 15pt; color: #555; margin: 0 }
    .qr { width: 120mm; height: 120mm; padding: 6mm; border: 2mm solid ${accent}; border-radius: 8mm }
    .qr svg { width: 100%; height: 100% }
    .steps { display: flex; gap: 8mm; font-size: 12pt; color: #333 }
    .steps b { display: block; font-size: 20pt; color: ${accent} }
    .url { font-size: 11pt; color: #666; word-break: break-all }
  </style></head><body><div class="page">
    ${options.logo ? `<img class="logo" src="${esc(options.logo)}" alt="">` : ''}
    <h1>${esc(options.name)}</h1>
    <p class="lead">Order online</p>
    <p class="sub">Skip the line${options.hours ? ` · ${esc(options.hours)}` : ''}</p>
    <div class="qr">${qr}</div>
    <div class="steps"><div><b>1</b>Scan with your phone camera</div><div><b>2</b>Pick your items</div><div><b>3</b>We'll tell you when it's ready</div></div>
    <div class="url">${esc(options.url)}</div>
  </div>
  <script>window.onload = () => setTimeout(() => print(), 300)<\/script></body></html>`)
  w.document.close()
  return true
}
