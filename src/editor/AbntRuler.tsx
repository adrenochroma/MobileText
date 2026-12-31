import React, { useRef, useState } from 'react'
import { Check, X } from 'lucide-react'

const USABLE_WIDTH_CM = 16 // A4 (21cm) - margem esq (3cm) - margem dir (2cm)
const MAX_INDENT_CM = 10
const SNAP_THRESHOLD_CM = 0.28

type SnapPoint = {
  cm: number
  label: string
  isAbnt: boolean
}

const FIRST_LINE_SNAPS: SnapPoint[] = [
  { cm: 0, label: 'Sem recuo', isAbnt: true },
  { cm: 1.25, label: 'Parágrafo ABNT', isAbnt: true },
  { cm: 2.5, label: '2,50 cm', isAbnt: false },
  { cm: 4, label: '4,00 cm', isAbnt: false },
]

const LEFT_BLOCK_SNAPS: SnapPoint[] = [
  { cm: 0, label: 'Margem normal', isAbnt: true },
  { cm: 1, label: 'Subseção', isAbnt: false },
  { cm: 1.25, label: '1,25 cm', isAbnt: false },
  { cm: 4, label: 'Citação longa ABNT', isAbnt: true },
]

const ABNT_LANDMARKS = [
  { cm: 0, short: '0' },
  { cm: 1.25, short: '1,25' },
  { cm: 4, short: '4' },
]

function formatCm(val: number): string {
  return val.toFixed(2).replace('.', ',')
}

function snapValue(rawCm: number, points: SnapPoint[]): { cm: number; matched: SnapPoint | null } {
  const clamped = Math.max(0, Math.min(MAX_INDENT_CM, rawCm))
  for (const pt of points) {
    if (Math.abs(clamped - pt.cm) <= SNAP_THRESHOLD_CM) {
      return { cm: pt.cm, matched: pt }
    }
  }
  return { cm: Number((Math.round(clamped * 20) / 20).toFixed(2)), matched: null }
}

type Props = {
  firstLineIndent: number
  leftIndent: number
  lineHeight: string
  onApplyPreset: (opts: { firstLineIndent: number; leftIndent: number; lineHeight?: string }) => void
  onChangeFirstLine: (cm: number) => void
  onChangeLeftIndent: (cm: number) => void
  onChangeLineHeight: (lh: string) => void
  onGuideChange: (cm: number | null) => void
  onClose: () => void
}

export default function AbntRuler({
  firstLineIndent,
  leftIndent,
  lineHeight,
  onApplyPreset,
  onChangeFirstLine,
  onChangeLeftIndent,
  onChangeLineHeight,
  onGuideChange,
  onClose,
}: Props) {
  const trackRef = useRef<HTMLDivElement>(null)
  const [dragging, setDragging] = useState<'first' | 'left' | null>(null)
  const [dragInfo, setDragInfo] = useState<{ cm: number; label: string; isAbnt: boolean; pct: number } | null>(null)

  const totalFirstLinePos = Math.min(USABLE_WIDTH_CM, Math.max(0, leftIndent + firstLineIndent))
  const firstPct = (totalFirstLinePos / USABLE_WIDTH_CM) * 100
  const leftPct = (Math.min(USABLE_WIDTH_CM, Math.max(0, leftIndent)) / USABLE_WIDTH_CM) * 100

  const isNoIndent = Math.abs(firstLineIndent) < 0.05 && Math.abs(leftIndent) < 0.05
  const isAbntParagraph = Math.abs(firstLineIndent - 1.25) < 0.05 && Math.abs(leftIndent) < 0.05
  const isAbntCitation = Math.abs(leftIndent - 4) < 0.05 && Math.abs(firstLineIndent) < 0.05

  const statusBadge = isAbntParagraph
    ? { text: '1,25 cm · Padrão ABNT', abnt: true }
    : isAbntCitation
    ? { text: '4,00 cm · Citação ABNT', abnt: true }
    : isNoIndent
    ? { text: '0 cm · Sem recuo (Resumo/Ref.)', abnt: true }
    : { text: `1ª: ${formatCm(firstLineIndent)} cm · Bloco: ${formatCm(leftIndent)} cm`, abnt: false }

  const startDrag = (kind: 'first' | 'left', e: React.PointerEvent) => {
    e.preventDefault()
    e.stopPropagation()
    const track = trackRef.current
    if (!track) return
    try {
      ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
    } catch {
      // ignora
    }

    setDragging(kind)

    const updateFromClientX = (clientX: number) => {
      const rect = track.getBoundingClientRect()
      const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)))
      const rawPosCm = ratio * USABLE_WIDTH_CM

      if (kind === 'first') {
        const relativeCm = rawPosCm - leftIndent
        const { cm, matched } = snapValue(relativeCm, FIRST_LINE_SNAPS)
        const absCm = Math.min(USABLE_WIDTH_CM, leftIndent + cm)
        onChangeFirstLine(cm)
        onGuideChange(absCm)
        setDragInfo({
          cm,
          label: matched ? `${formatCm(cm)} cm · ${matched.label}` : `1ª linha: ${formatCm(cm)} cm`,
          isAbnt: Boolean(matched?.isAbnt),
          pct: (absCm / USABLE_WIDTH_CM) * 100,
        })
      } else {
        const { cm, matched } = snapValue(rawPosCm, LEFT_BLOCK_SNAPS)
        onChangeLeftIndent(cm)
        onGuideChange(cm)
        setDragInfo({
          cm,
          label: matched ? `${formatCm(cm)} cm · ${matched.label}` : `Bloco: ${formatCm(cm)} cm`,
          isAbnt: Boolean(matched?.isAbnt),
          pct: (cm / USABLE_WIDTH_CM) * 100,
        })
      }
    }

    updateFromClientX(e.clientX)

    const onMove = (ev: PointerEvent) => {
      ev.preventDefault()
      updateFromClientX(ev.clientX)
    }

    const onUp = () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onUp)
      setDragging(null)
      setDragInfo(null)
      onGuideChange(null)
    }

    window.addEventListener('pointermove', onMove, { passive: false })
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onUp)
  }

  return (
    <div
      className="abnt-ruler-dock"
      role="region"
      aria-label="Régua e recuo ABNT"
      onMouseDown={(e) => e.preventDefault()}
    >
      {/* Linha 1: Predefinições ABNT de 1 toque + Espaçamento + Fechar */}
      <div className="abnt-ruler-presets">
        <button
          type="button"
          className={`ruler-chip${isNoIndent ? ' is-active' : ''}`}
          onClick={() => onApplyPreset({ firstLineIndent: 0, leftIndent: 0 })}
          title="Ideal para Resumo, Palavras-chave, Referências e Títulos"
        >
          {isNoIndent && <Check size={12} />}
          <span>0 cm · Sem recuo</span>
        </button>

        <button
          type="button"
          className={`ruler-chip is-abnt${isAbntParagraph ? ' is-active' : ''}`}
          onClick={() => onApplyPreset({ firstLineIndent: 1.25, leftIndent: 0, lineHeight: '1.5' })}
          title="Recuo padrão ABNT para parágrafos do corpo do texto"
        >
          {isAbntParagraph && <Check size={12} />}
          <span>1,25 cm · ABNT</span>
        </button>

        <button
          type="button"
          className={`ruler-chip is-abnt${isAbntCitation ? ' is-active' : ''}`}
          onClick={() => onApplyPreset({ firstLineIndent: 0, leftIndent: 4, lineHeight: '1.15' })}
          title="Recuo de 4 cm com espaçamento simples para citações longas ABNT"
        >
          {isAbntCitation && <Check size={12} />}
          <span>4 cm · Citação</span>
        </button>

        <div className="ruler-lh-group" role="group" aria-label="Espaçamento entre linhas">
          <button
            type="button"
            className={lineHeight === '1.15' || lineHeight === '1' || lineHeight === '1.0' ? 'is-active' : ''}
            onClick={() => onChangeLineHeight('1.15')}
            title="Espaçamento simples (Resumo, Referências, Citação longa)"
          >
            1,15
          </button>
          <button
            type="button"
            className={lineHeight === '1.5' ? 'is-active' : ''}
            onClick={() => onChangeLineHeight('1.5')}
            title="Espaçamento 1,5 (Corpo do texto ABNT)"
          >
            1,5
          </button>
        </div>

        <button type="button" className="ruler-close-btn" aria-label="Ocultar régua" onClick={onClose}>
          <X size={15} />
        </button>
      </div>

      {/* Linha 2: Trilha da Régua Magnética (0 a 16 cm úteis do A4) */}
      <div className="abnt-ruler-bar">
        <span className="ruler-margin-cap" title="Margem esquerda ABNT: 3 cm">3cm</span>

        <div ref={trackRef} className="abnt-ruler-track">
          {/* Balão flutuante ao arrastar */}
          {dragInfo && (
            <div
              className={`ruler-drag-tooltip${dragInfo.isAbnt ? ' is-abnt' : ''}`}
              style={{ left: `${Math.max(12, Math.min(88, dragInfo.pct))}%` }}
            >
              {dragInfo.label} {dragInfo.isAbnt ? '✓' : ''}
            </div>
          )}

          {/* Marcações de centímetros */}
          {Array.from({ length: USABLE_WIDTH_CM + 1 }, (_, cm) => (
            <div
              key={cm}
              className={`ruler-tick${cm % 2 === 0 ? ' is-major' : ''}`}
              style={{ left: `${(cm / USABLE_WIDTH_CM) * 100}%` }}
            >
              {cm % 2 === 0 && cm > 0 && cm < USABLE_WIDTH_CM && <span>{cm}</span>}
            </div>
          ))}

          {/* Pontos oficiais ABNT destacados em verde/destaque */}
          {ABNT_LANDMARKS.map((mark) => (
            <div
              key={mark.cm}
              className="ruler-abnt-landmark"
              style={{ left: `${(mark.cm / USABLE_WIDTH_CM) * 100}%` }}
              title={`Ponto padrão ABNT: ${mark.short} cm`}
            />
          ))}

          {/* Alça superior: Recuo da 1ª linha */}
          <button
            type="button"
            className={`ruler-handle handle-first${dragging === 'first' ? ' is-dragging' : ''}`}
            style={{ left: `${firstPct}%` }}
            onPointerDown={(e) => startDrag('first', e)}
            aria-label={`Recuo da primeira linha: ${formatCm(firstLineIndent)} cm`}
            title="Arraste para ajustar o recuo da 1ª linha"
          >
            <span className="handle-cap">1ª</span>
          </button>

          {/* Alça inferior: Recuo do bloco esquerdo */}
          <button
            type="button"
            className={`ruler-handle handle-left${dragging === 'left' ? ' is-dragging' : ''}`}
            style={{ left: `${leftPct}%` }}
            onPointerDown={(e) => startDrag('left', e)}
            aria-label={`Recuo esquerdo do parágrafo: ${formatCm(leftIndent)} cm`}
            title="Arraste para ajustar o recuo de todo o parágrafo"
          >
            <span className="handle-cap">B</span>
          </button>
        </div>

        <span className="ruler-margin-cap" title="Margem direita ABNT: 2 cm">2cm</span>
      </div>

      {/* Linha 3: Legenda rápida + leitura atual ABNT */}
      <div className="abnt-ruler-status">
        <span className={`ruler-badge${statusBadge.abnt ? ' is-abnt' : ''}`}>
          {statusBadge.abnt && <Check size={11} />}
          {statusBadge.text}
        </span>
        <span className="ruler-hint">1ª = primeira linha · B = bloco · marcas verdes = ABNT</span>
      </div>
    </div>
  )
}
