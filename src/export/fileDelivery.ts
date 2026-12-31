export type DeliveryAction = 'save' | 'share'

export type DeliveryResult = {
  ok: boolean
  cancelled?: boolean
  message: string
}

type PendingResolver = (result: DeliveryResult) => void

const pendingNativeCallbacks = new Map<string, PendingResolver>()

function ensureNativeCallbackBridge() {
  const win = window as unknown as {
    __mobileTextExportResult?: (callbackId: string, ok: boolean, message: string) => void
  }
  if (!win.__mobileTextExportResult) {
    win.__mobileTextExportResult = (callbackId: string, ok: boolean, message: string) => {
      const resolver = pendingNativeCallbacks.get(callbackId)
      if (!resolver) return
      pendingNativeCallbacks.delete(callbackId)
      const cancelled = !ok && message === 'cancelled'
      resolver({
        ok,
        cancelled,
        message: cancelled
          ? 'Exportação cancelada.'
          : ok
          ? message || 'Concluído!'
          : message || 'Não foi possível concluir a exportação.',
      })
    }
  }
}

export function bytesToBase64(bytes: Uint8Array): string {
  const chunkSize = 0x8000
  const chunks: string[] = []
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, Math.min(i + chunkSize, bytes.length))
    let str = ''
    for (let j = 0; j < slice.length; j++) {
      str += String.fromCharCode(slice[j])
    }
    chunks.push(str)
  }
  return btoa(chunks.join(''))
}

export function isAndroidNativeExport(): boolean {
  try {
    return Boolean(window.MobileTextAndroid?.isNativeExportAvailable?.())
  } catch {
    return false
  }
}

export function canShareFilesOnCurrentDevice(): boolean {
  if (isAndroidNativeExport()) return true
  try {
    if (typeof navigator === 'undefined' || typeof navigator.share !== 'function') return false
    if (typeof navigator.canShare !== 'function') return true
    const probe = new File(['x'], 'probe.pdf', { type: 'application/pdf' })
    return navigator.canShare({ files: [probe] })
  } catch {
    return false
  }
}

function triggerBrowserDownload(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = fileName
  link.rel = 'noopener'
  document.body.appendChild(link)
  link.click()
  window.setTimeout(() => {
    document.body.removeChild(link)
    URL.revokeObjectURL(url)
  }, 1500)
}

function invokeNativeExport(
  action: DeliveryAction,
  bytes: Uint8Array,
  fileName: string,
  mimeType: string,
): Promise<DeliveryResult> {
  ensureNativeCallbackBridge()
  const callbackId = `exp_${Date.now()}_${Math.random().toString(16).slice(2)}`
  const base64 = bytesToBase64(bytes)

  return new Promise<DeliveryResult>((resolve) => {
    const timer = window.setTimeout(() => {
      if (pendingNativeCallbacks.has(callbackId)) {
        pendingNativeCallbacks.delete(callbackId)
        resolve({ ok: true, message: action === 'share' ? 'Menu de compartilhamento aberto.' : 'Operação enviada ao sistema.' })
      }
    }, 120000)

    pendingNativeCallbacks.set(callbackId, (res) => {
      window.clearTimeout(timer)
      resolve(res)
    })

    try {
      if (action === 'save') {
        window.MobileTextAndroid?.saveFile?.(base64, fileName, mimeType, callbackId)
      } else {
        window.MobileTextAndroid?.shareFile?.(base64, fileName, mimeType, callbackId)
      }
    } catch {
      window.clearTimeout(timer)
      pendingNativeCallbacks.delete(callbackId)
      resolve({ ok: false, message: 'Falha ao acionar a exportação nativa do Android.' })
    }
  })
}

/**
 * Entrega o arquivo gerado (PDF ou DOCX) no Android (via SAF / FileProvider nativo)
 * ou no navegador desktop/mobile (via showSaveFilePicker / Web Share / download).
 */
export async function deliverExportedFile(opts: {
  bytes: Uint8Array
  fileName: string
  mimeType: string
  action: DeliveryAction
}): Promise<DeliveryResult> {
  const { bytes, fileName, mimeType, action } = opts

  // 1) Fluxo nativo no APK Android (celular e tablet)
  if (isAndroidNativeExport()) {
    return invokeNativeExport(action, bytes, fileName, mimeType)
  }

  // Copia para ArrayBuffer limpo (compatível com BlobPart estrito do TS 5.7+)
  const arrayBuffer = new ArrayBuffer(bytes.byteLength)
  new Uint8Array(arrayBuffer).set(bytes)
  const blob = new Blob([arrayBuffer], { type: mimeType })

  // 2) Compartilhar no navegador (Web Share API com arquivos)
  if (action === 'share') {
    try {
      const file = new File([blob], fileName, { type: mimeType })
      if (typeof navigator.share === 'function' && (!navigator.canShare || navigator.canShare({ files: [file] }))) {
        await navigator.share({
          files: [file],
          title: fileName,
        })
        return { ok: true, message: 'Arquivo pronto para compartilhar.' }
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return { ok: false, cancelled: true, message: 'Compartilhamento cancelado.' }
      }
    }
    // Fallback limpo em navegadores desktop sem Web Share
    triggerBrowserDownload(blob, fileName)
    return {
      ok: true,
      message: 'Arquivo baixado neste dispositivo (seu navegador não suporta compartilhamento direto).',
    }
  }

  // 3) Salvar localmente no navegador (escolher pasta no Chrome/Edge PC, ou download padrão)
  const pickerWin = window as unknown as {
    showSaveFilePicker?: (options?: {
      suggestedName?: string
      types?: Array<{ description?: string; accept: Record<string, string[]> }>
    }) => Promise<{
      createWritable: () => Promise<{ write: (data: Blob) => Promise<void>; close: () => Promise<void> }>
    }>
  }

  if (typeof pickerWin.showSaveFilePicker === 'function' && window.self === window.top) {
    const startedAt = Date.now()
    try {
      const ext = fileName.toLowerCase().endsWith('.docx') ? '.docx' : '.pdf'
      const desc = ext === '.docx' ? 'Documento Word (.docx)' : 'Documento PDF (.pdf)'
      const handle = await pickerWin.showSaveFilePicker({
        suggestedName: fileName,
        types: [{ description: desc, accept: { [mimeType]: [ext] } }],
      })
      const writable = await handle.createWritable()
      await writable.write(blob)
      await writable.close()
      return { ok: true, message: `Salvo como "${fileName}".` }
    } catch (err) {
      // Só trata como cancelamento real se o usuário teve tempo de interagir com o diálogo nativo
      if (err instanceof DOMException && err.name === 'AbortError' && Date.now() - startedAt > 200) {
        return { ok: false, cancelled: true, message: 'Salvamento cancelado.' }
      }
      // Se o ambiente bloqueou/expirou o gesto do picker, cai no download padrão do navegador
    }
  }

  triggerBrowserDownload(blob, fileName)
  return { ok: true, message: `Arquivo "${fileName}" baixado!` }
}
