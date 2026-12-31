export type PreparedImage = {
  bytes: Uint8Array
  mimeType: 'image/png' | 'image/jpeg'
  widthPx: number
  heightPx: number
}

function dataUrlToBytes(dataUrl: string): Uint8Array {
  const base64 = dataUrl.split(',')[1] || ''
  const binary = atob(base64)
  const out = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i)
  }
  return out
}

function loadHtmlImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    if (!src.startsWith('data:') && !src.startsWith('blob:')) {
      img.crossOrigin = 'anonymous'
    }
    img.onload = () => resolve(img)
    img.onerror = (err) => reject(err)
    img.src = src
  })
}

/**
 * Carrega uma imagem do editor (PNG, JPEG, WebP etc.), aplica o recorte configurado
 * pelo usuário (cropTop/Right/Bottom/Left em %) e devolve bytes PNG/JPEG prontos
 * para incorporação em PDF ou DOCX.
 */
export async function prepareImageForExport(attrs: Record<string, unknown>): Promise<PreparedImage | null> {
  const src = typeof attrs.src === 'string' ? attrs.src : ''
  if (!src) return null

  try {
    const img = await loadHtmlImage(src)
    const natW = img.naturalWidth || img.width || 0
    const natH = img.naturalHeight || img.height || 0
    if (natW <= 0 || natH <= 0) return null

    const cropTop = Math.max(0, Math.min(45, Number(attrs.cropTop) || 0)) / 100
    const cropRight = Math.max(0, Math.min(45, Number(attrs.cropRight) || 0)) / 100
    const cropBottom = Math.max(0, Math.min(45, Number(attrs.cropBottom) || 0)) / 100
    const cropLeft = Math.max(0, Math.min(45, Number(attrs.cropLeft) || 0)) / 100

    const sx = Math.round(natW * cropLeft)
    const sy = Math.round(natH * cropTop)
    const sw = Math.max(1, Math.round(natW * (1 - cropLeft - cropRight)))
    const sh = Math.max(1, Math.round(natH * (1 - cropTop - cropBottom)))

    const maxDim = 1500
    const scale = Math.min(1, maxDim / Math.max(sw, sh))
    const outW = Math.max(1, Math.round(sw * scale))
    const outH = Math.max(1, Math.round(sh * scale))

    const canvas = document.createElement('canvas')
    canvas.width = outW
    canvas.height = outH
    const ctx = canvas.getContext('2d')
    if (!ctx) return null

    const isPng = src.startsWith('data:image/png')
    if (!isPng) {
      ctx.fillStyle = '#ffffff'
      ctx.fillRect(0, 0, outW, outH)
    }
    ctx.drawImage(img, sx, sy, sw, sh, 0, 0, outW, outH)

    const mimeType: 'image/png' | 'image/jpeg' = isPng ? 'image/png' : 'image/jpeg'
    const encoded = isPng ? canvas.toDataURL('image/png') : canvas.toDataURL('image/jpeg', 0.9)

    return {
      bytes: dataUrlToBytes(encoded),
      mimeType,
      widthPx: outW,
      heightPx: outH,
    }
  } catch {
    return null
  }
}

export function parseImageTargetWidthPt(rawWidth: unknown, maxWidthPt: number): number {
  const fallback = Math.min(270, maxWidthPt)
  if (typeof rawWidth === 'number' && Number.isFinite(rawWidth) && rawWidth > 0) {
    return Math.min(maxWidthPt, Math.max(60, rawWidth * 0.75))
  }
  if (typeof rawWidth !== 'string') return fallback
  const trimmed = rawWidth.trim().toLowerCase()
  const pxMatch = trimmed.match(/^(\d+(?:\.\d+)?)px$/)
  if (pxMatch) {
    return Math.min(maxWidthPt, Math.max(60, parseFloat(pxMatch[1]) * 0.75))
  }
  const pctMatch = trimmed.match(/^(\d+(?:\.\d+)?)%$/)
  if (pctMatch) {
    return Math.min(maxWidthPt, Math.max(60, (parseFloat(pctMatch[1]) / 100) * maxWidthPt))
  }
  const num = parseFloat(trimmed)
  if (Number.isFinite(num) && num > 0) {
    return Math.min(maxWidthPt, Math.max(60, num * 0.75))
  }
  return fallback
}
