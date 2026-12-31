import { useMemo, useState } from 'react'
import { CheckCircle2, Download, FileCode2, FileText, FolderDown, Loader2, Printer, Share2, X } from 'lucide-react'
import { loadAuthorsForDoc, sanitizeFileName } from '../export/types'
import { canShareFilesOnCurrentDevice, deliverExportedFile, isAndroidNativeExport, type DeliveryAction } from '../export/fileDelivery'

type ExportFormat = 'pdf' | 'docx'

type Props = {
  docId: string
  title: string
  content: Record<string, unknown>
  fontFamily: string
  onClose: () => void
  onPrintBrowser: () => void
}

const MIME_MAP: Record<ExportFormat, string> = {
  pdf: 'application/pdf',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
}

export default function ExportModal({
  docId,
  title,
  content,
  fontFamily,
  onClose,
  onPrintBrowser,
}: Props) {
  const [format, setFormat] = useState<ExportFormat>('pdf')
  const [busyAction, setBusyAction] = useState<DeliveryAction | null>(null)
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null)

  const nativeAndroid = useMemo(() => isAndroidNativeExport(), [])
  const canShare = useMemo(() => canShareFilesOnCurrentDevice(), [])
  const previewFileName = useMemo(() => sanitizeFileName(title, format), [title, format])

  const handleExport = async (action: DeliveryAction) => {
    if (busyAction) return
    setBusyAction(action)
    setFeedback(null)

    try {
      const authors = loadAuthorsForDoc(docId)
      const exportInput = {
        docId,
        title: title || 'Documento sem título',
        content,
        fontFamily,
        authors,
      }

      let bytes: Uint8Array
      if (format === 'pdf') {
        const { generateAbntPdf } = await import('../export/exportPdf')
        bytes = await generateAbntPdf(exportInput)
      } else {
        const { generateAbntDocx } = await import('../export/exportDocx')
        bytes = await generateAbntDocx(exportInput)
      }

      const result = await deliverExportedFile({
        bytes,
        fileName: previewFileName,
        mimeType: MIME_MAP[format],
        action,
      })

      if (result.ok) {
        setFeedback({ kind: 'ok', text: result.message })
      } else if (!result.cancelled) {
        setFeedback({ kind: 'error', text: result.message })
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erro inesperado ao gerar o arquivo.'
      setFeedback({ kind: 'error', text: `Não foi possível exportar: ${msg}` })
    } finally {
      setBusyAction(null)
    }
  }

  return (
    <div className="abnt-modal-backdrop" onClick={() => { if (!busyAction) onClose() }}>
      <div
        className="abnt-modal export-modal"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="export-modal-title"
      >
        <div className="abnt-modal-header">
          <div className="help-title-lockup">
            <Download size={18} />
            <strong id="export-modal-title">Exportar documento</strong>
          </div>
          <button
            type="button"
            className="plain-icon"
            aria-label="Fechar exportação"
            disabled={Boolean(busyAction)}
            onClick={onClose}
          >
            <X size={18} />
          </button>
        </div>

        <div className="export-section-label">1. Escolha o formato</div>
        <div className="export-format-grid" role="radiogroup" aria-label="Formato de exportação">
          <button
            type="button"
            role="radio"
            aria-checked={format === 'pdf'}
            className={`export-format-card${format === 'pdf' ? ' is-selected' : ''}`}
            disabled={Boolean(busyAction)}
            onClick={() => { setFormat('pdf'); setFeedback(null) }}
          >
            <div className="export-format-head">
              <FileText size={18} />
              <strong>PDF Acadêmico (.pdf)</strong>
              <span className="export-pill">Texto selecionável</span>
            </div>
            <small>
              Folha A4 no padrão ABNT (margens 3/2 cm), texto 100% copiável, sumário sincronizado e sem páginas em branco extras.
            </small>
          </button>

          <button
            type="button"
            role="radio"
            aria-checked={format === 'docx'}
            className={`export-format-card${format === 'docx' ? ' is-selected' : ''}`}
            disabled={Boolean(busyAction)}
            onClick={() => { setFormat('docx'); setFeedback(null) }}
          >
            <div className="export-format-head">
              <FileCode2 size={18} />
              <strong>Word / Docs (.docx)</strong>
              <span className="export-pill">Editável</span>
            </div>
            <small>
              Abre editável no Microsoft Word, Google Docs e LibreOffice mantendo parágrafos ABNT, sumário, citações, tabelas e imagens.
            </small>
          </button>
        </div>

        <div className="export-file-preview">
          <span>Arquivo:</span>
          <strong title={previewFileName}>{previewFileName}</strong>
        </div>

        <div className="export-section-label">2. Onde enviar</div>
        <div className="export-action-stack">
          <button
            type="button"
            className="export-action-btn is-primary"
            disabled={Boolean(busyAction)}
            onClick={() => void handleExport('save')}
          >
            {busyAction === 'save' ? <Loader2 size={17} className="mt-spin" /> : <FolderDown size={17} />}
            <div className="export-action-copy">
              <strong>{busyAction === 'save' ? `Gerando ${format.toUpperCase()}...` : 'Salvar localmente'}</strong>
              <small>
                {nativeAndroid
                  ? 'Escolher pasta no aparelho (Downloads, Documentos, Drive...)'
                  : 'Baixar ou escolher a pasta no seu computador'}
              </small>
            </div>
          </button>

          <button
            type="button"
            className="export-action-btn is-secondary"
            disabled={Boolean(busyAction)}
            onClick={() => void handleExport('share')}
          >
            {busyAction === 'share' ? <Loader2 size={17} className="mt-spin" /> : <Share2 size={17} />}
            <div className="export-action-copy">
              <strong>
                {busyAction === 'share'
                  ? `Preparando ${format.toUpperCase()}...`
                  : `Compartilhar em ${format.toUpperCase()}`}
              </strong>
              <small>
                {nativeAndroid || canShare
                  ? 'Enviar direto para WhatsApp, Google Drive, Gmail e outros apps'
                  : 'Compartilhar ou baixar arquivo pronto para envio'}
              </small>
            </div>
          </button>
        </div>

        {feedback && (
          <div className={`export-feedback is-${feedback.kind}`} role="status">
            {feedback.kind === 'ok' && <CheckCircle2 size={15} />}
            <span>{feedback.text}</span>
          </div>
        )}

        {!nativeAndroid && (
          <button
            type="button"
            className="export-print-link"
            disabled={Boolean(busyAction)}
            onClick={onPrintBrowser}
          >
            <Printer size={14} />
            <span>Imprimir direto pelo navegador (A4)</span>
          </button>
        )}
      </div>
    </div>
  )
}
