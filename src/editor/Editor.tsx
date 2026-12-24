import { useCallback, useEffect, useRef, useState } from 'react'
import { EditorContent, useEditor } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import { ResizableImage } from './ResizableImage'
import Underline from '@tiptap/extension-underline'
import TextAlign from '@tiptap/extension-text-align'
import Placeholder from '@tiptap/extension-placeholder'
import { TextStyle } from '@tiptap/extension-text-style'
import FontFamily from '@tiptap/extension-font-family'
import { Table } from '@tiptap/extension-table'
import { TableRow } from '@tiptap/extension-table-row'
import { TableCell } from '@tiptap/extension-table-cell'
import { TableHeader } from '@tiptap/extension-table-header'
import { PaginationPlus } from 'tiptap-pagination-plus'
import {
  AlignCenter, AlignJustify, AlignLeft, AlignRight, Bold, BookOpen,
  HelpCircle, ImagePlus, Italic, List, ListOrdered, Plus, Quote, Redo2, Strikethrough,
  Trash2, Underline as UnderlineIcon, Undo2, UserPlus, X,
} from 'lucide-react'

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

type AuthorItem = { name: string; biodata: string }
type PageNumPosition = 'top-right' | 'top-left' | 'bottom-right' | 'bottom-left' | 'none'

type Props = {
  content: Record<string, unknown>
  onChange: (content: Record<string, unknown>) => void
  toolbarPosition?: string
  documentTextColor?: string
}

const supDigits = ['⁰', '¹', '²', '³', '⁴', '⁵', '⁶', '⁷', '⁸', '⁹']
const toSup = (n: number) => String(n).split('').map((d) => supDigits[Number(d)] || d).join('')

export default function Editor({ content, onChange, toolbarPosition = 'top', documentTextColor = 'auto' }: Props) {
  const fileInput = useRef<HTMLInputElement>(null)
  const [showInsertMenu, setShowInsertMenu] = useState(false)
  const [toolbarExpanded, setToolbarExpanded] = useState(false)
  const [showHeadingMenu, setShowHeadingMenu] = useState(false)
  useEffect(() => {
    const handleOutside = (e: MouseEvent | TouchEvent) => {
      const target = e.target as HTMLElement | null
      if (!target) return
      if (!target.closest('.toolbar') && !target.closest('.heading-menu') && !target.closest('.heading-dropdown') && !target.closest('.toolbar-expand-btn')) {
        setShowHeadingMenu(false)
        setToolbarExpanded(false)
        setShowInsertMenu(false)
      }
    }
    document.addEventListener('mousedown', handleOutside)
    document.addEventListener('touchstart', handleOutside, { passive: true })
    return () => {
      document.removeEventListener('mousedown', handleOutside)
      document.removeEventListener('touchstart', handleOutside)
    }
  }, [])
  const longPressTimer = useRef<number | null>(null)
  const handleTouchStart = (e: React.TouchEvent) => {
    const target = e.target as HTMLElement
    // Se tocar em texto, parágrafo, título ou imagem, deixa a seleção nativa funcionar
    if (target.closest('p, h1, h2, h3, blockquote, li, .mt-res-img')) return
    longPressTimer.current = window.setTimeout(() => setShowInsertMenu(true), 550)
  }
  const handleTouchEnd = () => {
    if (longPressTimer.current) window.clearTimeout(longPressTimer.current)
  }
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
      const saved = window.localStorage.getItem('mobiletext_abnt_authors')
      return saved ? JSON.parse(saved) : []
    } catch {
      return []
    }
  })

  useEffect(() => {
    try {
      localStorage.setItem('mobiletext_abnt_authors', JSON.stringify(authors))
    } catch {
      // ignora erro de quota
    }
  }, [authors])

  const [pageNumPos, setPageNumPos] = useState<PageNumPosition>('top-right')
  const [showHelpModal, setShowHelpModal] = useState(false)
  const [showTableModal, setShowTableModal] = useState(false)
  const [tableRows, setTableRows] = useState(3)
  const [tableCols, setTableCols] = useState(3)
  const [tableHeaderRow, setTableHeaderRow] = useState(true)
  const [tableCellColor, setTableCellColor] = useState('#1f242d')

  const [selectedFont, setSelectedFont] = useState(FONT_LIST[0].value)
  const [fontSize, setFontSize] = useState(12)
  const [selectionMenu, setSelectionMenu] = useState<{ x: number; y: number } | null>(null)
  const [showFontPopover, setShowFontPopover] = useState(false)

  const editor = useEditor({
    extensions: [
      StarterKit,
      FontSize,
      FontFamily,
      Table.configure({ resizable: false }),
      TableRow,
      TableHeader,
      TableCell.extend({
        addAttributes() {
          return {
            ...this.parent?.(),
            backgroundColor: {
              default: null,
              parseHTML: (el: HTMLElement) => el.style.backgroundColor || null,
              renderHTML: (attrs: { backgroundColor?: string | null }) =>
                attrs.backgroundColor ? { style: `background-color: ${attrs.backgroundColor}` } : {},
            },
          }
        },
      }),
      PaginationPlus.configure({
        pageHeight: 1123,
        pageWidth: 794,
        pageGap: 24,
        pageGapBorderSize: 0,
        pageBreakBackground: 'var(--bg)',
        marginTop: 113,
        marginBottom: 76,
        marginLeft: 113,
        marginRight: 76,
        headerRight: '{page}',
        headerLeft: '',
        footerRight: '',
        footerLeft: '',
      }),
      Underline,
      ResizableImage.configure({ inline: false, allowBase64: true }),
      TextAlign.configure({ types: ['heading', 'paragraph'] }),
      Placeholder.configure({ placeholder: 'Comece a escrever seu documento...' }),
    ],
    content,
    editorProps: {
      attributes: { class: 'document-content', spellcheck: 'true' },
    },
    onUpdate: ({ editor }) => onChange(editor.getJSON() as Record<string, unknown>),
    onSelectionUpdate: ({ editor }) => {
      const { from, to } = editor.state.selection
      if (from === to) {
        setSelectionMenu(null)
        return
      }
      const domSel = window.getSelection()
      if (!domSel || domSel.rangeCount === 0) return
      // Nunca abre o menu de fonte quando estiver clicando/editando uma imagem
          const activeNode = editor.state.selection as any
          if (
            document.body.classList.contains('mt-img-editing') ||
            activeNode?.node?.type?.name === 'image' ||
            (domSel.anchorNode && (domSel.anchorNode instanceof Element ? domSel.anchorNode : domSel.anchorNode.parentElement)?.closest('.mt-res-img'))
          ) {
            setSelectionMenu(null)
            return
          }
          const rect = domSel.getRangeAt(0).getBoundingClientRect()
      if (rect.width === 0 && rect.height === 0) return
      const attrs = editor.getAttributes('textStyle') as { fontSize?: string; fontFamily?: string }
      if (attrs.fontSize) {
        const parsed = parseFloat(attrs.fontSize)
        if (Number.isFinite(parsed)) setFontSize(parsed)
      } else {
        const domNode = domSel.anchorNode?.parentElement
        if (domNode) {
          const px = parseFloat(window.getComputedStyle(domNode).fontSize)
          if (Number.isFinite(px)) setFontSize(Math.round(px * 0.75))
        }
      }
      if (attrs.fontFamily) setSelectedFont(attrs.fontFamily)
      setSelectionMenu({ x: rect.left + rect.width / 2, y: Math.max(76, Math.min(window.innerHeight - 64, rect.top > 0 ? rect.top - 8 : rect.bottom + 44)) })
    },
  })

  useEffect(() => {
    if (!editor) return
    const extraBottom = authors.length > 0 ? 50 + authors.length * 22 : 0
    if (editor.commands.updateMargins) {
      editor.commands.updateMargins({ top: 113, bottom: 76 + extraBottom, left: 113, right: 76 })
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
    editor.chain().focus().setFontFamily(fontValue).run()
  }

  const applyFontSize = (nextSize: number) => {
    const clamped = Math.max(6, Math.min(72, Number.isFinite(nextSize) ? nextSize : 12))
    setFontSize(clamped)
    if (!editor) return
    editor.chain().focus().setMark('textStyle', { fontSize: `${clamped}pt` }).run()
  }

  const addImage = useCallback((file?: File) => {
    if (!file || !editor || !file.type.startsWith('image/')) return
    const reader = new FileReader()
    reader.onload = () => {
      if (typeof reader.result !== 'string') return
      const img = new window.Image()
      img.onload = () => {
        const maxW = 900
        const scale = Math.min(1, maxW / img.width)
        const canvas = document.createElement('canvas')
        canvas.width = Math.round(img.width * scale)
        canvas.height = Math.round(img.height * scale)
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
        ? `<blockquote><p>${citText.trim()} (${authorCap}, ${citYear.trim()}${pagePart}).</p></blockquote><p></p>`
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

  const saveAuthors = (next: AuthorItem[]) => {
    setAuthors(next)
    try {
      window.localStorage.setItem('mobiletext_abnt_authors', JSON.stringify(next))
    } catch {
      // ignora erro de armazenamento
    }
  }

  const removeAuthor = (idx: number) => {
    const target = authors[idx]
    if (editor && target) {
      // Procura e remove o parágrafo com o nome do autor no texto do documento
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
    saveAuthors(authors.filter((_, i) => i !== idx))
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
      saveAuthors(authors.map((item, i) => (i === editingAuthorIdx ? { name: authName.trim(), biodata: authBiodata.trim() } : item)))
    } else {
      const supLabel = toSup(authors.length + 1)
      const nameHtml = `<p style="text-align: right; text-indent: 0; font-size: 12pt; line-height: 1.5; margin: 0 0 2pt;"><strong>${authName.trim()}</strong>${supLabel}</p>`
      // Encontra o título ou o último autor já inserido para colocar sempre logo abaixo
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
      if (authBiodata.trim()) saveAuthors([...authors, { name: authName.trim(), biodata: authBiodata.trim() }])
      window.setTimeout(() => editor.commands.focus('end'), 60)
    }
    setAuthName(''); setAuthBiodata(''); setEditingAuthorIdx(null); setShowAuthorModal(false)
  }

  const insertSummary = () => {
    if (!editor) return
    const items: string[] = []
    editor.state.doc.descendants((node) => {
      if (node.type.name === 'heading') {
        const text = node.textContent.trim()
        if (text) {
          const isSub = node.attrs.level > 1
          items.push(`<p style="text-indent: 0; margin-left: ${isSub ? '1cm' : '0'}; font-weight: ${isSub ? '400' : '700'};">${text}</p>`)
        }
      }
    })
    const tocBody = items.length ? items.join('') : '<p style="text-indent: 0;"><em>Adicione seções (Título 1 / Título 2) no texto e insira o sumário novamente.</em></p>'
    editor.chain().focus().insertContent(`<h1 style="text-align: center;">SUMÁRIO</h1>${tocBody}<p></p>`).run()
    setShowInsertMenu(false)
  }

  if (!editor) return null

  const tools = [
    { label: 'Desfazer', icon: Undo2, action: () => editor.chain().focus().undo().run(), disabled: !editor.can().undo() },
    { label: 'Refazer', icon: Redo2, action: () => editor.chain().focus().redo().run(), disabled: !editor.can().redo() },
    { label: 'Negrito', icon: Bold, action: () => editor.chain().focus().toggleBold().run(), active: editor.isActive('bold') },
    { label: 'Itálico', icon: Italic, action: () => editor.chain().focus().toggleItalic().run(), active: editor.isActive('italic') },
    { label: 'Sublinhado', icon: UnderlineIcon, action: () => editor.chain().focus().toggleUnderline().run(), active: editor.isActive('underline') },
    { label: 'Tachado', icon: Strikethrough, action: () => editor.chain().focus().toggleStrike().run(), active: editor.isActive('strike') },
    { label: 'Lista', icon: List, action: () => editor.chain().focus().toggleBulletList().run(), active: editor.isActive('bulletList') },
    { label: 'Lista numerada', icon: ListOrdered, action: () => editor.chain().focus().toggleOrderedList().run(), active: editor.isActive('orderedList') },
    { label: 'Citação', icon: Quote, action: () => editor.chain().focus().toggleBlockquote().run(), active: editor.isActive('blockquote') },
    { label: 'Alinhar à esquerda', icon: AlignLeft, action: () => editor.chain().focus().setTextAlign('left').run() },
    { label: 'Centralizar', icon: AlignCenter, action: () => editor.chain().focus().setTextAlign('center').run() },
    { label: 'Alinhar à direita', icon: AlignRight, action: () => editor.chain().focus().setTextAlign('right').run() },
    { label: 'Justificar', icon: AlignJustify, action: () => editor.chain().focus().setTextAlign('justify').run(), active: editor.isActive({ textAlign: 'justify' }) },
  ]

  return (
    <div className={`editor-shell toolbar-${toolbarPosition}`}>
      <div className={`toolbar${toolbarExpanded ? ' is-expanded' : ''}`} role="toolbar" aria-label="Formatação do texto">
        <button
          type="button"
          className="tool-button toolbar-expand-btn"
          aria-label={toolbarExpanded ? 'Recolher opções' : 'Expandir opções'}
          onClick={() => setToolbarExpanded(v => !v)}
          title={toolbarExpanded ? 'Recolher barra' : 'Mais opções'}
        >
          {toolbarExpanded ? '▲' : '▼'}
        </button>
                <div className="heading-dropdown">
          <button
            type="button"
            className="toolbar-select heading-trigger"
            aria-label="Estilo do texto"
            onClick={() => setShowHeadingMenu(v => !v)}
          >
            <span>
              {editor.isActive('heading', { level: 1 }) ? 'Título 1' :
               editor.isActive('heading', { level: 2 }) ? 'Título 2' :
               editor.isActive('heading', { level: 3 }) ? 'Subtítulo' : 'Normal'}
            </span>
            <span className="heading-caret">▾</span>
          </button>
          {showHeadingMenu && (
            <div className="heading-menu" role="menu">
              <button
                type="button"
                className={editor.isActive('paragraph') && !editor.isActive('heading') ? 'active' : ''}
                onClick={() => { editor.chain().focus().setParagraph().run(); setShowHeadingMenu(false) }}
              >
                <span className="hm-normal">Texto normal</span>
                <span className="hm-size">12pt</span>
              </button>
              <button
                type="button"
                className={editor.isActive('heading', { level: 1 }) ? 'active' : ''}
                onClick={() => { editor.chain().focus().setHeading({ level: 1 }).run(); setShowHeadingMenu(false) }}
              >
                <span className="hm-h1">Título 1</span>
                <span className="hm-size">14pt · Negrito</span>
              </button>
              <button
                type="button"
                className={editor.isActive('heading', { level: 2 }) ? 'active' : ''}
                onClick={() => { editor.chain().focus().setHeading({ level: 2 }).run(); setShowHeadingMenu(false) }}
              >
                <span className="hm-h2">Título 2</span>
                <span className="hm-size">13pt · Negrito</span>
              </button>
              <button
                type="button"
                className={editor.isActive('heading', { level: 3 }) ? 'active' : ''}
                onClick={() => { editor.chain().focus().setHeading({ level: 3 }).run(); setShowHeadingMenu(false) }}
              >
                <span className="hm-h3">Subtítulo</span>
                <span className="hm-size">12pt · Destaque</span>
              </button>
            </div>
          )}
        </div>
        {tools.map(({ label, icon: Icon, action, active, disabled }) => (
          <button key={label} className={`tool-button ${active ? 'active' : ''}`} title={label} aria-label={label} disabled={disabled} onClick={action}>
            <Icon size={18} />
          </button>
        ))}

        {/* Seletor de Fonte + Controle de Tamanho (- / número / +) na barra superior */}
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
          className="tool-button"
          title="Fonte e tamanho"
          aria-label="Fonte e tamanho"
          onClick={() => setShowFontPopover((v) => !v)}
          style={{ fontSize: 12, fontWeight: 700 }}
        >
          Aa
        </button>
        <button className="tool-button" title="Inserir imagem" aria-label="Inserir imagem" onClick={() => fileInput.current?.click()}>
          <ImagePlus size={18} />
        </button>
        <button className="tool-button" title="Inserir elemento ABNT" aria-label="Inserir elemento ABNT" onClick={() => setShowInsertMenu(true)}>
          <Plus size={18} />
        </button>
        <button className="tool-button" title="Ajuda ABNT" aria-label="Ajuda ABNT" onClick={() => setShowHelpModal(true)}>
          <HelpCircle size={18} />
        </button>
        <input ref={fileInput} hidden type="file" accept="image/*" onChange={(event) => { addImage(event.target.files?.[0]); event.target.value = '' }} />
      </div>

      {/* Popover de Fonte e Tamanho (abre para dentro da tela, ideal para barra lateral e mobile) */}
      {showFontPopover && (
        <div className="abnt-font-popover">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <strong style={{ fontSize: 11 }}>Fonte e tamanho</strong>
            <button type="button" className="plain-icon" style={{ width: 22, height: 22 }} onClick={() => setShowFontPopover(false)}>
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

      {/* Menu flutuante ao selecionar texto no corpo */}
      {selectionMenu && (
        <div
          className="abnt-bubble-menu"
          style={{ left: selectionMenu.x, top: selectionMenu.y }}
          
        >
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

      <div className="page-viewport" onTouchStart={handleTouchStart} onTouchEnd={handleTouchEnd} onTouchMove={handleTouchEnd}>
        <div
          className="paper"
          style={{
            fontFamily: selectedFont,
            '--document-text-color': documentTextColor === 'auto' ? 'var(--editor-auto-text)' : documentTextColor,
          } as React.CSSProperties}
        >
          {editor.isActive('table') && (
            <div className="abnt-table-bar">
              <button type="button" onClick={() => editor.chain().focus().addRowBefore().run()}>+ Linha ↑</button>
              <button type="button" onClick={() => editor.chain().focus().addRowAfter().run()}>+ Linha ↓</button>
              <button type="button" onClick={() => editor.chain().focus().deleteRow().run()}>− Linha</button>
              <button type="button" onClick={() => editor.chain().focus().addColumnBefore().run()}>+ Col ←</button>
              <button type="button" onClick={() => editor.chain().focus().addColumnAfter().run()}>+ Col →</button>
              <button type="button" onClick={() => editor.chain().focus().deleteColumn().run()}>− Col</button>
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
              <button type="button" onClick={() => fileInput.current?.click()}>🖼️ Img</button>
              <button type="button" onClick={() => editor.chain().focus().deleteTable().run()} style={{ color: '#f87171' }}>🗑 Tabela</button>
            </div>
          )}
          <div
            onPointerDownCapture={(e) => {
              const t = e.target as HTMLElement
              if (t.closest?.('.rm-page-header, .rm-page-footer, .rm-pagination-gap, .rm-page-break-gap, .page-break-gap, .rm-page-break')) {
                e.preventDefault()
                e.stopPropagation()
              }
            }}
            onMouseDownCapture={(e) => {
              const t = e.target as HTMLElement
              if (t.closest?.('.rm-page-header, .rm-page-footer, .rm-pagination-gap, .rm-page-break-gap, .page-break-gap, .rm-page-break')) {
                e.preventDefault()
                e.stopPropagation()
              }
            }}
            onClickCapture={(e) => {
              const t = e.target as HTMLElement
              if (t.closest?.('.rm-page-header, .rm-page-footer, .rm-pagination-gap, .rm-page-break-gap, .page-break-gap, .rm-page-break')) {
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

      {showInsertMenu && (
        <div className="abnt-modal-backdrop" onClick={() => setShowInsertMenu(false)}>
          <div className="abnt-modal" onClick={(e) => e.stopPropagation()}>
            <div className="abnt-modal-header">
              <strong>Inserir elemento ABNT</strong>
              <button type="button" className="plain-icon" onClick={() => setShowInsertMenu(false)}><X size={18} /></button>
            </div>
            <div className="abnt-menu-grid">
              <button type="button" onClick={() => { editor.chain().focus().insertContent('<h1 style="text-align: center;">TÍTULO DO ARTIGO</h1>').run(); setShowInsertMenu(false) }}>Título (Centralizado)</button>
              <button type="button" onClick={() => { editor.chain().focus().insertContent('<h2>1 SEÇÃO PRIMÁRIA</h2>').run(); setShowInsertMenu(false) }}>Seção Primária</button>
              <button type="button" onClick={insertSummary}>Sumário (NBR 6027)</button>
              <button type="button" onClick={() => {
                editor.chain().focus().insertContent(
                  '<p class="abnt-resumo" style="text-indent: 0; line-height: 1.15; text-align: justify;"><strong>RESUMO:</strong> Escreva aqui o resumo em parágrafo único, sem recuo e com espaçamento simples.</p>' +
                  '<p class="abnt-palavras-chave" style="text-indent: 0; line-height: 1.15; text-align: justify;"><strong>Palavras-chave:</strong> Palavra 1; Palavra 2; Palavra 3.</p><p></p>'
                ).run()
                setShowInsertMenu(false)
              }}>Resumo + Palavras-chave</button>
              <button type="button" onClick={() => {
                editor.chain().focus().insertContent(
                  '<h1 style="text-align: center;">REFERÊNCIAS</h1>' +
                  '<p class="abnt-referencia" style="text-indent: 0; text-align: left; line-height: 1.15;">SOBRENOME, Nome. <strong>Título da obra</strong>. Cidade: Editora, ano.</p>'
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
        <div className="abnt-modal-backdrop" onClick={() => setShowHelpModal(false)}>
          <div className="abnt-modal" onClick={(e) => e.stopPropagation()}>
            <div className="abnt-modal-header">
              <strong>Central de Ajuda ABNT</strong>
              <button type="button" className="plain-icon" onClick={() => setShowHelpModal(false)}><X size={18} /></button>
            </div>
            <div className="abnt-help-body">
              <p><strong>Fontes e Tamanho:</strong> Selecione qualquer trecho do texto para abrir o menu flutuante com a lista de fontes e o controle <strong>− / tamanho / +</strong> (ou use a barra superior).</p>
              <p><strong>Impressão sem “localhost”:</strong> Na janela de imprimir, abra <em>Mais definições</em> e desmarque <strong>Cabeçalhos e rodapés</strong>.</p>
              <p><strong>Editar Biodata:</strong> Toque diretamente na biodata no canto inferior esquerdo da Página 1 (ou em <em>Autor e Biodata</em> no botão <strong>+</strong>).</p>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}













