import { Extension } from '@tiptap/core'
import type { Editor } from '@tiptap/core'
import { Plugin, PluginKey } from '@tiptap/pm/state'
import { Decoration, DecorationSet } from '@tiptap/pm/view'
import { Table } from '@tiptap/extension-table'
import { TableCell } from '@tiptap/extension-table-cell'
import { TableHeader } from '@tiptap/extension-table-header'

const PX_PER_CM = 37.7952755906

function parseCssLengthToCm(raw: string | null | undefined): number | null {
  if (!raw) return null
  const trimmed = raw.trim().toLowerCase()
  if (!trimmed) return null
  if (trimmed === '0' || trimmed === '0px' || trimmed === '0cm' || trimmed === '0mm') return 0
  const cmMatch = trimmed.match(/^(-?\d+(?:\.\d+)?)cm$/)
  if (cmMatch) return Number(parseFloat(cmMatch[1]).toFixed(2))
  const mmMatch = trimmed.match(/^(-?\d+(?:\.\d+)?)mm$/)
  if (mmMatch) return Number((parseFloat(mmMatch[1]) / 10).toFixed(2))
  const pxMatch = trimmed.match(/^(-?\d+(?:\.\d+)?)px$/)
  if (pxMatch) return Number((parseFloat(pxMatch[1]) / PX_PER_CM).toFixed(2))
  return null
}

/**
 * Persiste recuo de 1ª linha, recuo esquerdo (bloco) e espaçamento entre linhas
 * diretamente no esquema do parágrafo Tiptap (evita que Resumo/Referências/Sumário
 * percam formatação ABNT e habilita a Régua e presets de recuo).
 */
export const AbntParagraphFormat = Extension.create({
  name: 'abntParagraphFormat',

  addGlobalAttributes() {
    return [
      {
        types: ['heading'],
        attributes: {
          isDocTitle: {
            default: false,
            parseHTML: (element: HTMLElement) => element.getAttribute('data-doc-title') === 'true',
            renderHTML: (attrs: { isDocTitle?: boolean }) =>
              attrs.isDocTitle ? { 'data-doc-title': 'true' } : {},
          },
        },
      },
      {
        types: ['paragraph'],
        attributes: {
          firstLineIndent: {
            default: null,
            parseHTML: (element: HTMLElement) => {
              const attr = element.getAttribute('data-first-line-indent')
              if (attr !== null && attr !== '') {
                const n = parseFloat(attr)
                if (Number.isFinite(n)) return Number(n.toFixed(2))
              }
              return parseCssLengthToCm(element.style.textIndent)
            },
            renderHTML: (attrs: { firstLineIndent?: number | null }) => {
              if (attrs.firstLineIndent === null || attrs.firstLineIndent === undefined) return {}
              const val = Math.max(0, Math.min(10, Number(attrs.firstLineIndent)))
              return {
                'data-first-line-indent': String(val),
                style: `text-indent: ${val}cm`,
              }
            },
          },
          leftIndent: {
            default: null,
            parseHTML: (element: HTMLElement) => {
              const attr = element.getAttribute('data-left-indent')
              if (attr !== null && attr !== '') {
                const n = parseFloat(attr)
                if (Number.isFinite(n)) return Number(n.toFixed(2))
              }
              return parseCssLengthToCm(element.style.marginLeft)
            },
            renderHTML: (attrs: { leftIndent?: number | null }) => {
              if (attrs.leftIndent === null || attrs.leftIndent === undefined) return {}
              const val = Math.max(0, Math.min(10, Number(attrs.leftIndent)))
              return {
                'data-left-indent': String(val),
                style: `margin-left: ${val}cm`,
              }
            },
          },
          lineHeight: {
            default: null,
            parseHTML: (element: HTMLElement) => {
              const attr = element.getAttribute('data-line-height')
              if (attr) return attr
              return element.style.lineHeight || null
            },
            renderHTML: (attrs: { lineHeight?: string | null }) => {
              if (!attrs.lineHeight) return {}
              return {
                'data-line-height': String(attrs.lineHeight),
                style: `line-height: ${attrs.lineHeight}`,
              }
            },
          },
        },
      },
    ]
  },
})

/**
 * Tabela ABNT com largura controlada (35%–100% da área útil da folha A4)
 * e alinhamento horizontal persistidos no documento.
 */
export const AbntTable = Table.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      tableWidth: {
        default: 100,
        parseHTML: (element: HTMLElement) => {
          const raw = element.getAttribute('data-table-width')
          if (raw) {
            const parsed = parseFloat(raw)
            if (Number.isFinite(parsed)) return Math.max(35, Math.min(100, Math.round(parsed)))
          }
          return 100
        },
        renderHTML: (attrs: { tableWidth?: number }) => {
          const w = Math.max(35, Math.min(100, Math.round(Number(attrs.tableWidth) || 100)))
          return {
            'data-table-width': String(w),
            style: `--mt-table-width: ${w}%; width: ${w}%`,
          }
        },
      },
      tableAlign: {
        default: 'center',
        parseHTML: (element: HTMLElement) => {
          const raw = element.getAttribute('data-table-align')
          if (raw === 'left' || raw === 'center' || raw === 'right') return raw
          return 'center'
        },
        renderHTML: (attrs: { tableAlign?: 'left' | 'center' | 'right' }) => {
          const align = attrs.tableAlign || 'center'
          const margin =
            align === 'left'
              ? 'margin-left: 0; margin-right: auto'
              : align === 'right'
              ? 'margin-left: auto; margin-right: 0'
              : 'margin-left: auto; margin-right: auto'
          return {
            'data-table-align': align,
            style: margin,
          }
        },
      },
    }
  },
})

const cellExtraAttributes = {
  backgroundColor: {
    default: null,
    parseHTML: (el: HTMLElement) => el.style.backgroundColor || null,
    renderHTML: (attrs: { backgroundColor?: string | null }) =>
      attrs.backgroundColor ? { style: `background-color: ${attrs.backgroundColor}` } : {},
  },
  colWidthPct: {
    default: null,
    parseHTML: (el: HTMLElement) => {
      const raw = el.getAttribute('data-col-width')
      if (raw) {
        const n = parseFloat(raw)
        if (Number.isFinite(n) && n > 0) return Number(n.toFixed(2))
      }
      return null
    },
    renderHTML: (attrs: { colWidthPct?: number | null }) => {
      if (!attrs.colWidthPct || !Number.isFinite(Number(attrs.colWidthPct))) return {}
      const pct = Math.max(8, Math.min(85, Number(attrs.colWidthPct)))
      return {
        'data-col-width': String(pct),
        style: `width: ${pct}%`,
      }
    },
  },
}

export const AbntTableCell = TableCell.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      ...cellExtraAttributes,
    }
  },
})

export const AbntTableHeader = TableHeader.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      ...cellExtraAttributes,
    }
  },
})

/**
 * Encontra o nó e a posição ProseMirror da tabela onde o cursor/seleção está.
 */
export function findActiveTable(editor: Editor): {
  pos: number
  node: ReturnType<Editor['state']['doc']['nodeAt']>
  tableWidth: number
  tableAlign: 'left' | 'center' | 'right'
  colIndex: number
  colCount: number
} | null {
  const { $from } = editor.state.selection
  let tableDepth = -1
  let cellDepth = -1
  for (let d = $from.depth; d > 0; d--) {
    const name = $from.node(d).type.name
    if (cellDepth === -1 && (name === 'tableCell' || name === 'tableHeader')) {
      cellDepth = d
    }
    if (name === 'table') {
      tableDepth = d
      break
    }
  }
  if (tableDepth === -1) return null

  const tablePos = $from.before(tableDepth)
  const tableNode = $from.node(tableDepth)
  const firstRow = tableNode.childCount > 0 ? tableNode.child(0) : null
  const colCount = firstRow ? firstRow.childCount : 1
  const colIndex = cellDepth !== -1 ? $from.index(cellDepth - 1) : 0

  return {
    pos: tablePos,
    node: tableNode,
    tableWidth: Number(tableNode.attrs.tableWidth) || 100,
    tableAlign: (tableNode.attrs.tableAlign as 'left' | 'center' | 'right') || 'center',
    colIndex,
    colCount,
  }
}

/**
 * Atualiza atributos da tabela ativa (largura % ou alinhamento) sem perder o foco/seleção.
 */
export function updateActiveTableAttrs(
  editor: Editor,
  patch: Partial<{ tableWidth: number; tableAlign: 'left' | 'center' | 'right' }>,
): boolean {
  const active = findActiveTable(editor)
  if (!active || !active.node) return false
  const nextAttrs = { ...active.node.attrs, ...patch }
  const tr = editor.state.tr.setNodeMarkup(active.pos, undefined, nextAttrs)
  editor.view.dispatch(tr)
  return true
}

/**
 * Incrementa/decrementa a largura percentual da tabela ativa de forma atômica (35%–100%).
 */
export function adjustActiveTableWidth(editor: Editor, deltaPct: number): boolean {
  const active = findActiveTable(editor)
  if (!active || !active.node) return false
  const nextWidth = Math.max(35, Math.min(100, Math.round(active.tableWidth + deltaPct)))
  if (nextWidth === active.tableWidth) return false
  const tr = editor.state.tr.setNodeMarkup(active.pos, undefined, {
    ...active.node.attrs,
    tableWidth: nextWidth,
  })
  editor.view.dispatch(tr)
  return true
}

/**
 * Aumenta ou reduz a largura percentual da coluna ativa redistribuindo com a coluna vizinha,
 * garantindo que a soma permaneça sempre 100% da tabela (nunca vaza da folha A4).
 */
export function adjustActiveColumnWidth(editor: Editor, deltaPct: number): boolean {
  const active = findActiveTable(editor)
  if (!active || !active.node || active.colCount < 2) return false

  const tableNode = active.node
  const firstRow = tableNode.child(0)
  const colCount = firstRow.childCount
  if (colCount < 2) return false

  const colIdx = Math.max(0, Math.min(colCount - 1, active.colIndex))
  const neighborIdx = colIdx < colCount - 1 ? colIdx + 1 : colIdx - 1

  // Lê larguras atuais da primeira linha (ou divide igualmente)
  const widths: number[] = []
  const equal = 100 / colCount
  for (let c = 0; c < colCount; c++) {
    const raw = Number(firstRow.child(c).attrs.colWidthPct)
    widths.push(Number.isFinite(raw) && raw > 0 ? raw : equal)
  }
  const sum = widths.reduce((a, b) => a + b, 0) || 100
  const normalized = widths.map((w) => (w / sum) * 100)

  const minCol = Math.max(10, Math.min(18, Math.floor(80 / colCount)))
  const currentW = normalized[colIdx]
  const neighborW = normalized[neighborIdx]
  const maxGrow = neighborW - minCol
  const maxShrink = currentW - minCol

  const applied = deltaPct > 0 ? Math.min(deltaPct, maxGrow) : -Math.min(-deltaPct, maxShrink)
  if (Math.abs(applied) < 0.5) return false

  normalized[colIdx] = Number((currentW + applied).toFixed(2))
  normalized[neighborIdx] = Number((neighborW - applied).toFixed(2))

  // Aplica a mesma largura percentual em todas as linhas da tabela
  const { tr } = editor.state
  let rowOffset = active.pos + 1
  for (let r = 0; r < tableNode.childCount; r++) {
    const row = tableNode.child(r)
    let cellOffset = rowOffset + 1
    for (let c = 0; c < row.childCount; c++) {
      const cell = row.child(c)
      if (c < normalized.length) {
        tr.setNodeMarkup(cellOffset, undefined, {
          ...cell.attrs,
          colWidthPct: normalized[c],
        })
      }
      cellOffset += cell.nodeSize
    }
    rowOffset += row.nodeSize
  }

  editor.view.dispatch(tr)
  return true
}

export const savedSelectionKey = new PluginKey<DecorationSet>('savedSelectionHighlight')

/**
 * Mantém um destaque visual discreto em CSS no trecho selecionado enquanto um menu/dropdown
 * do app está aberto — permitindo dispensar o popup/alças nativas do Android sem perder
 * visualmente qual texto será formatado.
 */
export const SavedSelectionHighlight = Extension.create({
  name: 'savedSelectionHighlight',

  addProseMirrorPlugins() {
    return [
      new Plugin<DecorationSet>({
        key: savedSelectionKey,
        state: {
          init: () => DecorationSet.empty,
          apply(tr, old) {
            const meta = tr.getMeta(savedSelectionKey) as { from: number; to: number } | null | undefined
            if (meta === null) return DecorationSet.empty
            if (meta && meta.to > meta.from) {
              const max = tr.doc.content.size
              const from = Math.max(0, Math.min(max, meta.from))
              const to = Math.max(from, Math.min(max, meta.to))
              if (to > from) {
                return DecorationSet.create(tr.doc, [
                  Decoration.inline(from, to, { class: 'mt-saved-selection' }),
                ])
              }
              return DecorationSet.empty
            }
            if (tr.docChanged) return old.map(tr.mapping, tr.doc)
            return old
          },
        },
        props: {
          decorations(state) {
            return savedSelectionKey.getState(state) ?? DecorationSet.empty
          },
        },
      }),
    ]
  },
})

export function setSavedSelectionHighlight(editor: Editor | null, range: { from: number; to: number } | null): void {
  if (!editor || editor.isDestroyed) return
  editor.view.dispatch(editor.state.tr.setMeta(savedSelectionKey, range))
}

/**
 * Reseta as larguras de todas as colunas da tabela ativa para distribuição igualitária.
 */
export function resetActiveTableColumns(editor: Editor): boolean {
  const active = findActiveTable(editor)
  if (!active || !active.node) return false
  const tableNode = active.node
  const { tr } = editor.state
  let rowOffset = active.pos + 1
  for (let r = 0; r < tableNode.childCount; r++) {
    const row = tableNode.child(r)
    let cellOffset = rowOffset + 1
    for (let c = 0; c < row.childCount; c++) {
      const cell = row.child(c)
      tr.setNodeMarkup(cellOffset, undefined, {
        ...cell.attrs,
        colWidthPct: null,
      })
      cellOffset += cell.nodeSize
    }
    rowOffset += row.nodeSize
  }
  editor.view.dispatch(tr)
  return true
}
