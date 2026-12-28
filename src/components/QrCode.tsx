import qrcode from 'qrcode-generator'

/** A QR code as one SVG path: a small square for every dark cell. */
export function QrCode({ text }: { text: string }) {
  const code = qrcode(0, 'M') // 0: as small as fits the text
  code.addData(text)
  code.make()
  const size = code.getModuleCount()
  let path = ''
  for (let row = 0; row < size; row++) {
    for (let column = 0; column < size; column++) {
      if (code.isDark(row, column)) path += `M${column} ${row}h1v1h-1z`
    }
  }
  return (
    <svg className="qr-code" viewBox={`-3 -3 ${size + 6} ${size + 6}`} role="img" aria-label="QR code to join" shapeRendering="crispEdges">
      <path d={path} fill="#0c2f38" />
    </svg>
  )
}
