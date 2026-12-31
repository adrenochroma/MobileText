import React, { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Node as TiptapNode, mergeAttributes } from '@tiptap/core'
import type { Editor } from '@tiptap/core'
import { NodeViewWrapper, ReactNodeViewRenderer } from '@tiptap/react'
import { RefreshCw, Trash2 } from 'lucide-react'

export type SummaryLeaderStyle = 'dots' | 'dashed' | 'solid' | 'none'

export type SummaryItem = {
  text: string
  level: number // 0 = seção primária, 1 = subseção, 2 = sub-subseção
  page: number
  pos: number
}

const POST_TEXTUAL_TITLES = [
  'REFERÊNCIAS',
  'REFERENCIAS',
  'APÊNDICE',
  'APENDICE',
  'APÊNDICES',
  'APENDICES',
  'ANEXO',
  'ANEXOS',
  'GLOSSÁRIO',
  'GLOSSARIO',
  'ÍNDICE',
  'INDICE',
]

const EXCLUDED_TITLES = ['SUMÁRIO', 'SUMARIO', 'RESUMO', 'ABSTRACT', 'LISTA DE FIGURAS', 'LISTA DE TABELAS']

function normalizeHeading(text: string): string {
  return text.trim().toUpperCase().replace(/\s+/g, ' ')
}

function isPostTextualHeading(text: string): boolean {
  const norm = normalizeHeading(text)
  return POST_TEXTUAL_TITLES.some((kw) => norm === kw || norm.startsWith(`${kw} `))
}

function isExcludedHeading(text: string): boolean {
  const norm = normalizeHeading(text)
  return EXCLUDED_TITLES.includes(norm)
}

/**
 * Calcula a página real (1-indexed) de um nó do ProseMirror medindo a posição DOM
 * em relação às quebras de página renderizadas pelo PaginationPlus.
 */
function getPageNumberForPos(editor: Editor, pos: number): number {
  try {
    const view = editor.view
    const domNode = view.nodeDOM(pos) as HTMLElement | null
    let targetEl: HTMLElement | null = domNode
    if (!targetEl) {
      const domAt = view.domAtPos(Math.min(pos + 1, editor.state.doc.content.size))
      targetEl =
        domAt.node instanceof HTMLElement
          ? domAt.node
          : domAt.node.parentElement
    }
    if (!targetEl) return 1

    const targetRect = targetEl.getBoundingClientRect()
    const editorDom = view.dom
    const gaps = Array.from(editorDom.querySelectorAll('.rm-pagination-gap')) as HTMLElement[]

    let page = 1
    for (const gap of gaps) {
      const style = window.getComputedStyle(gap)
      if (style.display === 'none' || style.visibility === 'hidden') continue
      const gRect = gap.getBoundingClientRect()
      if (gRect.height <= 0) continue
      // Se a quebra de página está acima do título, este título pertence a uma página posterior
      if (gRect.top + gRect.height / 2 < targetRect.top + 2) {
        page += 1
      }
    }
    return page
  } catch {
    return 1
  }
}

/**
 * Extrai as seções elegíveis para o Sumário (NBR 6027), ignorando:
 * - Título do artigo (data-doc-title="true" ou <h1> centralizado fora dos pós-textuais)
 * - Elementos pré-textuais posicionados antes do próprio bloco de Sumário
 * - Títulos excluídos (SUMÁRIO, RESUMO, ABSTRACT)
 */
export function collectSummaryItems(editor: Editor, summaryPos?: number | null): SummaryItem[] {
  const { doc } = editor.state

  // Descobre a posição do primeiro bloco abntSummary caso não tenha sido passada
  let effectiveSummaryPos = summaryPos ?? null
  if (effectiveSummaryPos === null) {
    doc.descendants((node, pos) => {
      if (effectiveSummaryPos !== null) return false
      if (node.type.name === 'abntSummary') {
        effectiveSummaryPos = pos
        return false
      }
    })
  }

  const raw: Array<{ text: string; headingLevel: number; postTextual: boolean; pos: number }> = []

  doc.descendants((node, pos) => {
    if (node.type.name !== 'heading') return
    const text = node.textContent.trim()
    if (!text) return

    // Ignora títulos excluídos (SUMÁRIO, RESUMO etc.)
    if (isExcludedHeading(text)) return

    // Ignora explicitamente o Título do Artigo
    if (node.attrs.isDocTitle) return

    const level = Number(node.attrs.level) || 1
    const align = String(node.attrs.textAlign || '')
    const postTextual = isPostTextualHeading(text)

    // Ignora qualquer <h1> antes do Sumário (título do documento / pré-textual)
    if (level === 1 && !postTextual && effectiveSummaryPos !== null && pos < effectiveSummaryPos) return

    // Ignora <h1> centralizado que representa o título do documento (exceto REFERÊNCIAS, ANEXO etc.)
    if (level === 1 && align === 'center' && !postTextual) return

    raw.push({ text, headingLevel: level, postTextual, pos })
  })

  if (!raw.length) return []

  // Normaliza a hierarquia: se o menor nível das seções for H2 (Seção Primária),
  // H2 vira nível 0 (negrito, sem recuo) e H3 vira nível 1 (subseção)
  const numberedLevels = raw.filter((r) => !r.postTextual).map((r) => r.headingLevel)
  const baseLevel = numberedLevels.length ? Math.min(...numberedLevels) : Math.min(...raw.map((r) => r.headingLevel))

  return raw.map((item) => ({
    text: item.text,
    level: item.postTextual ? 0 : Math.max(0, Math.min(2, item.headingLevel - baseLevel)),
    page: getPageNumberForPos(editor, item.pos),
    pos: item.pos,
  }))
}

function itemsEqual(a: SummaryItem[], b: SummaryItem[]): boolean {
  if (a.length !== b.length) return false
  for (let i = 0; i < a.length; i++) {
    if (a[i].text !== b[i].text || a[i].level !== b[i].level || a[i].page !== b[i].page) {
      return false
    }
  }
  return true
}

const LEADER_OPTIONS: Array<{ id: SummaryLeaderStyle; label: string; preview: string }> = [
  { id: 'dots', label: 'Pontilhado', preview: '····' },
  { id: 'dashed', label: 'Tracejado', preview: '----' },
  { id: 'solid', label: 'Linha reta', preview: '────' },
  { id: 'none', label: 'Em branco', preview: '    ' },
]

function AbntSummaryView({ node, updateAttributes, deleteNode, editor, getPos }: any) {
  const leaderStyle: SummaryLeaderStyle = node.attrs.leaderStyle || 'dots'
  const items: SummaryItem[] = Array.isArray(node.attrs.items) ? node.attrs.items : []

  const [open, setOpen] = useState(false)
  const [outdated, setOutdated] = useState(false)
  const [justUpdated, setJustUpdated] = useState(false)
  const [toolbarPos, setToolbarPos] = useState<{ top: number; left: number; placement: 'above' | 'below' } | null>(null)
  const wrapRef = useRef<HTMLDivElement>(null)
  const toolbarRef = useRef<HTMLDivElement>(null)

  // Posiciona a barra flutuante em escala real (100% nítida mesmo com a folha em 44% de zoom no celular)
  useEffect(() => {
    if (!open) {
      setToolbarPos(null)
      return
    }
    const updatePos = () => {
      const el = wrapRef.current
      if (!el) return
      const rect = el.getBoundingClientRect()
      const vp = el.closest('.page-viewport') as HTMLElement | null
      const vpRect = vp ? vp.getBoundingClientRect() : { top: 64, bottom: window.innerHeight, left: 0, right: window.innerWidth }
      const spaceAbove = rect.top - vpRect.top
      const placement: 'above' | 'below' = spaceAbove < 96 && vpRect.bottom - rect.bottom > 96 ? 'below' : 'above'
      const top = placement === 'above' ? Math.max(vpRect.top + 86, rect.top - 10) : Math.min(vpRect.bottom - 12, rect.bottom + 10)
      const left = Math.max(vpRect.left + 12, Math.min(vpRect.right - 12, rect.left + rect.width / 2))
      setToolbarPos({ top: Math.round(top), left: Math.round(left), placement })
    }
    updatePos()
    const vp = wrapRef.current?.closest('.page-viewport')
    vp?.addEventListener('scroll', updatePos, { passive: true })
    window.addEventListener('resize', updatePos)
    return () => {
      vp?.removeEventListener('scroll', updatePos)
      window.removeEventListener('resize', updatePos)
    }
  }, [open, items.length])

  // Fecha a barra flutuante ao clicar fora do bloco do sumário e da barra
  useEffect(() => {
    if (!open) return
    const onOutside = (ev: PointerEvent) => {
      const target = ev.target as globalThis.Node | null
      if (!target) return
      if (wrapRef.current?.contains(target) || toolbarRef.current?.contains(target)) return
      setOpen(false)
    }
    window.addEventListener('pointerdown', onOutside)
    return () => window.removeEventListener('pointerdown', onOutside)
  }, [open])

  // Sincroniza posições e números de página reais ao abrir um modelo de exemplo (itens iniciais com pos: 0)
  useEffect(() => {
    if (!editor || editor.isDestroyed) return
    const needsInitialSync = items.some((it) => !it.pos || it.pos === 0)
    if (!needsInitialSync) return
    const timer = window.setTimeout(() => {
      if (!editor || editor.isDestroyed) return
      const pos = typeof getPos === 'function' ? getPos() : null
      const fresh = collectSummaryItems(editor, pos)
      if (fresh.length > 0) {
        updateAttributes({ items: fresh })
      }
    }, 180)
    return () => window.clearTimeout(timer)
  }, [editor]) // eslint-disable-line react-hooks/exhaustive-deps

  // Detecta automaticamente quando seções ou páginas mudaram para avisar o usuário que pode atualizar
  useEffect(() => {
    if (!editor || editor.isDestroyed) return
    let raf = 0
    const checkStale = () => {
      if (raf) window.cancelAnimationFrame(raf)
      raf = window.requestAnimationFrame(() => {
        raf = 0
        if (!editor || editor.isDestroyed) return
        const pos = typeof getPos === 'function' ? getPos() : null
        const live = collectSummaryItems(editor, pos)
        setOutdated(!itemsEqual(items, live))
      })
    }
    checkStale()
    editor.on('update', checkStale)
    return () => {
      if (raf) window.cancelAnimationFrame(raf)
      editor.off('update', checkStale)
    }
  }, [editor, items, getPos])

  const handleRefresh = (e?: React.MouseEvent) => {
    e?.stopPropagation()
    if (!editor || editor.isDestroyed) return
    const pos = typeof getPos === 'function' ? getPos() : null
    const fresh = collectSummaryItems(editor, pos)
    updateAttributes({ items: fresh })
    setOutdated(false)
    setJustUpdated(true)
    window.setTimeout(() => setJustUpdated(false), 1400)
  }

  const jumpToHeading = (item: SummaryItem, e: React.MouseEvent) => {
    e.stopPropagation()
    if (!editor || editor.isDestroyed) return
    try {
      const targetPos = Math.min(item.pos + 1, editor.state.doc.content.size)
      editor.chain().focus().setTextSelection(targetPos).scrollIntoView().run()
    } catch {
      // ignora se a posição tiver mudado antes de atualizar
    }
  }

  const leaderClass = useMemo(() => `mt-toc-leader leader-${leaderStyle}`, [leaderStyle])

  return (
    <NodeViewWrapper
      className={`mt-toc-block${open ? ' is-selected' : ''}${outdated ? ' is-outdated' : ''}`}
      contentEditable={false}
    >
      <div
        ref={wrapRef}
        className="mt-toc-inner"
        onClick={(e) => {
          e.stopPropagation()
          try {
            window.getSelection()?.removeAllRanges()
            window.MobileTextAndroid?.dismissSelectionOverlay?.()
          } catch {
            // ignora
          }
          setOpen(true)
        }}
      >
        {/* Aviso discreto de atualização pendente (oculto na impressão) */}
        {!open && outdated && (
          <button
            type="button"
            className="mt-toc-stale-badge"
            onClick={handleRefresh}
            title="Novos títulos ou páginas detectados — toque para atualizar o sumário"
          >
            <RefreshCw size={11} />
            <span>Atualizar sumário</span>
          </button>
        )}

        {/* Barra de controle flutuante em escala real (100% tocável no mobile, oculta na impressão) */}
        {open && toolbarPos && createPortal(
          <div
            ref={toolbarRef}
            className={`mt-toc-toolbar is-${toolbarPos.placement}`}
            style={{ top: `${toolbarPos.top}px`, left: `${toolbarPos.left}px` }}
            onMouseDown={(e) => e.preventDefault()}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mt-toc-toolbar-row">
              <button
                type="button"
                className={`mt-toc-btn is-primary${justUpdated ? ' is-done' : ''}`}
                onClick={handleRefresh}
              >
                <RefreshCw size={12} />
                <span>{justUpdated ? 'Atualizado ✓' : 'Atualizar sumário'}</span>
              </button>

              <button
                type="button"
                className="mt-toc-btn"
                onClick={() => setOpen(false)}
              >
                OK
              </button>

              <button
                type="button"
                className="mt-toc-btn is-danger"
                onClick={() => deleteNode()}
                title="Remover sumário"
              >
                <Trash2 size={12} />
              </button>
            </div>

            <div className="mt-toc-toolbar-row is-leaders">
              <span className="mt-toc-toolbar-label">Linha:</span>
              {LEADER_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  className={`mt-toc-btn${leaderStyle === opt.id ? ' is-active' : ''}`}
                  onClick={() => updateAttributes({ leaderStyle: opt.id })}
                  title={`Preenchimento: ${opt.label}`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>,
          document.body,
        )}

        <div className="mt-toc-heading">SUMÁRIO</div>

        {items.length > 0 ? (
          <div className="mt-toc-list">
            {items.map((item, idx) => (
              <div
                key={`${item.pos}-${idx}`}
                className={`mt-toc-row level-${item.level}`}
                onDoubleClick={(e) => jumpToHeading(item, e)}
                title="Toque para configurar o sumário · Duplo toque para ir à seção"
              >
                <span className="mt-toc-label">{item.text}</span>
                <span className={leaderClass} aria-hidden="true" />
                <span className="mt-toc-page">{item.page}</span>
              </div>
            ))}
          </div>
        ) : (
          <p className="mt-toc-empty">
            Adicione seções (Seção Primária / Subtítulo) abaixo do sumário e toque em <strong>Atualizar sumário</strong>.
          </p>
        )}
      </div>
    </NodeViewWrapper>
  )
}

export const AbntSummary = TiptapNode.create({
  name: 'abntSummary',
  group: 'block',
  atom: true,
  selectable: true,
  draggable: false,

  addAttributes() {
    return {
      leaderStyle: {
        default: 'dots',
        parseHTML: (el: HTMLElement) => (el.getAttribute('data-leader-style') as SummaryLeaderStyle) || 'dots',
        renderHTML: (attrs: { leaderStyle?: SummaryLeaderStyle }) => ({
          'data-leader-style': attrs.leaderStyle || 'dots',
        }),
      },
      items: {
        default: [],
        parseHTML: (el: HTMLElement) => {
          try {
            const raw = el.getAttribute('data-items')
            return raw ? JSON.parse(raw) : []
          } catch {
            return []
          }
        },
        renderHTML: (attrs: { items?: SummaryItem[] }) => ({
          'data-items': JSON.stringify(attrs.items || []),
        }),
      },
    }
  },

  parseHTML() {
    return [{ tag: 'div[data-abnt-summary]' }]
  },

  renderHTML({ HTMLAttributes }) {
    return ['div', mergeAttributes(HTMLAttributes, { 'data-abnt-summary': 'true', class: 'mt-toc-block' })]
  },

  addNodeView() {
    return ReactNodeViewRenderer(AbntSummaryView)
  },
})

/**
 * Insere um novo bloco Sumário (NBR 6027) ou atualiza o existente se já houver um no documento.
 */
export function insertOrUpdateSummary(editor: Editor): void {
  let foundExisting: { pos: number; attrs: Record<string, unknown> } | null = null

  editor.state.doc.descendants((node, pos) => {
    if (foundExisting !== null) return false
    if (node.type.name === 'abntSummary') {
      foundExisting = { pos, attrs: node.attrs as Record<string, unknown> }
      return false
    }
  })

  if (foundExisting !== null) {
    const existing = foundExisting as { pos: number; attrs: Record<string, unknown> }
    const freshItems = collectSummaryItems(editor, existing.pos)
    const tr = editor.state.tr.setNodeMarkup(existing.pos, undefined, {
      ...existing.attrs,
      items: freshItems,
    })
    editor.view.dispatch(tr)
    return
  }

  const insertAt = editor.state.selection.from
  const initialItems = collectSummaryItems(editor, insertAt)
  editor
    .chain()
    .focus()
    .insertContent([
      {
        type: 'abntSummary',
        attrs: {
          leaderStyle: 'dots',
          items: initialItems,
        },
      },
      { type: 'paragraph' },
    ])
    .run()

  // Recalcula páginas no próximo frame após o próprio bloco do Sumário ocupar altura na página
  window.requestAnimationFrame(() => {
    if (editor.isDestroyed) return
    let inserted: { pos: number; attrs: Record<string, unknown> } | null = null
    editor.state.doc.descendants((node, pos) => {
      if (inserted !== null) return false
      if (node.type.name === 'abntSummary') {
        inserted = { pos, attrs: node.attrs as Record<string, unknown> }
        return false
      }
    })
    if (inserted !== null) {
      const target = inserted as { pos: number; attrs: Record<string, unknown> }
      const accurateItems = collectSummaryItems(editor, target.pos)
      const tr = editor.state.tr.setNodeMarkup(target.pos, undefined, {
        ...target.attrs,
        items: accurateItems,
      })
      editor.view.dispatch(tr)
    }
  })
}
