import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { EditorContent, useEditor } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import { ResizableImage } from './ResizableImage'
import Underline from '@tiptap/extension-underline'
import TextAlign from '@tiptap/extension-text-align'
import Placeholder from '@tiptap/extension-placeholder'
import { TextStyle } from '@tiptap/extension-text-style'
import FontFamily from '@tiptap/extension-font-family'
import { TableRow } from '@tiptap/extension-table-row'
import { PaginationPlus } from 'tiptap-pagination-plus'
import {
  AlignCenter, AlignJustify, AlignLeft, AlignRight, Bold, BookOpen,
  HelpCircle, ImagePlus, Italic, List, ListOrdered, Plus, Quote, Redo2, Ruler,
  Strikethrough, Trash2, Underline as UnderlineIcon, Undo2, UserPlus, X,
} from 'lucide-react'
import {
  AbntParagraphFormat,
  AbntTable,
  AbntTableCell,
  AbntTableHeader,
  SavedSelectionHighlight,
  adjustActiveColumnWidth,
  adjustActiveTableWidth,
  findActiveTable,
  resetActiveTableColumns,
  setSavedSelectionHighlight,
  updateActiveTableAttrs,
} from './AbntExtensions'
import AbntRuler from './AbntRuler'
import { AbntSummary, insertOrUpdateSummary } from './AbntSummary'
import HelpModal from './HelpModal'
import type { DocumentTemplate } from '../data/templates'

const A4_WIDTH = 794
const A4_HEIGHT = 1123
const A4_MARGIN_LEFT = 113
const A4_MARGIN_RIGHT = 76
const A4_USABLE_WIDTH = A4_WIDTH - A4_MARGIN_LEFT - A4_MARGIN_RIGHT // 605px (~16cm)
const PX_PER_CM = 37.7952755906
const MIN_ZOOM = 0.32
const MAX_ZOOM = 1.85

// Extensão leve para permitir tamanho de fonte (pt) em trechos selecionados
const FontSize = TextStyle.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      fontSize: {
        default: null,
        parseHTML: (el: HTMLElement) => el.style.fontSize || null,
        renderHTML: (attrs: { fontSize?: string | null }) => (attrs.fontSize ? { style: `font-size: ${attrs.fontSize}` } : {}),
      },
    }
  },
})

const FONT_LIST = [
  { label: 'Times New Roman', value: '"Times New Roman", Times, Georgia, serif' },
  { label: 'Arial', value: 'Arial, Helvetica, sans-serif' },
  { label: 'Georgia', value: 'Georgia, serif' },
  { label: 'Verdana', value: 'Verdana, Geneva, sans-serif' },
  { label: 'Courier New', value: '"Courier New", Courier, monospace' },
  { label: 'Inter', value: 'Inter, system-ui, sans-serif' },
]

const resolveFontValue = (fontName?: string) => {
  if (!fontName) return FONT_LIST[0].value
  const match = FONT_LIST.find(
    (f) => f.label.toLowerCase() === fontName.toLowerCase() || f.value === fontName,
  )
  return match ? match.value : FONT_LIST[0].value
}

type AuthorItem = { name: string; biodata: string }
type PageNumPosition = 'top-right' | 'top-left' | 'bottom-right' | 'bottom-left' | 'none'

type ActiveTableInfo = {
  barTop: number
  barLeft: number
  barMaxWidth: number
  placement: 'above' | 'below'
  tableWidth: number
  tableAlign: 'left' | 'center' | 'right'
  colCount: number
  canMerge: boolean
  canSplit: boolean
  paperTop: number
  paperLeft: number
  paperWidth: number
  paperHeight: number
}

type Props = {
  docId: string
  content: Record<string, unknown>
  onChange: (content: Record<string, unknown>) => void
  toolbarPosition?: string
  documentTextColor?: string
  documentFont?: string
  onRegisterBackHandler?: (handler: () => boolean) => void
  onCreateFromTemplate?: (template: DocumentTemplate) => void
}

const supDigits = ['⁰', '¹', '²', '³', '⁴', '⁵', '⁶', '⁷', '⁸', '⁹']
const toSup = (n: number) => String(n).split('').map((d) => supDigits[Number(d)] || d).join('')

const authorsStorageKey = (docId: string) => `mobiletext_abnt_authors_${docId}`

export default function Editor({
  docId,
  content,
  onChange,
  toolbarPosition = 'top',
  documentTextColor = 'auto',
  documentFont,
  onRegisterBackHandler,
  onCreateFromTemplate,
}: Props) {
  const fileInput = useRef<HTMLInputElement>(null)
  const viewportRef = useRef<HTMLDivElement>(null)
  const paperRef = useRef<HTMLDivElement>(null)

  const [showInsertMenu, setShowInsertMenu] = useState(false)
  const [toolbarExpanded, setToolbarExpanded] = useState(false)
  const [showHeadingMenu, setShowHeadingMenu] = useState(false)
  const [showFontPopover, setShowFontPopover] = useState(false)
  const [showRuler, setShowRuler] = useState(false)
  const [rulerGuideCm, setRulerGuideCm] = useState<number | null>(null)
  const [paraFormat, setParaFormat] = useState({ firstLineIndent: 1.25, leftIndent: 0, lineHeight: '1.5' })

  const [activeTable, setActiveTable] = useState<ActiveTableInfo | null>(null)
  const [tableResizePct, setTableResizePct] = useState<number | null>(null)

  const [showCitationModal, setShowCitationModal] = useState(false)
  const [citationType, setCitationType] = useState<'short' | 'long' | 'indirect'>('short')
  const [citText, setCitText] = useState('')
  const [citAuthor, setCitAuthor] = useState('')
  const [citYear, setCitYear] = useState('')
  const [citPage, setCitPage] = useState('')

  const [showAuthorModal, setShowAuthorModal] = useState(false)
  const [authName, setAuthName] = useState('')
  const [authBiodata, setAuthBiodata] = useState('')
  const [editingAuthorIdx, setEditingAuthorIdx] = useState<number | null>(null)
  const [authors, setAuthors] = useState<AuthorItem[]>(() => {
    try {
      const saved = window.localStorage.getItem(authorsStorageKey(docId))
      return saved ? JSON.parse(saved) : []
    } catch {
      return []
    }
  })

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(authorsStorageKey(docId))
      setAuthors(saved ? JSON.parse(saved) : [])
    } catch {
      setAuthors([])
    }
  }, [docId])

  useEffect(() => {
    try {
      window.localStorage.setItem(authorsStorageKey(docId), JSON.stringify(authors))
    } catch {
      // ignora erro de quota
    }
  }, [docId, authors])

  const [pageNumPos, setPageNumPos] = useState<PageNumPosition>('top-right')
  const [showHelpModal, setShowHelpModal] = useState(false)
  const [showTableModal, setShowTableModal] = useState(false)
  const [tableRows, setTableRows] = useState(3)
  const [tableCols, setTableCols] = useState(3)
  const [tableHeaderRow, setTableHeaderRow] = useState(true)
  const [tableCellColor, setTableCellColor] = useState('#e8eae6')

  const [baseFont, setBaseFont] = useState(() => resolveFontValue(documentFont))
  const [selectedFont, setSelectedFont] = useState(() => resolveFontValue(documentFont))
  const [fontSize, setFontSize] = useState(12)
  const [selectionMenu, setSelectionMenu] = useState<{ x: number; y: number } | null>(null)

  useEffect(() => {
    if (documentFont) {
      const resolved = resolveFontValue(documentFont)
      setBaseFont(resolved)
      setSelectedFont(resolved)
    }
  }, [documentFont])

  // Zoom responsivo (usa CSS zoom nativo para manter hit-testing e alças de seleção do Android 100% precisos)
  const [fitScale, setFitScale] = useState(1)
  const [zoomScale, setZoomScale] = useState<number | null>(null)
  const scale = zoomScale ?? fitScale
  const currentScaleRef = useRef(scale)
  const fitScaleRef = useRef(fitScale)
  currentScaleRef.current = scale
  fitScaleRef.current = fitScale

  useEffect(() => {
    setZoomScale(null)
  }, [docId])

  // Recalcula o zoom inicial (fit-to-width) conforme a largura do viewport
  useEffect(() => {
    const vp = viewportRef.current
    if (!vp) return
    const updateFit = () => {
      const style = window.getComputedStyle(vp)
      const padX = (parseFloat(style.paddingLeft) || 0) + (parseFloat(style.paddingRight) || 0)
      const availW = Math.max(240, vp.clientWidth - padX)
      const nextFit = Math.min(1, Math.max(MIN_ZOOM, Number(((availW - 4) / A4_WIDTH).toFixed(4))))
      setFitScale((prev) => (prev === nextFit ? prev : nextFit))
    }
    updateFit()
    const observer = new ResizeObserver(updateFit)
    observer.observe(vp)
    return () => observer.disconnect()
  }, [toolbarPosition, showRuler])

  // Fecha menus de barra ao clicar fora
  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null
      if (!target) return
      if (
        target.closest('.toolbar-bar') ||
        target.closest('.heading-dropdown') ||
        target.closest('.heading-menu') ||
        target.closest('.abnt-font-popover') ||
        target.closest('.toolbar-expand-btn')
      ) {
        return
      }
      setShowHeadingMenu(false)
      setShowFontPopover(false)
      setToolbarExpanded(false)
    }
    document.addEventListener('click', handleOutside)
    return () => document.removeEventListener('click', handleOutside)
  }, [])

  const syncEditorUiStateRef = useRef<(() => void) | null>(null)
  const syncRafRef = useRef<number>(0)

  const scheduleSyncUiState = useCallback(() => {
    if (syncRafRef.current) return
    syncRafRef.current = window.requestAnimationFrame(() => {
      syncRafRef.current = 0
      syncEditorUiStateRef.current?.()
    })
  }, [])

  useEffect(() => {
    return () => {
      if (syncRafRef.current) window.cancelAnimationFrame(syncRafRef.current)
    }
  }, [])

  const initialContentRef = useRef(content)
  const onChangeRef = useRef(onChange)
  onChangeRef.current = onChange

  const extensions = useMemo(
    () => [
      StarterKit,
      AbntParagraphFormat,
      SavedSelectionHighlight,
      FontSize,
      FontFamily,
      AbntTable.configure({ resizable: false }),
      TableRow,
      AbntTableHeader,
      AbntTableCell,
      PaginationPlus.configure({
        pageHeight: A4_HEIGHT,
        pageWidth: A4_WIDTH,
        pageGap: 24,
        pageGapBorderSize: 1,
        pageGapBorderColor: 'var(--paper-border)',
        pageBreakBackground: 'var(--workspace-bg)',
        marginTop: 113,
        marginBottom: 76,
        marginLeft: A4_MARGIN_LEFT,
        marginRight: A4_MARGIN_RIGHT,
        headerRight: '{page}',
        headerLeft: '',
        footerRight: '',
        footerLeft: '',
      }),
      Underline,
      AbntSummary,
      ResizableImage.configure({ inline: false, allowBase64: true }),
      TextAlign.configure({ types: ['heading', 'paragraph'] }),
      Placeholder.configure({ placeholder: 'Comece a escrever seu documento...' }),
    ],
    [],
  )

  const editorProps = useMemo(
    () => ({
      attributes: { class: 'document-content', spellcheck: 'true' },
    }),
    [],
  )

  const editor = useEditor({
    extensions,
    content: initialContentRef.current,
    editorProps,
    onUpdate: ({ editor }) => {
      onChangeRef.current(editor.getJSON() as Record<string, unknown>)
      scheduleSyncUiState()
    },
    onTransaction: () => {
      scheduleSyncUiState()
    },
    onSelectionUpdate: ({ editor }) => {
      scheduleSyncUiState()

      const { from, to } = editor.state.selection
      const isCellSelection = '$anchorCell' in editor.state.selection
      const isMobileOrTouch =
        window.innerWidth <= 820 || window.matchMedia?.('(pointer: coarse)').matches

      if (from === to || isCellSelection || isMobileOrTouch) {
        setSelectionMenu((prev) => (prev === null ? prev : null))
        return
      }
      const domSel = window.getSelection()
      if (!domSel || domSel.rangeCount === 0) return
      // Nunca abre o menu de fonte quando estiver editando uma imagem ou sumário
      const activeNode = editor.state.selection as unknown as { node?: { type?: { name?: string } } }
      if (
        document.body.classList.contains('mt-img-editing') ||
        activeNode?.node?.type?.name === 'image' ||
        activeNode?.node?.type?.name === 'abntSummary' ||
        (domSel.anchorNode &&
          (domSel.anchorNode instanceof Element ? domSel.anchorNode : domSel.anchorNode.parentElement)?.closest('.mt-res-img, .mt-toc-block'))
      ) {
        setSelectionMenu((prev) => (prev === null ? prev : null))
        return
      }
      const rect = domSel.getRangeAt(0).getBoundingClientRect()
      if (rect.width === 0 && rect.height === 0) return
      const attrs = editor.getAttributes('textStyle') as { fontSize?: string; fontFamily?: string }
      if (attrs.fontSize) {
        const parsed = parseFloat(attrs.fontSize)
        if (Number.isFinite(parsed)) setFontSize((prev) => (prev === parsed ? prev : parsed))
      } else {
        const domNode = domSel.anchorNode?.parentElement
        if (domNode) {
          const px = parseFloat(window.getComputedStyle(domNode).fontSize)
          if (Number.isFinite(px)) {
            const nextPt = Math.round(px * 0.75)
            setFontSize((prev) => (prev === nextPt ? prev : nextPt))
          }
        }
      }
      if (attrs.fontFamily) {
        setSelectedFont((prev) => (prev === attrs.fontFamily ? prev : attrs.fontFamily!))
      }
      setSelectionMenu({
        x: rect.left + rect.width / 2,
        y: Math.max(76, Math.min(window.innerHeight - 64, rect.top > 0 ? rect.top - 8 : rect.bottom + 44)),
      })
    },
  })

  const showRulerRef = useRef(showRuler)
  showRulerRef.current = showRuler

  // Sincroniza estado do parágrafo atual (quando a Régua está aberta) e posição/tamanho da tabela ativa
  const syncEditorUiState = useCallback(() => {
    if (!editor || editor.isDestroyed) return

    // 1. Formatação do parágrafo atual (só atualiza estado se a Régua ABNT estiver visível)
    if (showRulerRef.current) {
      const pAttrs = editor.getAttributes('paragraph') as {
        firstLineIndent?: number | null
        leftIndent?: number | null
        lineHeight?: string | null
      }
      const insideSpecialContainer =
        editor.isActive('blockquote') ||
        editor.isActive('bulletList') ||
        editor.isActive('orderedList') ||
        editor.isActive('table')
      const defaultIndent = insideSpecialContainer ? 0 : 1.25
      const firstLine =
        pAttrs.firstLineIndent !== null && pAttrs.firstLineIndent !== undefined
          ? Number(pAttrs.firstLineIndent)
          : defaultIndent
      const leftInd =
        pAttrs.leftIndent !== null && pAttrs.leftIndent !== undefined
          ? Number(pAttrs.leftIndent)
          : 0
      const lh = pAttrs.lineHeight ? String(pAttrs.lineHeight) : '1.5'

      setParaFormat((prev) =>
        prev.firstLineIndent === firstLine && prev.leftIndent === leftInd && prev.lineHeight === lh
          ? prev
          : { firstLineIndent: firstLine, leftIndent: leftInd, lineHeight: lh },
      )
    }

    // 2. Tabela ativa (barra persistente e colada na tabela + alça lateral de redimensionamento)
    const found = findActiveTable(editor)
    if (!found) {
      setActiveTable((prev) => (prev === null ? prev : null))
      return
    }

    const domNode = editor.view.nodeDOM(found.pos) as HTMLElement | null
    const tableEl = domNode ? (domNode.tagName === 'TABLE' ? domNode : domNode.querySelector('table')) : null
    const vp = viewportRef.current
    const paper = paperRef.current
    if (!tableEl || !vp || !paper) {
      setActiveTable(null)
      return
    }

    const tRect = tableEl.getBoundingClientRect()
    const vpRect = vp.getBoundingClientRect()
    const pRect = paper.getBoundingClientRect()
    const curScale = pRect.width / A4_WIDTH || currentScaleRef.current || 1

    const spaceAbove = tRect.top - vpRect.top
    const spaceBelow = vpRect.bottom - tRect.bottom
    let placement: 'above' | 'below' = 'above'
    let barTop = tRect.top - 10

    if (spaceAbove < 96 && spaceBelow > 96) {
      placement = 'below'
      barTop = tRect.bottom + 10
    } else if (spaceAbove < 96) {
      placement = 'below'
      barTop = Math.max(vpRect.top + 8, Math.min(vpRect.bottom - 104, tRect.top + 8))
    }

    const barMaxWidth = Math.min(620, Math.max(220, Math.floor(vpRect.width - 16)))
    const halfBar = barMaxWidth / 2
    const idealLeft = tRect.left + tRect.width / 2
    const minLeft = vpRect.left + 8 + halfBar
    const maxLeft = vpRect.right - 8 - halfBar
    const barLeft =
      minLeft >= maxLeft
        ? vpRect.left + vpRect.width / 2
        : Math.max(minLeft, Math.min(maxLeft, idealLeft))

    const nextInfo: ActiveTableInfo = {
      barTop: Math.round(barTop),
      barLeft: Math.round(barLeft),
      barMaxWidth,
      placement,
      tableWidth: found.tableWidth,
      tableAlign: found.tableAlign,
      colCount: found.colCount,
      canMerge: editor.can().mergeCells(),
      canSplit: editor.can().splitCell(),
      paperTop: (tRect.top - pRect.top) / curScale,
      paperLeft: (tRect.left - pRect.left) / curScale,
      paperWidth: tRect.width / curScale,
      paperHeight: tRect.height / curScale,
    }

    setActiveTable((prev) => {
      if (
        prev &&
        Math.abs(prev.barTop - nextInfo.barTop) <= 1 &&
        Math.abs(prev.barLeft - nextInfo.barLeft) <= 1 &&
        prev.barMaxWidth === nextInfo.barMaxWidth &&
        prev.placement === nextInfo.placement &&
        prev.tableWidth === nextInfo.tableWidth &&
        prev.tableAlign === nextInfo.tableAlign &&
        prev.colCount === nextInfo.colCount &&
        prev.canMerge === nextInfo.canMerge &&
        prev.canSplit === nextInfo.canSplit &&
        Math.abs(prev.paperTop - nextInfo.paperTop) <= 1 &&
        Math.abs(prev.paperLeft - nextInfo.paperLeft) <= 1 &&
        Math.abs(prev.paperWidth - nextInfo.paperWidth) <= 1 &&
        Math.abs(prev.paperHeight - nextInfo.paperHeight) <= 1
      ) {
        return prev
      }
      return nextInfo
    })
  }, [editor])

  syncEditorUiStateRef.current = syncEditorUiState

  // Lida de forma limpa com abertura/fechamento do teclado virtual (APK Android + navegadores mobile)
  useEffect(() => {
    const keepShellPinned = () => {
      window.scrollTo(0, 0)
      const rootEl = document.getElementById('root')
      if (rootEl && rootEl.scrollTop !== 0) rootEl.scrollTop = 0
    }

    const scrollCaretIntoViewport = () => {
      const vp = viewportRef.current
      if (!vp || !editor || editor.isDestroyed) return
      const domSel = window.getSelection()
      if (!domSel || domSel.rangeCount === 0) return
      const range = domSel.getRangeAt(0)
      const rect = range.getBoundingClientRect()
      if (!rect || (rect.top === 0 && rect.bottom === 0 && rect.height === 0)) return
      const vpRect = vp.getBoundingClientRect()
      if (rect.bottom > vpRect.bottom - 20) {
        vp.scrollTop += rect.bottom - vpRect.bottom + 44
      } else if (rect.top < vpRect.top + 12) {
        vp.scrollTop -= vpRect.top - rect.top + 28
      }
    }

    const handleKeyboardChange = (visible: boolean) => {
      keepShellPinned()
      if (visible) {
        setToolbarExpanded(false)
        setShowHeadingMenu(false)
        window.requestAnimationFrame(() => {
          keepShellPinned()
          scrollCaretIntoViewport()
          scheduleSyncUiState()
        })
      } else {
        window.requestAnimationFrame(() => {
          keepShellPinned()
          scheduleSyncUiState()
        })
      }
    }

    window.__mobileTextKeyboardChange = (visible: boolean) => {
      handleKeyboardChange(visible)
    }

    const vv = window.visualViewport
    let lastVvHeight = vv ? vv.height : window.innerHeight
    const onVisualViewportChange = () => {
      keepShellPinned()
      if (!vv) return
      const delta = lastVvHeight - vv.height
      lastVvHeight = vv.height
      // Fallback para navegador mobile fora do APK
      if (!window.MobileTextAndroid) {
        const kbOpen = window.innerHeight - vv.height > 140
        document.documentElement.classList.toggle('keyboard-open', kbOpen)
        if (kbOpen && delta > 80) {
          handleKeyboardChange(true)
        } else if (!kbOpen && delta < -80) {
          handleKeyboardChange(false)
        }
      }
    }

    vv?.addEventListener('resize', onVisualViewportChange)
    vv?.addEventListener('scroll', keepShellPinned)
    return () => {
      delete window.__mobileTextKeyboardChange
      vv?.removeEventListener('resize', onVisualViewportChange)
      vv?.removeEventListener('scroll', keepShellPinned)
    }
  }, [editor, scheduleSyncUiState])

  // Mantém a barra da tabela colada durante rolagem, zoom ou redimensionamento
  useEffect(() => {
    const vp = viewportRef.current
    if (!vp) return
    let raf = 0
    const onScrollOrResize = () => {
      if (raf) return
      raf = window.requestAnimationFrame(() => {
        raf = 0
        syncEditorUiState()
      })
    }
    vp.addEventListener('scroll', onScrollOrResize, { passive: true })
    window.addEventListener('resize', onScrollOrResize)
    onScrollOrResize()
    return () => {
      if (raf) window.cancelAnimationFrame(raf)
      vp.removeEventListener('scroll', onScrollOrResize)
      window.removeEventListener('resize', onScrollOrResize)
    }
  }, [syncEditorUiState, scale, showRuler])

  // Foca automaticamente o indicador de texto ao abrir o documento
  useEffect(() => {
    if (!editor || editor.isDestroyed) return
    const timer = window.setTimeout(() => {
      if (!editor.isDestroyed) {
        editor.commands.focus('end')
      }
    }, 90)
    return () => window.clearTimeout(timer)
  }, [editor, docId])

  const savedSelectionRef = useRef<{ from: number; to: number } | null>(null)

  const clearSavedSelection = useCallback(() => {
    savedSelectionRef.current = null
    setSavedSelectionHighlight(editor, null)
  }, [editor])

  const captureSelectionForOverlay = useCallback(() => {
    if (!editor || editor.isDestroyed) return
    const { from, to } = editor.state.selection
    savedSelectionRef.current = { from, to }
    if (to > from) {
      setSavedSelectionHighlight(editor, { from, to })
    }
    try {
      window.getSelection()?.removeAllRanges()
      editor.commands.blur()
      if (document.activeElement instanceof HTMLElement) {
        document.activeElement.blur()
      }
      window.MobileTextAndroid?.dismissSelectionOverlay?.()
    } catch {
      // ignora
    }
  }, [editor])

  const chainWithSavedSelection = useCallback(() => {
    if (!editor) return null
    const saved = savedSelectionRef.current
    const chain = editor.chain().focus()
    if (saved) {
      const max = editor.state.doc.content.size
      const from = Math.max(0, Math.min(max, saved.from))
      const to = Math.max(from, Math.min(max, saved.to))
      chain.setTextSelection({ from, to })
    }
    return chain
  }, [editor])

  // Ao abrir qualquer modal ou menu sobreposto do editor, bloqueia e fecha a barra/alças nativas do Android
  const anyModalOpen = showInsertMenu || showCitationModal || showAuthorModal || showTableModal || showHelpModal
  const anyOverlayOpen = anyModalOpen || showHeadingMenu || showFontPopover || toolbarExpanded

  useEffect(() => {
    try {
      window.MobileTextAndroid?.setOverlayOpen?.(anyOverlayOpen)
    } catch {
      // ignora
    }
    if (!anyOverlayOpen) {
      clearSavedSelection()
    }
  }, [anyOverlayOpen, clearSavedSelection])

  useEffect(() => {
    if (!anyModalOpen) return
    try {
      window.getSelection()?.removeAllRanges()
      editor?.commands.blur()
      if (document.activeElement instanceof HTMLElement && !document.activeElement.closest('.abnt-modal')) {
        document.activeElement.blur()
      }
      window.MobileTextAndroid?.dismissSelectionOverlay?.()
    } catch {
      // ignora
    }
  }, [anyModalOpen, editor])

  // Registra o botão Voltar do Android para fechar modais/menus/régua antes de sair do documento
  useEffect(() => {
    if (!onRegisterBackHandler) return
    onRegisterBackHandler(() => {
      if (showCitationModal) { setShowCitationModal(false); return true }
      if (showAuthorModal) { setShowAuthorModal(false); return true }
      if (showTableModal) { setShowTableModal(false); return true }
      if (showHelpModal) { setShowHelpModal(false); return true }
      if (showInsertMenu) { setShowInsertMenu(false); return true }
      if (showHeadingMenu) { setShowHeadingMenu(false); return true }
      if (showFontPopover) { setShowFontPopover(false); return true }
      if (toolbarExpanded) { setToolbarExpanded(false); return true }
      if (showRuler) { setShowRuler(false); return true }
      return false
    })
  }, [
    onRegisterBackHandler,
    showCitationModal,
    showAuthorModal,
    showTableModal,
    showHelpModal,
    showInsertMenu,
    showHeadingMenu,
    showFontPopover,
    toolbarExpanded,
    showRuler,
  ])

  // Toque longo (área vazia longe do texto -> Inserir ABNT sem atrapalhar seleção do Android) + Zoom por pinça
  const longPressTimer = useRef<number | null>(null)
  const touchStartRef = useRef<{ x: number; y: number } | null>(null)
  const lastTouchMetaRef = useRef<{ time: number; x: number; y: number; moved: boolean; duration: number }>({
    time: 0,
    x: 0,
    y: 0,
    moved: false,
    duration: 0,
  })
  const suppressContextMenuUntilRef = useRef<number>(0)
  const wasPinchingRef = useRef(false)

  const clearLongPress = useCallback(() => {
    if (longPressTimer.current !== null) {
      window.clearTimeout(longPressTimer.current)
      longPressTimer.current = null
    }
    touchStartRef.current = null
  }, [])

  useEffect(() => {
    const vp = viewportRef.current
    if (!vp) return

    let pinching = false
    let startDist = 0
    let startScale = 1
    let contentX = 0
    let contentY = 0
    let vpRect: DOMRect | null = null

    const getTouchDistance = (t1: Touch, t2: Touch) =>
      Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY)

    const onPinchMove = (e: TouchEvent) => {
      if (!pinching || e.touches.length !== 2) return
      e.preventDefault()
      const [t1, t2] = [e.touches[0], e.touches[1]]
      const dist = getTouchDistance(t1, t2)
      const minAllowed = Math.min(MIN_ZOOM, fitScaleRef.current * 0.85)
      const rawNext = startScale * (dist / startDist)
      const clamped = Math.min(MAX_ZOOM, Math.max(minAllowed, rawNext))
      const rounded = Number(clamped.toFixed(4))

      currentScaleRef.current = rounded
      setZoomScale(rounded)

      if (vpRect) {
        const curMidX = (t1.clientX + t2.clientX) / 2 - vpRect.left
        const curMidY = (t1.clientY + t2.clientY) / 2 - vpRect.top
        window.requestAnimationFrame(() => {
          vp.scrollLeft = Math.max(0, contentX * rounded - curMidX)
          vp.scrollTop = Math.max(0, contentY * rounded - curMidY)
        })
      }
    }

    const stopPinch = () => {
      if (!pinching) return
      pinching = false
      vp.removeEventListener('touchmove', onPinchMove)
      if (Math.abs(currentScaleRef.current - fitScaleRef.current) < 0.025) {
        setZoomScale(null)
      }
      window.setTimeout(() => {
        wasPinchingRef.current = false
      }, 160)
    }

    const onNativeTouchStart = (e: TouchEvent) => {
      if (e.touches.length === 2) {
        clearLongPress()
        pinching = true
        wasPinchingRef.current = true
        const [t1, t2] = [e.touches[0], e.touches[1]]
        startDist = Math.max(10, getTouchDistance(t1, t2))
        startScale = currentScaleRef.current
        vpRect = vp.getBoundingClientRect()
        const midX = (t1.clientX + t2.clientX) / 2 - vpRect.left
        const midY = (t1.clientY + t2.clientY) / 2 - vpRect.top
        contentX = (vp.scrollLeft + midX) / startScale
        contentY = (vp.scrollTop + midY) / startScale
        // Só escuta touchmove non-passive durante pinça com 2 dedos (nunca intercepta seleção com 1 dedo!)
        vp.addEventListener('touchmove', onPinchMove, { passive: false })
      } else if (e.touches.length > 2) {
        clearLongPress()
        stopPinch()
      }
    }

    const onNativeTouchEnd = (e: TouchEvent) => {
      if (pinching && e.touches.length < 2) {
        stopPinch()
      }
    }

    vp.addEventListener('touchstart', onNativeTouchStart, { passive: true })
    vp.addEventListener('touchend', onNativeTouchEnd, { passive: true })
    vp.addEventListener('touchcancel', onNativeTouchEnd, { passive: true })
    return () => {
      vp.removeEventListener('touchstart', onNativeTouchStart)
      vp.removeEventListener('touchmove', onPinchMove)
      vp.removeEventListener('touchend', onNativeTouchEnd)
      vp.removeEventListener('touchcancel', onNativeTouchEnd)
    }
  }, [clearLongPress])

  const isTouchNearWrittenText = (clientY: number, target: HTMLElement): boolean => {
    const textBlock = target.closest('p, h1, h2, h3, blockquote, li, td, th, table')
    if (textBlock && textBlock.textContent && textBlock.textContent.trim().length > 0) {
      return true
    }
    const pm = paperRef.current?.querySelector('.ProseMirror')
    if (!pm) return false
    const blocks = Array.from(pm.querySelectorAll('p, h1, h2, h3, blockquote, ul, ol, table')) as HTMLElement[]
    for (const block of blocks) {
      if (!block.textContent || !block.textContent.trim()) continue
      const r = block.getBoundingClientRect()
      if (r.height > 0 && clientY >= r.top - 26 && clientY <= r.bottom + 26) {
        return true
      }
    }
    return false
  }

  const handleViewportTouchStart = (e: React.TouchEvent) => {
    clearLongPress()
    if (e.touches.length !== 1) {
      lastTouchMetaRef.current.moved = true
      return
    }

    const t = e.touches[0]
    lastTouchMetaRef.current = {
      time: Date.now(),
      x: t.clientX,
      y: t.clientY,
      moved: false,
      duration: 0,
    }

    const target = e.target as HTMLElement | null
    if (!target) return

    if (
      target.closest(
        'button, input, select, textarea, .mt-res-img, .mt-toc-block, .abnt-table-bar, .abnt-table-resize-handle, .abnt-biodata-footer, .zoom-pill, .abnt-ruler-dock',
      )
    ) {
      return
    }

    // Se já houver texto selecionado ou o toque estiver em/perto de texto escrito,
    // NÃO interferimos — deixa a seleção nativa do Android (alças, copiar/colar) 100% livre
    const domSel = window.getSelection()
    if (domSel && !domSel.isCollapsed) return
    if (isTouchNearWrittenText(t.clientY, target)) return

    touchStartRef.current = { x: t.clientX, y: t.clientY }

    longPressTimer.current = window.setTimeout(() => {
      longPressTimer.current = null
      touchStartRef.current = null
      // Confirma novamente que o usuário não iniciou uma seleção de texto nesse intervalo
      const currentSel = window.getSelection()
      if (currentSel && !currentSel.isCollapsed) return

      suppressContextMenuUntilRef.current = Date.now() + 950
      try {
        window.getSelection()?.removeAllRanges()
        editor?.commands.blur()
        if (document.activeElement instanceof HTMLElement) {
          document.activeElement.blur()
        }
      } catch {
        // ignora
      }
      setShowHeadingMenu(false)
      setShowFontPopover(false)
      setToolbarExpanded(false)
      setShowInsertMenu(true)
    }, 480)
  }

  const handleViewportTouchMove = (e: React.TouchEvent) => {
    if (e.touches.length > 1) {
      lastTouchMetaRef.current.moved = true
      clearLongPress()
      return
    }
    const t = e.touches[0]
    if (!t) return
    if (Math.hypot(t.clientX - lastTouchMetaRef.current.x, t.clientY - lastTouchMetaRef.current.y) > 10) {
      lastTouchMetaRef.current.moved = true
      clearLongPress()
    }
  }

  const handleViewportTouchEnd = () => {
    lastTouchMetaRef.current.duration = Date.now() - lastTouchMetaRef.current.time
    clearLongPress()
  }

  const handleViewportContextMenu = (e: React.MouseEvent) => {
    // Só suprime o menu nativo do Android quando o NOSSO modal ABNT acabou de abrir por toque longo em área vazia
    if (Date.now() < suppressContextMenuUntilRef.current || anyModalOpen) {
      e.preventDefault()
      e.stopPropagation()
    }
  }

  // Tocar rapidamente em área vazia da folha (sem seleção ativa) ativa o cursor de edição
  const handlePaperClick = (e: React.MouseEvent) => {
    if (!editor || wasPinchingRef.current || anyModalOpen) return

    // Nunca desfaz uma seleção de texto ativa ou após gesto longo/arraste (alças do Android)
    const domSel = window.getSelection()
    if (domSel && !domSel.isCollapsed) return
    if (editor.state.selection.from !== editor.state.selection.to) return
    if (lastTouchMetaRef.current.moved || lastTouchMetaRef.current.duration > 280) return

    const target = e.target as HTMLElement | null
    if (!target) return
    if (
      target.closest(
        'button, input, select, .mt-res-img, .mt-toc-block, .abnt-table-bar, .abnt-table-resize-handle, .abnt-biodata-footer, .rm-page-header, .rm-page-footer, .rm-pagination-gap',
      )
    ) {
      return
    }
    const clickedDirectlyOnBlock = Boolean(target.closest('p, h1, h2, h3, blockquote, li, td, th, table'))
    if (!clickedDirectlyOnBlock && !isTouchNearWrittenText(e.clientY, target)) {
      editor.commands.focus('end')
    }
  }

  // Arraste direto na borda lateral da tabela ativa para esticar/reduzir (35%–100% da folha A4)
  const startTableEdgeResize = (e: React.PointerEvent) => {
    if (!editor || !activeTable) return
    e.preventDefault()
    e.stopPropagation()
    try {
      ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
    } catch {
      // ignora
    }

    const startX = e.clientX
    const startWidthPct = activeTable.tableWidth
    const align = activeTable.tableAlign
    const paperRect = paperRef.current?.getBoundingClientRect()
    const curScale = (paperRect ? paperRect.width / A4_WIDTH : 0) || currentScaleRef.current || 1
    const directionFactor = align === 'center' ? 2 : align === 'right' ? -1 : 1
    let lastPct = startWidthPct
    setTableResizePct(startWidthPct)

    const onMove = (ev: PointerEvent) => {
      ev.preventDefault()
      const dxUnscaled = (ev.clientX - startX) / curScale
      const deltaPct = ((dxUnscaled * directionFactor) / A4_USABLE_WIDTH) * 100
      const nextPct = Math.max(35, Math.min(100, Math.round(startWidthPct + deltaPct)))
      if (nextPct !== lastPct) {
        lastPct = nextPct
        setTableResizePct(nextPct)
        updateActiveTableAttrs(editor, { tableWidth: nextPct })
      }
    }

    const onUp = () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onUp)
      setTableResizePct(null)
      window.requestAnimationFrame(() => syncEditorUiState())
    }

    window.addEventListener('pointermove', onMove, { passive: false })
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onUp)
  }

  const updateParagraphFormat = (patch: Partial<{ firstLineIndent: number; leftIndent: number; lineHeight: string }>) => {
    if (!editor) return
    editor.chain().focus().updateAttributes('paragraph', patch).run()
    syncEditorUiState()
  }

  useEffect(() => {
    if (!editor) return
    const extraBottom = authors.length > 0 ? 50 + authors.length * 22 : 0
    if (editor.commands.updateMargins) {
      editor.commands.updateMargins({ top: 113, bottom: 76 + extraBottom, left: A4_MARGIN_LEFT, right: A4_MARGIN_RIGHT })
    }
  }, [editor, authors.length])

  useEffect(() => {
    if (!editor) return
    const cmds = editor.commands as Record<string, (...args: unknown[]) => boolean>
    if (typeof cmds.updateHeaderContent === 'function') {
      cmds.updateHeaderContent(pageNumPos === 'top-left' ? '{page}' : '', pageNumPos === 'top-right' ? '{page}' : '')
    }
    if (typeof cmds.updateFooterContent === 'function') {
      cmds.updateFooterContent(pageNumPos === 'bottom-left' ? '{page}' : '', pageNumPos === 'bottom-right' ? '{page}' : '')
    }
  }, [editor, pageNumPos])

  const applyFont = (fontValue: string) => {
    setSelectedFont(fontValue)
    if (!editor) return
    const saved = savedSelectionRef.current
    const from = saved ? saved.from : editor.state.selection.from
    const to = saved ? saved.to : editor.state.selection.to
    if (from === to) {
      setBaseFont(fontValue)
    }
    const chain = chainWithSavedSelection()
    chain?.setFontFamily(fontValue).run()
    if ((showFontPopover || toolbarExpanded) && saved && saved.to > saved.from) {
      // Mantém destaque visual limpo sem reabrir o popup nativo do Android por cima do popover/barra expandida
      try {
        window.getSelection()?.removeAllRanges()
        editor.commands.blur()
        window.MobileTextAndroid?.dismissSelectionOverlay?.()
      } catch {
        // ignora
      }
      setSavedSelectionHighlight(editor, saved)
    }
  }

  const applyFontSize = (nextSize: number) => {
    const clamped = Math.max(6, Math.min(72, Number.isFinite(nextSize) ? nextSize : 12))
    setFontSize(clamped)
    if (!editor) return
    const saved = savedSelectionRef.current
    const chain = chainWithSavedSelection()
    chain?.setMark('textStyle', { fontSize: `${clamped}pt` }).run()
    if ((showFontPopover || toolbarExpanded) && saved && saved.to > saved.from) {
      try {
        window.getSelection()?.removeAllRanges()
        editor.commands.blur()
        window.MobileTextAndroid?.dismissSelectionOverlay?.()
      } catch {
        // ignora
      }
      setSavedSelectionHighlight(editor, saved)
    }
  }

  const stepZoom = (delta: number) => {
    const minAllowed = Math.min(MIN_ZOOM, fitScale * 0.85)
    const next = Math.min(MAX_ZOOM, Math.max(minAllowed, Number((scale + delta).toFixed(2))))
    if (Math.abs(next - fitScale) < 0.03) {
      setZoomScale(null)
    } else {
      setZoomScale(next)
    }
  }

  const addImage = useCallback((file?: File) => {
    if (!file || !editor || !file.type.startsWith('image/')) return
    const reader = new FileReader()
    reader.onload = () => {
      if (typeof reader.result !== 'string') return
      const img = new window.Image()
      img.onload = () => {
        const maxW = 900
        const s = Math.min(1, maxW / img.width)
        const canvas = document.createElement('canvas')
        canvas.width = Math.round(img.width * s)
        canvas.height = Math.round(img.height * s)
        const ctx = canvas.getContext('2d')
        ctx?.drawImage(img, 0, 0, canvas.width, canvas.height)
        const compressed = canvas.toDataURL('image/jpeg', 0.78)
        editor.chain().focus().setImage({ src: compressed, alt: file.name }).run()
      }
      img.src = reader.result
    }
    reader.readAsDataURL(file)
  }, [editor])

  const insertCitation = (e: React.FormEvent) => {
    e.preventDefault()
    if (!editor || !citText.trim() || !citAuthor.trim() || !citYear.trim()) return
    const authorCap = citAuthor.trim().charAt(0).toUpperCase() + citAuthor.trim().slice(1).toLowerCase()
    const pagePart = citPage.trim() ? `, p. ${citPage.trim()}` : ''
    const html =
      citationType === 'long'
        ? `<blockquote><p data-first-line-indent="0">${citText.trim()} (${authorCap}, ${citYear.trim()}${pagePart}).</p></blockquote><p></p>`
        : citationType === 'short'
        ? `<p>Segundo a literatura, “${citText.trim()}” (${authorCap}, ${citYear.trim()}${pagePart}).</p>`
        : `<p>${citText.trim()} (${authorCap}, ${citYear.trim()}).</p>`
    editor.chain().focus().insertContent(html).run()
    setCitText(''); setCitAuthor(''); setCitYear(''); setCitPage('')
    setShowCitationModal(false)
    setShowInsertMenu(false)
    window.setTimeout(() => editor.commands.focus('end'), 50)
  }

  const openNewAuthor = () => {
    setEditingAuthorIdx(null); setAuthName(''); setAuthBiodata('')
    setShowAuthorModal(true); setShowInsertMenu(false)
  }

  const openEditAuthor = (idx: number) => {
    const a = authors[idx]
    if (!a) return
    setEditingAuthorIdx(idx); setAuthName(a.name); setAuthBiodata(a.biodata)
    setShowAuthorModal(true); setShowInsertMenu(false)
  }

  const removeAuthor = (idx: number) => {
    const target = authors[idx]
    if (editor && target) {
      const targetName = target.name.trim().toLowerCase()
      let foundFrom: number | null = null
      let foundTo: number | null = null
      editor.state.doc.descendants((node, pos) => {
        if (foundFrom !== null) return false
        if (node.type.name === 'paragraph' && node.attrs.textAlign === 'right') {
          const clean = node.textContent.replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹]+$/g, '').trim().toLowerCase()
          if (clean === targetName) {
            foundFrom = pos
            foundTo = pos + node.nodeSize
            return false
          }
        }
      })
      if (foundFrom !== null && foundTo !== null) {
        editor.chain().focus().deleteRange({ from: foundFrom, to: foundTo }).run()
      }
    }
    setAuthors((prev) => prev.filter((_, i) => i !== idx))
    if (editingAuthorIdx === idx) {
      setEditingAuthorIdx(null)
      setAuthName('')
      setAuthBiodata('')
    }
  }

  const submitAuthor = (e: React.FormEvent) => {
    e.preventDefault()
    if (!editor || !authName.trim()) return
    if (editingAuthorIdx !== null) {
      setAuthors((prev) =>
        prev.map((item, i) => (i === editingAuthorIdx ? { name: authName.trim(), biodata: authBiodata.trim() } : item)),
      )
    } else {
      const supLabel = toSup(authors.length + 1)
      const nameHtml = `<p data-first-line-indent="0" data-left-indent="0" style="text-align: right; text-indent: 0cm;"><strong>${authName.trim()}</strong>${supLabel}</p>`
      let insertPos: number | null = null
      editor.state.doc.descendants((node, pos) => {
        if (node.type.name === 'heading' && node.attrs.level === 1 && insertPos === null) {
          insertPos = pos + node.nodeSize
        }
        if (node.type.name === 'paragraph' && node.attrs.textAlign === 'right' && /[⁰¹²³⁴⁵⁶⁷⁸⁹]$/.test(node.textContent.trim())) {
          insertPos = pos + node.nodeSize
        }
      })
      if (insertPos !== null) {
        editor.chain().focus().insertContentAt(insertPos, nameHtml).run()
      } else {
        editor.chain().focus().insertContent(nameHtml).run()
      }
      if (authBiodata.trim()) {
        setAuthors((prev) => [...prev, { name: authName.trim(), biodata: authBiodata.trim() }])
      }
      window.setTimeout(() => editor.commands.focus('end'), 60)
    }
    setAuthName(''); setAuthBiodata(''); setEditingAuthorIdx(null); setShowAuthorModal(false)
  }

  const getNextPrimaryNumber = () => {
    if (!editor) return 1
    let h2Count = 0
    let maxNum = 0
    editor.state.doc.descendants((node) => {
      if (node.type.name === 'heading' && node.attrs.level === 2) {
        h2Count += 1
        const match = node.textContent.trim().match(/^(\d+)\b/)
        if (match) maxNum = Math.max(maxNum, parseInt(match[1], 10))
      }
    })
    return Math.max(h2Count, maxNum) + 1
  }

  const getNextSubsectionNumber = () => {
    if (!editor) return { parent: 1, sub: 1 }
    const cursorPos = editor.state.selection.from
    let parentPos = -1
    let parentNum = 1
    let h2BeforeCount = 0
    let nextH2Pos = Infinity

    editor.state.doc.descendants((node, pos) => {
      if (node.type.name === 'heading' && node.attrs.level === 2) {
        if (pos <= cursorPos) {
          h2BeforeCount += 1
          parentPos = pos
          const match = node.textContent.trim().match(/^(\d+)\b/)
          parentNum = match ? parseInt(match[1], 10) : h2BeforeCount
        } else if (pos < nextH2Pos) {
          nextH2Pos = pos
        }
      }
    })

    let subCount = 0
    let maxSub = 0
    const subRegex = new RegExp(`^${parentNum}\\.(\\d+)\\b`)
    editor.state.doc.descendants((node, pos) => {
      if (node.type.name === 'heading' && node.attrs.level === 3) {
        const inCurrentSection = pos > parentPos && pos < nextH2Pos
        const match = node.textContent.trim().match(subRegex)
        if (inCurrentSection) {
          subCount += 1
          if (match) maxSub = Math.max(maxSub, parseInt(match[1], 10))
        } else if (match && parentPos === -1) {
          maxSub = Math.max(maxSub, parseInt(match[1], 10))
        }
      }
    })

    return { parent: parentNum, sub: Math.max(subCount, maxSub) + 1 }
  }

  const insertHeadingBlock = (html: string) => {
    if (!editor) return
    const { $from } = editor.state.selection
    if ($from.parent.type.name === 'heading' && $from.parent.textContent.trim().length > 0) {
      editor.chain().focus().insertContentAt($from.after(), html).run()
    } else {
      editor.chain().focus().insertContent(html).run()
    }
    setShowInsertMenu(false)
  }

  const insertPrimarySection = () => {
    const nextNum = getNextPrimaryNumber()
    insertHeadingBlock(`<h2>${nextNum} SEÇÃO PRIMÁRIA</h2>`)
  }

  const insertSubsection = () => {
    const { parent, sub } = getNextSubsectionNumber()
    insertHeadingBlock(`<h3>${parent}.${sub} Subseção</h3>`)
  }

  const insertSummary = () => {
    if (!editor) return
    insertOrUpdateSummary(editor)
    setShowInsertMenu(false)
  }

  if (!editor) return null

  const tools = [
    { label: 'Desfazer', icon: Undo2, action: () => { editor.chain().focus().undo().run(); clearSavedSelection() }, disabled: !editor.can().undo() },
    { label: 'Refazer', icon: Redo2, action: () => { editor.chain().focus().redo().run(); clearSavedSelection() }, disabled: !editor.can().redo() },
    { label: 'Negrito', icon: Bold, action: () => { chainWithSavedSelection()?.toggleBold().run(); if (toolbarExpanded) setToolbarExpanded(false) }, active: editor.isActive('bold') },
    { label: 'Itálico', icon: Italic, action: () => { chainWithSavedSelection()?.toggleItalic().run(); if (toolbarExpanded) setToolbarExpanded(false) }, active: editor.isActive('italic') },
    { label: 'Sublinhado', icon: UnderlineIcon, action: () => { chainWithSavedSelection()?.toggleUnderline().run(); if (toolbarExpanded) setToolbarExpanded(false) }, active: editor.isActive('underline') },
    { label: 'Tachado', icon: Strikethrough, action: () => { chainWithSavedSelection()?.toggleStrike().run(); if (toolbarExpanded) setToolbarExpanded(false) }, active: editor.isActive('strike') },
    { label: 'Lista', icon: List, action: () => { chainWithSavedSelection()?.toggleBulletList().run(); if (toolbarExpanded) setToolbarExpanded(false) }, active: editor.isActive('bulletList') },
    { label: 'Lista numerada', icon: ListOrdered, action: () => { chainWithSavedSelection()?.toggleOrderedList().run(); if (toolbarExpanded) setToolbarExpanded(false) }, active: editor.isActive('orderedList') },
    { label: 'Citação', icon: Quote, action: () => { chainWithSavedSelection()?.toggleBlockquote().run(); if (toolbarExpanded) setToolbarExpanded(false) }, active: editor.isActive('blockquote') },
    { label: 'Alinhar à esquerda', icon: AlignLeft, action: () => { chainWithSavedSelection()?.setTextAlign('left').run(); if (toolbarExpanded) setToolbarExpanded(false) }, active: editor.isActive({ textAlign: 'left' }) },
    { label: 'Centralizar', icon: AlignCenter, action: () => { chainWithSavedSelection()?.setTextAlign('center').run(); if (toolbarExpanded) setToolbarExpanded(false) }, active: editor.isActive({ textAlign: 'center' }) },
    { label: 'Alinhar à direita', icon: AlignRight, action: () => { chainWithSavedSelection()?.setTextAlign('right').run(); if (toolbarExpanded) setToolbarExpanded(false) }, active: editor.isActive({ textAlign: 'right' }) },
    { label: 'Justificar', icon: AlignJustify, action: () => { chainWithSavedSelection()?.setTextAlign('justify').run(); if (toolbarExpanded) setToolbarExpanded(false) }, active: editor.isActive({ textAlign: 'justify' }) },
  ]

  const zoomPercent = Math.round(scale * 100)

  const handleTableBarMouseDown = (e: React.MouseEvent) => {
    const el = e.target as HTMLElement
    if (el.tagName !== 'INPUT') {
      e.preventDefault()
    }
  }

  return (
    <div className={`editor-shell toolbar-${toolbarPosition}`}>
      <div
        className={`toolbar-bar${toolbarExpanded ? ' is-expanded' : ''}`}
        onMouseDown={(e) => {
          const tag = (e.target as HTMLElement).tagName
          if (tag !== 'INPUT' && tag !== 'SELECT') e.preventDefault()
        }}
      >
        <div className={`toolbar${toolbarExpanded ? ' is-expanded' : ''}`} role="toolbar" aria-label="Formatação do texto">
          <div className="heading-dropdown">
            <button
              type="button"
              className="heading-trigger"
              aria-label="Estilo do texto"
              aria-expanded={showHeadingMenu}
              onClick={() => {
                setShowFontPopover(false)
                setShowHeadingMenu((v) => {
                  const next = !v
                  if (next) captureSelectionForOverlay()
                  return next
                })
              }}
            >
              <span>
                {editor.isActive('heading', { level: 1 }) ? 'Título' :
                 editor.isActive('heading', { level: 2 }) ? 'Seção' :
                 editor.isActive('heading', { level: 3 }) ? 'Subtítulo' : 'Normal'}
              </span>
              <span className="heading-caret">▾</span>
            </button>
            {showHeadingMenu && (
              <div className="heading-menu" role="menu">
                <button
                  type="button"
                  className={editor.isActive('paragraph') && !editor.isActive('heading') ? 'active' : ''}
                  onClick={() => {
                    chainWithSavedSelection()?.setParagraph().run()
                    clearSavedSelection()
                    setShowHeadingMenu(false)
                  }}
                >
                  <span className="hm-normal">Texto normal</span>
                  <span className="hm-size">12pt</span>
                </button>
                <button
                  type="button"
                  className={editor.isActive('heading', { level: 1 }) ? 'active' : ''}
                  onClick={() => {
                    chainWithSavedSelection()?.setHeading({ level: 1 }).updateAttributes('heading', { isDocTitle: true }).setTextAlign('center').run()
                    clearSavedSelection()
                    setShowHeadingMenu(false)
                  }}
                >
                  <span className="hm-h1">Título do artigo</span>
                  <span className="hm-size">14pt · Fora do sumário</span>
                </button>
                <button
                  type="button"
                  className={editor.isActive('heading', { level: 2 }) ? 'active' : ''}
                  onClick={() => {
                    chainWithSavedSelection()?.setHeading({ level: 2 }).updateAttributes('heading', { isDocTitle: false }).setTextAlign('left').run()
                    clearSavedSelection()
                    setShowHeadingMenu(false)
                  }}
                >
                  <span className="hm-h2">Seção primária</span>
                  <span className="hm-size">13pt · No sumário</span>
                </button>
                <button
                  type="button"
                  className={editor.isActive('heading', { level: 3 }) ? 'active' : ''}
                  onClick={() => {
                    chainWithSavedSelection()?.setHeading({ level: 3 }).updateAttributes('heading', { isDocTitle: false }).setTextAlign('left').run()
                    clearSavedSelection()
                    setShowHeadingMenu(false)
                  }}
                >
                  <span className="hm-h3">Subtítulo / Subseção</span>
                  <span className="hm-size">12pt · Subitem</span>
                </button>
              </div>
            )}
          </div>

          {tools.map(({ label, icon: Icon, action, active, disabled }) => (
            <button key={label} type="button" className={`tool-button ${active ? 'active' : ''}`} title={label} aria-label={label} disabled={disabled} onClick={action}>
              <Icon size={18} />
            </button>
          ))}

          {/* Botão Régua e Recuo ABNT */}
          <button
            type="button"
            className={`tool-button${showRuler ? ' active' : ''}`}
            title="Régua e recuo ABNT"
            aria-label="Régua e recuo ABNT"
            aria-pressed={showRuler}
            onClick={() => {
              setShowHeadingMenu(false)
              setShowFontPopover(false)
              try {
                window.MobileTextAndroid?.dismissSelectionOverlay?.()
              } catch {
                // ignora
              }
              setShowRuler((v) => !v)
            }}
          >
            <Ruler size={18} />
          </button>

          {/* Seletor de Fonte + Controle de Tamanho (- / número / +) */}
          <div className="abnt-font-controls">
            <select
              className="abnt-font-select"
              aria-label="Selecionar fonte"
              value={selectedFont}
              onChange={(e) => applyFont(e.target.value)}
            >
              {FONT_LIST.map((f) => (
                <option key={f.label} value={f.value}>{f.label}</option>
              ))}
            </select>
            <div className="abnt-size-box">
              <button type="button" aria-label="Diminuir fonte" onClick={() => applyFontSize(fontSize - 1)}>−</button>
              <input
                type="number"
                min={6}
                max={72}
                aria-label="Tamanho da fonte"
                value={fontSize}
                onChange={(e) => applyFontSize(Number(e.target.value))}
              />
              <button type="button" aria-label="Aumentar fonte" onClick={() => applyFontSize(fontSize + 1)}>+</button>
            </div>
          </div>

          <button
            type="button"
            className={`tool-button${showFontPopover ? ' active' : ''}`}
            title="Fonte e tamanho"
            aria-label="Fonte e tamanho"
            onClick={() => {
              setShowHeadingMenu(false)
              setShowFontPopover((v) => {
                const next = !v
                if (next && editor) {
                  const attrs = editor.getAttributes('textStyle') as { fontSize?: string; fontFamily?: string }
                  if (attrs.fontSize) {
                    const parsed = parseFloat(attrs.fontSize)
                    if (Number.isFinite(parsed)) setFontSize(parsed)
                  }
                  if (attrs.fontFamily) setSelectedFont(attrs.fontFamily)
                  captureSelectionForOverlay()
                }
                return next
              })
            }}
            style={{ fontSize: 12, fontWeight: 700 }}
          >
            Aa
          </button>
          <button type="button" className="tool-button" title="Inserir imagem" aria-label="Inserir imagem" onClick={() => fileInput.current?.click()}>
            <ImagePlus size={18} />
          </button>
          <button type="button" className="tool-button" title="Inserir elemento ABNT" aria-label="Inserir elemento ABNT" onClick={() => setShowInsertMenu(true)}>
            <Plus size={18} />
          </button>
          <button type="button" className="tool-button" title="Ajuda ABNT" aria-label="Ajuda ABNT" onClick={() => setShowHelpModal(true)}>
            <HelpCircle size={18} />
          </button>
          <input ref={fileInput} hidden type="file" accept="image/*" onChange={(event) => { addImage(event.target.files?.[0]); event.target.value = '' }} />
        </div>

        <button
          type="button"
          className="toolbar-expand-btn"
          aria-label={toolbarExpanded ? 'Recolher opções' : 'Expandir opções'}
          onClick={() => {
            setShowHeadingMenu(false)
            setShowFontPopover(false)
            setToolbarExpanded((v) => {
              const next = !v
              if (next) captureSelectionForOverlay()
              return next
            })
          }}
          title={toolbarExpanded ? 'Recolher barra' : 'Mais opções'}
        >
          {toolbarExpanded ? '▲' : '▼'}
        </button>
      </div>

      {/* Área principal (Régua ABNT opcional + Folha A4) */}
      <div className="editor-canvas-col">
        {showRuler && (
          <AbntRuler
            firstLineIndent={paraFormat.firstLineIndent}
            leftIndent={paraFormat.leftIndent}
            lineHeight={paraFormat.lineHeight}
            onApplyPreset={(opts) => updateParagraphFormat(opts)}
            onChangeFirstLine={(cm) => updateParagraphFormat({ firstLineIndent: cm })}
            onChangeLeftIndent={(cm) => updateParagraphFormat({ leftIndent: cm })}
            onChangeLineHeight={(lh) => updateParagraphFormat({ lineHeight: lh })}
            onGuideChange={setRulerGuideCm}
            onClose={() => setShowRuler(false)}
          />
        )}

        {/* Popover de Fonte e Tamanho */}
        {showFontPopover && (
          <div className="abnt-font-popover">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <strong style={{ fontSize: 12 }}>Fonte e tamanho</strong>
              <button type="button" className="plain-icon" style={{ width: 24, height: 24 }} onClick={() => setShowFontPopover(false)}>
                <X size={14} />
              </button>
            </div>
            <select
              className="abnt-font-select"
              aria-label="Selecionar fonte"
              value={selectedFont}
              onChange={(e) => applyFont(e.target.value)}
            >
              {FONT_LIST.map((f) => (
                <option key={f.label} value={f.value}>{f.label}</option>
              ))}
            </select>
            <div className="abnt-size-box">
              <button type="button" aria-label="Diminuir fonte" onClick={() => applyFontSize(fontSize - 1)}>−</button>
              <input
                type="number"
                min={6}
                max={72}
                aria-label="Tamanho da fonte"
                value={fontSize}
                onChange={(e) => applyFontSize(Number(e.target.value))}
              />
              <button type="button" aria-label="Aumentar fonte" onClick={() => applyFontSize(fontSize + 1)}>+</button>
            </div>
          </div>
        )}

        {/* Menu flutuante ao selecionar texto no desktop */}
        {selectionMenu && (
          <div className="abnt-bubble-menu" style={{ left: selectionMenu.x, top: selectionMenu.y }}>
            <select
              className="abnt-font-select"
              aria-label="Fonte do trecho selecionado"
              value={selectedFont}
              onChange={(e) => applyFont(e.target.value)}
            >
              {FONT_LIST.map((f) => (
                <option key={f.label} value={f.value}>{f.label}</option>
              ))}
            </select>
            <div className="abnt-size-box">
              <button type="button" onClick={() => applyFontSize(fontSize - 1)}>−</button>
              <input
                type="number"
                min={6}
                max={72}
                value={fontSize}
                onChange={(e) => applyFontSize(Number(e.target.value))}
              />
              <button type="button" onClick={() => applyFontSize(fontSize + 1)}>+</button>
            </div>
          </div>
        )}

        {/* Barra flutuante da Tabela — sempre colada e persistente enquanto o cursor/seleção estiver na tabela */}
        {activeTable && !anyModalOpen && (
          <div
            className={`abnt-table-bar is-${activeTable.placement}`}
            style={{
              top: `${activeTable.barTop}px`,
              left: `${activeTable.barLeft}px`,
              maxWidth: `${activeTable.barMaxWidth}px`,
            }}
            onMouseDown={handleTableBarMouseDown}
            role="toolbar"
            aria-label="Opções da tabela"
          >
            <div className="abnt-table-bar-row">
              <button type="button" onClick={() => editor.chain().focus().addRowBefore().run()}>+ Lin ↑</button>
              <button type="button" onClick={() => editor.chain().focus().addRowAfter().run()}>+ Lin ↓</button>
              <button type="button" onClick={() => editor.chain().focus().deleteRow().run()}>− Lin</button>
              <button type="button" onClick={() => editor.chain().focus().addColumnBefore().run()}>+ Col ←</button>
              <button type="button" onClick={() => editor.chain().focus().addColumnAfter().run()}>+ Col →</button>
              <button type="button" onClick={() => editor.chain().focus().deleteColumn().run()}>− Col</button>
              {activeTable.canMerge && (
                <button type="button" onClick={() => editor.chain().focus().mergeCells().run()}>Mesclar</button>
              )}
              {activeTable.canSplit && (
                <button type="button" onClick={() => editor.chain().focus().splitCell().run()}>Dividir</button>
              )}
              <label title="Cor de fundo da célula">
                Cor
                <input
                  type="color"
                  value={tableCellColor}
                  onChange={(e) => {
                    setTableCellColor(e.target.value)
                    editor.chain().focus().setCellAttribute('backgroundColor', e.target.value).run()
                  }}
                />
              </label>
              <button type="button" onClick={() => fileInput.current?.click()}>Img</button>
              <button
                type="button"
                className="is-danger"
                onClick={() => editor.chain().focus().deleteTable().run()}
              >
                Excluir
              </button>
            </div>

            <div className="abnt-table-bar-row is-size-row">
              <div className="table-mini-group" title="Largura da tabela na folha">
                <span className="table-mini-label">Largura</span>
                <button
                  type="button"
                  aria-label="Reduzir largura da tabela"
                  onClick={() => {
                    if (adjustActiveTableWidth(editor, -10)) syncEditorUiState()
                  }}
                >
                  −
                </button>
                <button
                  type="button"
                  className="table-pct-btn"
                  title="Restaurar largura 100% da folha"
                  onClick={() => {
                    if (updateActiveTableAttrs(editor, { tableWidth: 100 })) syncEditorUiState()
                  }}
                >
                  {tableResizePct ?? activeTable.tableWidth}%
                </button>
                <button
                  type="button"
                  aria-label="Aumentar largura da tabela"
                  onClick={() => {
                    if (adjustActiveTableWidth(editor, 10)) syncEditorUiState()
                  }}
                >
                  +
                </button>
              </div>

              {activeTable.colCount >= 2 && (
                <div className="table-mini-group" title="Ajustar largura da coluna atual">
                  <span className="table-mini-label">Col</span>
                  <button type="button" aria-label="Reduzir coluna atual" onClick={() => { adjustActiveColumnWidth(editor, -6); syncEditorUiState() }}>−</button>
                  <button type="button" title="Igualar colunas" onClick={() => { resetActiveTableColumns(editor); syncEditorUiState() }}>=</button>
                  <button type="button" aria-label="Aumentar coluna atual" onClick={() => { adjustActiveColumnWidth(editor, 6); syncEditorUiState() }}>+</button>
                </div>
              )}

              <div className="table-mini-group" title="Alinhamento da tabela">
                <button
                  type="button"
                  className={activeTable.tableAlign === 'left' ? 'is-active' : ''}
                  aria-label="Alinhar tabela à esquerda"
                  onClick={() => {
                    if (updateActiveTableAttrs(editor, { tableAlign: 'left' })) syncEditorUiState()
                  }}
                >
                  <AlignLeft size={13} />
                </button>
                <button
                  type="button"
                  className={activeTable.tableAlign === 'center' ? 'is-active' : ''}
                  aria-label="Centralizar tabela"
                  onClick={() => {
                    if (updateActiveTableAttrs(editor, { tableAlign: 'center' })) syncEditorUiState()
                  }}
                >
                  <AlignCenter size={13} />
                </button>
                <button
                  type="button"
                  className={activeTable.tableAlign === 'right' ? 'is-active' : ''}
                  aria-label="Alinhar tabela à direita"
                  onClick={() => {
                    if (updateActiveTableAttrs(editor, { tableAlign: 'right' })) syncEditorUiState()
                  }}
                >
                  <AlignRight size={13} />
                </button>
              </div>
            </div>
          </div>
        )}

        <div
          ref={viewportRef}
          className="page-viewport"
          onTouchStart={handleViewportTouchStart}
          onTouchMove={handleViewportTouchMove}
          onTouchEnd={handleViewportTouchEnd}
          onTouchCancel={handleViewportTouchEnd}
          onContextMenu={handleViewportContextMenu}
        >
          <div
            ref={paperRef}
            className="paper"
            onClick={handlePaperClick}
            style={{
              fontFamily: baseFont,
              zoom: scale,
              '--paper-scale': scale,
              '--document-font': baseFont,
              '--document-text-color': documentTextColor === 'auto' ? 'var(--editor-auto-text)' : documentTextColor,
            } as React.CSSProperties}
          >
              {/* Linha-guia vertical tracejada ao arrastar a Régua ABNT */}
              {rulerGuideCm !== null && (
                <div
                  className="abnt-ruler-guide-line"
                  style={{ left: `${A4_MARGIN_LEFT + rulerGuideCm * PX_PER_CM}px` }}
                  aria-hidden="true"
                />
              )}

              {/* Alça arrastável lateral na borda da tabela ativa (esticar / reduzir diretamente na folha) */}
              {activeTable && !anyModalOpen && (
                <div
                  className={`abnt-table-resize-handle${activeTable.tableAlign === 'right' ? ' is-left-edge' : ''}${tableResizePct !== null ? ' is-dragging' : ''}`}
                  style={{
                    top: `${activeTable.paperTop}px`,
                    left: `${
                      activeTable.tableAlign === 'right'
                        ? activeTable.paperLeft - 11
                        : activeTable.paperLeft + activeTable.paperWidth - 11
                    }px`,
                    height: `${Math.max(36, activeTable.paperHeight)}px`,
                  }}
                  onPointerDown={startTableEdgeResize}
                  title="Arraste para esticar ou reduzir a tabela"
                  role="slider"
                  aria-label="Redimensionar largura da tabela"
                  aria-valuemin={35}
                  aria-valuemax={100}
                  aria-valuenow={tableResizePct ?? activeTable.tableWidth}
                >
                  <span className="abnt-table-resize-grip" />
                  {tableResizePct !== null && (
                    <span className="abnt-table-resize-badge">{tableResizePct}%</span>
                  )}
                </div>
              )}

              <div
                onPointerDownCapture={(e) => {
                  const t = e.target as HTMLElement
                  if (t.closest?.('.rm-page-header, .rm-page-footer, .rm-pagination-gap')) {
                    e.preventDefault()
                    e.stopPropagation()
                  }
                }}
                onMouseDownCapture={(e) => {
                  const t = e.target as HTMLElement
                  if (t.closest?.('.rm-page-header, .rm-page-footer, .rm-pagination-gap')) {
                    e.preventDefault()
                    e.stopPropagation()
                  }
                }}
              >
                <EditorContent editor={editor} />
              </div>

              {authors.length > 0 && (
                <div className="abnt-biodata-footer" title="Toque para editar a biodata">
                  {authors.map((a, idx) => (
                    <p key={idx} onClick={() => openEditAuthor(idx)} style={{ cursor: 'pointer' }}>
                      {toSup(idx + 1)} {a.biodata}
                    </p>
                  ))}
                </div>
              )}
          </div>
        </div>
      </div>

      {/* Controle discreto de zoom (complementa o gesto de pinça) */}
      <div className="zoom-pill" aria-label="Controle de zoom">
        <button type="button" aria-label="Diminuir zoom" onClick={() => stepZoom(-0.15)}>−</button>
        <button
          type="button"
          className="zoom-value"
          title="Ajustar folha à largura da tela"
          onClick={() => setZoomScale(null)}
        >
          {zoomPercent}%
        </button>
        <button type="button" aria-label="Aumentar zoom" onClick={() => stepZoom(0.15)}>+</button>
      </div>

      {showInsertMenu && (
        <div className="abnt-modal-backdrop" onClick={() => setShowInsertMenu(false)}>
          <div className="abnt-modal" onClick={(e) => e.stopPropagation()}>
            <div className="abnt-modal-header">
              <strong>Inserir elemento ABNT</strong>
              <button type="button" className="plain-icon" onClick={() => setShowInsertMenu(false)}><X size={18} /></button>
            </div>
            <div className="abnt-menu-grid">
              <button type="button" onClick={() => { editor.chain().focus().insertContent('<h1 data-doc-title="true" style="text-align: center;">TÍTULO DO ARTIGO</h1>').run(); setShowInsertMenu(false) }}>Título (Centralizado)</button>
              <button type="button" onClick={insertPrimarySection}>Seção Primária ({getNextPrimaryNumber()})</button>
              <button type="button" onClick={insertSubsection}>Subseção ({(() => { const n = getNextSubsectionNumber(); return `${n.parent}.${n.sub}` })()})</button>
              <button type="button" onClick={insertSummary}>Sumário (NBR 6027)</button>
              <button type="button" onClick={() => {
                editor.chain().focus().insertContent(
                  '<p data-first-line-indent="0" data-left-indent="0" data-line-height="1.15" style="text-indent: 0cm; line-height: 1.15; text-align: justify;"><strong>RESUMO:</strong> Escreva aqui o resumo em parágrafo único, sem recuo e com espaçamento simples.</p>' +
                  '<p data-first-line-indent="0" data-left-indent="0" data-line-height="1.15" style="text-indent: 0cm; line-height: 1.15; text-align: justify;"><strong>Palavras-chave:</strong> Palavra 1; Palavra 2; Palavra 3.</p><p></p>'
                ).run()
                setShowInsertMenu(false)
              }}>Resumo + Palavras-chave</button>
              <button type="button" onClick={() => {
                editor.chain().focus().insertContent(
                  '<h1 style="text-align: center;">REFERÊNCIAS</h1>' +
                  '<p data-first-line-indent="0" data-left-indent="0" data-line-height="1.15" style="text-indent: 0cm; text-align: left; line-height: 1.15;">SOBRENOME, Nome. <strong>Título da obra</strong>. Cidade: Editora, ano.</p>'
                ).run()
                setShowInsertMenu(false)
              }}>Referências (NBR 6023)</button>
              <button type="button" onClick={() => {
                setShowTableModal(true)
                setShowInsertMenu(false)
              }}>Inserir Tabela</button>
              <button type="button" onClick={openNewAuthor}><UserPlus size={15} /> Autor e Biodata</button>
              <button type="button" onClick={() => { setCitationType('short'); setShowCitationModal(true); setShowInsertMenu(false) }}><BookOpen size={15} /> Citação Curta</button>
              <button type="button" onClick={() => { setCitationType('long'); setShowCitationModal(true); setShowInsertMenu(false) }}><BookOpen size={15} /> Citação Longa (4cm)</button>
              <button type="button" onClick={() => { setCitationType('indirect'); setShowCitationModal(true); setShowInsertMenu(false) }}><BookOpen size={15} /> Citação Indireta</button>
            </div>
            <div style={{ borderTop: '1px solid var(--line)', paddingTop: 10, marginTop: 4 }}>
              <strong style={{ fontSize: 11, display: 'block', marginBottom: 6 }}>Posição da numeração de página</strong>
              <div className="abnt-menu-grid" style={{ gridTemplateColumns: '1fr 1fr 1fr' }}>
                <button type="button" onClick={() => setPageNumPos('top-left')} style={pageNumPos === 'top-left' ? { borderColor: 'var(--accent)', color: 'var(--accent)' } : undefined}>Sup. Esq.</button>
                <button type="button" onClick={() => setPageNumPos('top-right')} style={pageNumPos === 'top-right' ? { borderColor: 'var(--accent)', color: 'var(--accent)' } : undefined}>Sup. Dir.</button>
                <button type="button" onClick={() => setPageNumPos('none')} style={pageNumPos === 'none' ? { borderColor: 'var(--accent)', color: 'var(--accent)' } : undefined}>Ocultar</button>
                <button type="button" onClick={() => setPageNumPos('bottom-left')} style={pageNumPos === 'bottom-left' ? { borderColor: 'var(--accent)', color: 'var(--accent)' } : undefined}>Inf. Esq.</button>
                <button type="button" onClick={() => setPageNumPos('bottom-right')} style={pageNumPos === 'bottom-right' ? { borderColor: 'var(--accent)', color: 'var(--accent)' } : undefined}>Inf. Dir.</button>
              </div>
            </div>
          </div>
        </div>
      )}

      {showCitationModal && (
        <div className="abnt-modal-backdrop" onClick={() => setShowCitationModal(false)}>
          <form className="abnt-modal" onClick={(e) => e.stopPropagation()} onSubmit={insertCitation}>
            <div className="abnt-modal-header">
              <strong>{citationType === 'long' ? 'Citação Direta Longa (NBR 10520:2023)' : citationType === 'short' ? 'Citação Direta Curta' : 'Citação Indireta (Paráfrase)'}</strong>
              <button type="button" className="plain-icon" onClick={() => setShowCitationModal(false)}><X size={18} /></button>
            </div>
            <textarea className="abnt-input" rows={3} required placeholder="Texto da citação..." value={citText} onChange={(e) => setCitText(e.target.value)} />
            <div className="abnt-row">
              <input className="abnt-input" required placeholder="Sobrenome do autor" value={citAuthor} onChange={(e) => setCitAuthor(e.target.value)} />
              <input className="abnt-input" required type="number" placeholder="Ano" value={citYear} onChange={(e) => setCitYear(e.target.value)} />
            </div>
            {citationType !== 'indirect' && (
              <input className="abnt-input" placeholder="Página (ex: 42)" value={citPage} onChange={(e) => setCitPage(e.target.value)} />
            )}
            <button type="submit" className="abnt-submit">Inserir no texto</button>
          </form>
        </div>
      )}

      {showAuthorModal && (
        <div className="abnt-modal-backdrop" onClick={() => setShowAuthorModal(false)}>
          <form className="abnt-modal" onClick={(e) => e.stopPropagation()} onSubmit={submitAuthor}>
            <div className="abnt-modal-header">
              <strong>{editingAuthorIdx !== null ? `Editar Autor ${editingAuthorIdx + 1}` : 'Autor(es) e Biodata (NBR 6022)'}</strong>
              <button type="button" className="plain-icon" onClick={() => setShowAuthorModal(false)}><X size={18} /></button>
            </div>
            {authors.length > 0 && editingAuthorIdx === null && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 4 }}>
                <small style={{ color: 'var(--muted)' }}>Autores já adicionados (toque para editar):</small>
                {authors.map((a, idx) => (
                  <div key={idx} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, padding: '6px 8px', borderRadius: 8, background: 'var(--soft)' }}>
                    <button type="button" onClick={() => openEditAuthor(idx)} style={{ border: 0, background: 'transparent', color: 'var(--text)', textAlign: 'left', flex: 1, fontSize: 12 }}>
                      <strong>{toSup(idx + 1)} {a.name}</strong>
                    </button>
                    <button type="button" onClick={() => removeAuthor(idx)} className="plain-icon" style={{ width: 28, height: 28 }} title="Remover biodata">
                      <Trash2 size={14} />
                    </button>
                  </div>
                ))}
              </div>
            )}
            <input className="abnt-input" required placeholder="Nome completo do autor" value={authName} onChange={(e) => setAuthName(e.target.value)} />
            <textarea className="abnt-input" rows={3} placeholder="Titulação, instituição, e-mail e ORCID (opcional)" value={authBiodata} onChange={(e) => setAuthBiodata(e.target.value)} />
            <button type="submit" className="abnt-submit">{editingAuthorIdx !== null ? 'Salvar alterações' : 'Inserir autor'}</button>
          </form>
        </div>
      )}

      {showTableModal && (
        <div className="abnt-modal-backdrop" onClick={() => setShowTableModal(false)}>
          <form
            className="abnt-modal"
            onClick={(e) => e.stopPropagation()}
            onSubmit={(e) => {
              e.preventDefault()
              editor.chain().focus().insertTable({
                rows: Math.max(1, Math.min(20, tableRows)),
                cols: Math.max(1, Math.min(10, tableCols)),
                withHeaderRow: tableHeaderRow,
              }).run()
              setShowTableModal(false)
              window.requestAnimationFrame(() => syncEditorUiState())
            }}
          >
            <div className="abnt-modal-header">
              <strong>Inserir Tabela Personalizada</strong>
              <button type="button" className="plain-icon" onClick={() => setShowTableModal(false)}><X size={18} /></button>
            </div>
            <div className="abnt-row" style={{ gridTemplateColumns: '1fr 1fr' }}>
              <label style={{ fontSize: 12 }}>
                Linhas
                <input className="abnt-input" type="number" min={1} max={20} value={tableRows} onChange={(e) => setTableRows(Number(e.target.value))} />
              </label>
              <label style={{ fontSize: 12 }}>
                Colunas
                <input className="abnt-input" type="number" min={1} max={10} value={tableCols} onChange={(e) => setTableCols(Number(e.target.value))} />
              </label>
            </div>
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12 }}>
              <input type="checkbox" checked={tableHeaderRow} onChange={(e) => setTableHeaderRow(e.target.checked)} />
              Incluir linha de cabeçalho (negrito)
            </label>
            <button type="submit" className="abnt-submit">Criar tabela</button>
          </form>
        </div>
      )}

      {showHelpModal && (
        <HelpModal
          onClose={() => setShowHelpModal(false)}
          onCreateTemplate={onCreateFromTemplate}
        />
      )}
    </div>
  )
}
