import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeft, BookOpen, FilePlus2, FileText, HelpCircle, Moon, Plus, Search, Settings2, Sparkles, Sun, Trash2, X, Palette, Check, Download } from 'lucide-react'
import Editor from './editor/Editor'
import HelpModal from './editor/HelpModal'
import ExportModal from './editor/ExportModal'
import { DOCUMENT_TEMPLATES, type DocumentTemplate } from './data/templates'
import { deleteDocument, getDocument, getDocuments, saveDocument } from './db/documents'
import type { DocumentRecord } from './types'
import appLogo from './assets/app-logo.png'
import './styles.css'

declare global {
  interface Window {
    __mobileTextHandleBack?: () => boolean
    __mobileTextKeyboardChange?: (visible: boolean, heightPx: number) => void
    MobileTextAndroid?: {
      setSystemBarsTheme?: (isDark: boolean) => void
      setOverlayOpen?: (open: boolean) => void
      dismissSelectionOverlay?: () => void
      isNativeExportAvailable?: () => boolean
      saveFile?: (base64Data: string, fileName: string, mimeType: string, callbackId: string) => void
      shareFile?: (base64Data: string, fileName: string, mimeType: string, callbackId: string) => void
    }
  }
}

const emptyContent = { type: 'doc', content: [{ type: 'paragraph' }] }
const makeId = () => globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(16).slice(2)}`
const ACCENT_KEY = 'mobiletext-accent'
const THEME_KEY = 'mobiletext-theme'
const WALLPAPER_KEY = 'mobiletext-wallpaper'
const WALLPAPER_WASH_KEY = 'mobiletext-wallpaper-wash'
const WALLPAPER_INTENSITY_KEY = 'mobiletext-wallpaper-intensity'
const FONT_KEY = 'mobiletext-font'
const TOOLBAR_KEY = 'mobiletext-toolbar'
const DOCUMENT_TEXT_COLOR_KEY = 'mobiletext-document-text-color'

function getHexLuminance(hex: string): number | null {
  const clean = hex.trim().replace(/^#/, '')
  let r: number
  let g: number
  let b: number
  if (clean.length === 3) {
    r = parseInt(clean[0] + clean[0], 16)
    g = parseInt(clean[1] + clean[1], 16)
    b = parseInt(clean[2] + clean[2], 16)
  } else if (clean.length === 6) {
    r = parseInt(clean.slice(0, 2), 16)
    g = parseInt(clean.slice(2, 4), 16)
    b = parseInt(clean.slice(4, 6), 16)
  } else {
    return null
  }
  if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) return null
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255
}

function isLowContrastForTheme(color: string, isDark: boolean): boolean {
  if (!color || color === 'auto') return false
  const lum = getHexLuminance(color)
  if (lum === null) return false
  return isDark ? lum < 0.28 : lum > 0.68
}

function loadInitialWallpaperIntensity(): number {
  const savedIntensity = localStorage.getItem(WALLPAPER_INTENSITY_KEY)
  if (savedIntensity !== null) {
    const num = Number(savedIntensity)
    if (!Number.isNaN(num)) return Math.min(100, Math.max(0, Math.round(num)))
  }
  // Migração suave da configuração antiga (onde o valor antigo era invertido e estourava para branco)
  const legacyWash = localStorage.getItem(WALLPAPER_WASH_KEY)
  if (legacyWash !== null) {
    const num = Number(legacyWash)
    if (!Number.isNaN(num)) {
      if (num >= 0.88) return 45
      return Math.min(100, Math.max(10, Math.round((1 - num) * 100)))
    }
  }
  return 45
}

export default function App() {
  const [documents, setDocuments] = useState<DocumentRecord[]>([])
  const [current, setCurrent] = useState<DocumentRecord | null>(null)
  const [search, setSearch] = useState('')
  const [dark, setDark] = useState(() => localStorage.getItem(THEME_KEY) === 'dark')
  const [accent, setAccent] = useState(() => localStorage.getItem(ACCENT_KEY) || '#343a36')
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [wallpaper, setWallpaper] = useState(() => localStorage.getItem(WALLPAPER_KEY) || '')
  const [wallpaperIntensity, setWallpaperIntensity] = useState<number>(loadInitialWallpaperIntensity)
  const [font, setFont] = useState(() => localStorage.getItem(FONT_KEY) || 'Times New Roman')
  const [toolbarPosition, setToolbarPosition] = useState(() => localStorage.getItem(TOOLBAR_KEY) || 'top')
  const [documentTextColor, setDocumentTextColor] = useState(() => {
    const savedColor = localStorage.getItem(DOCUMENT_TEXT_COLOR_KEY) || 'auto'
    const initialDark = localStorage.getItem(THEME_KEY) === 'dark'
    if (savedColor !== 'auto' && isLowContrastForTheme(savedColor, initialDark)) {
      return 'auto'
    }
    return savedColor
  })
  const [exportMenuOpen, setExportMenuOpen] = useState(false)
  const [templatesOpen, setTemplatesOpen] = useState(false)
  const [homeHelpOpen, setHomeHelpOpen] = useState(false)
  const [saveState, setSaveState] = useState('Salvo neste dispositivo')

  const isDirtyRef = useRef(false)
  const currentRef = useRef<DocumentRecord | null>(null)
  const settingsOpenRef = useRef(false)
  const exportMenuOpenRef = useRef(false)
  const templatesOpenRef = useRef(false)
  const homeHelpOpenRef = useRef(false)
  const searchRef = useRef('')
  const editorBackHandlerRef = useRef<(() => boolean) | null>(null)

  currentRef.current = current
  settingsOpenRef.current = settingsOpen
  exportMenuOpenRef.current = exportMenuOpen
  templatesOpenRef.current = templatesOpen
  homeHelpOpenRef.current = homeHelpOpen
  searchRef.current = search

  const refresh = useCallback(async () => setDocuments(await getDocuments()), [])
  useEffect(() => { void refresh() }, [refresh])

  // Trava a rolagem externa quando o editor está aberto (impede o teclado de empurrar o cabeçalho para fora)
  useEffect(() => {
    const inEditor = Boolean(current)
    document.documentElement.classList.toggle('in-editor', inEditor)
    if (inEditor) {
      window.scrollTo(0, 0)
      const rootEl = document.getElementById('root')
      if (rootEl) rootEl.scrollTop = 0
    }
    return () => {
      document.documentElement.classList.remove('in-editor')
    }
  }, [current])

  // Sincroniza o tema claro/escuro no <html>, <body>, meta theme-color e barras do sistema Android
  useEffect(() => {
    const root = document.documentElement
    root.classList.toggle('theme-dark', dark)
    root.classList.toggle('theme-light', !dark)
    document.body.classList.toggle('theme-dark', dark)
    document.body.classList.toggle('theme-light', !dark)

    const metaTheme = document.querySelector('meta[name="theme-color"]')
    if (metaTheme) {
      metaTheme.setAttribute('content', dark ? '#141614' : '#ffffff')
    }

    try {
      window.MobileTextAndroid?.setSystemBarsTheme?.(dark)
    } catch {
      // ignora fora do WebView Android
    }
  }, [dark])

  useEffect(() => {
    localStorage.setItem(THEME_KEY, dark ? 'dark' : 'light')
    localStorage.setItem(ACCENT_KEY, accent)
    localStorage.setItem(WALLPAPER_KEY, wallpaper)
    localStorage.setItem(WALLPAPER_INTENSITY_KEY, String(wallpaperIntensity))
    localStorage.setItem(FONT_KEY, font)
    localStorage.setItem(TOOLBAR_KEY, toolbarPosition)
    localStorage.setItem(DOCUMENT_TEXT_COLOR_KEY, documentTextColor)
  }, [dark, accent, wallpaper, wallpaperIntensity, font, toolbarPosition, documentTextColor])

  const handleThemeChange = useCallback((nextDark: boolean) => {
    setDark(nextDark)
    setDocumentTextColor((prev) => {
      if (prev !== 'auto' && isLowContrastForTheme(prev, nextDark)) {
        return 'auto'
      }
      return prev
    })
  }, [])

  // Salva apenas quando houve edição real (evita gravar novamente logo ao abrir)
  useEffect(() => {
    if (!current || !isDirtyRef.current) return
    const docToSave = current
    const timeout = window.setTimeout(async () => {
      await saveDocument(docToSave)
      isDirtyRef.current = false
      setSaveState('Salvo neste dispositivo')
      await refresh()
    }, 500)
    return () => window.clearTimeout(timeout)
  }, [current, refresh])

  // Dispensa a barra/alças nativas de seleção do Android quando Exportar, Personalização ou Modais abrem
  useEffect(() => {
    const appOverlayOpen = exportMenuOpen || settingsOpen || templatesOpen || homeHelpOpen
    if (appOverlayOpen) {
      try {
        window.getSelection()?.removeAllRanges()
        if (document.activeElement instanceof HTMLElement) {
          document.activeElement.blur()
        }
      } catch {
        // ignora
      }
    }
    try {
      window.MobileTextAndroid?.setOverlayOpen?.(appOverlayOpen)
    } catch {
      // ignora
    }
  }, [exportMenuOpen, settingsOpen, templatesOpen, homeHelpOpen])

  const closeCurrentDocument = useCallback(async () => {
    const activeDoc = currentRef.current
    if (!activeDoc) return
    if (isDirtyRef.current) {
      await saveDocument(activeDoc)
      isDirtyRef.current = false
    }
    setExportMenuOpen(false)
    setCurrent(null)
    await refresh()
  }, [refresh])

  // Integração com o botão/gesto Voltar do Android (MainActivity) e botão Voltar do navegador
  useEffect(() => {
    window.__mobileTextHandleBack = () => {
      if (homeHelpOpenRef.current) {
        setHomeHelpOpen(false)
        return true
      }
      if (templatesOpenRef.current) {
        setTemplatesOpen(false)
        return true
      }
      if (settingsOpenRef.current) {
        setSettingsOpen(false)
        return true
      }
      if (exportMenuOpenRef.current) {
        setExportMenuOpen(false)
        return true
      }
      if (editorBackHandlerRef.current && editorBackHandlerRef.current()) {
        return true
      }
      if (currentRef.current) {
        void closeCurrentDocument()
        return true
      }
      if (searchRef.current) {
        setSearch('')
        return true
      }
      return false
    }
    return () => {
      delete window.__mobileTextHandleBack
    }
  }, [closeCurrentDocument])

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      if (homeHelpOpenRef.current) {
        setHomeHelpOpen(false)
        return
      }
      if (templatesOpenRef.current) {
        setTemplatesOpen(false)
        return
      }
      if (settingsOpenRef.current) {
        setSettingsOpen(false)
        return
      }
      if (exportMenuOpenRef.current) {
        setExportMenuOpen(false)
        return
      }
      editorBackHandlerRef.current?.()
    }
    const onPopState = () => {
      if (currentRef.current) {
        void closeCurrentDocument()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('popstate', onPopState)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('popstate', onPopState)
    }
  }, [closeCurrentDocument])

  const registerEditorBackHandler = useCallback((handler: () => boolean) => {
    editorBackHandlerRef.current = handler
  }, [])

  const openEditorWithHistory = (doc: DocumentRecord) => {
    isDirtyRef.current = false
    setSaveState('Salvo neste dispositivo')
    setCurrent(doc)
    try {
      window.history.pushState({ docId: doc.id }, '')
    } catch {
      // ignora
    }
  }

  const createDocument = async () => {
    const now = Date.now()
    const document: DocumentRecord = { id: makeId(), title: 'Documento sem título', content: emptyContent, createdAt: now, updatedAt: now }
    await saveDocument(document)
    await refresh()
    openEditorWithHistory(document)
  }

  const createDocumentFromTemplate = async (template: DocumentTemplate) => {
    if (currentRef.current && isDirtyRef.current) {
      await saveDocument(currentRef.current)
      isDirtyRef.current = false
    }
    const now = Date.now()
    const id = makeId()
    const clonedContent = JSON.parse(JSON.stringify(template.content)) as Record<string, unknown>
    if (template.authors && template.authors.length > 0) {
      try {
        window.localStorage.setItem(`mobiletext_abnt_authors_${id}`, JSON.stringify(template.authors))
      } catch {
        // ignora erro de quota
      }
    }
    const document: DocumentRecord = {
      id,
      title: template.defaultTitle,
      content: clonedContent,
      createdAt: now,
      updatedAt: now,
    }
    await saveDocument(document)
    await refresh()
    setTemplatesOpen(false)
    setHomeHelpOpen(false)
    openEditorWithHistory(document)
  }

  const openDocument = async (id: string) => {
    const document = await getDocument(id)
    if (document) openEditorWithHistory(document)
  }

  const removeDocument = async (id: string) => {
    if (!window.confirm('Excluir este documento? Essa ação não pode ser desfeita.')) return
    await deleteDocument(id)
    if (current?.id === id) setCurrent(null)
    await refresh()
  }

  const printDocument = () => {
    setExportMenuOpen(false)
    document.documentElement.dataset.exportMode = 'a4'
    const cleanup = () => {
      delete document.documentElement.dataset.exportMode
      window.removeEventListener('afterprint', cleanup)
    }
    window.addEventListener('afterprint', cleanup)
    window.setTimeout(() => window.print(), 80)
  }

  const filtered = useMemo(() => documents.filter((doc) => doc.title.toLowerCase().includes(search.toLowerCase())), [documents, search])

  // Calcula transparências do véu sobre o papel de parede conforme a intensidade (0% = sutil, 100% = imagem vívida)
  const intensityRatio = Math.min(1, Math.max(0, wallpaperIntensity / 100))
  const workspaceWallpaperWash = wallpaper ? Number((0.9 - intensityRatio * 0.78).toFixed(3)) : 1
  const homeWallpaperWash = wallpaper
    ? Number((dark ? 0.9 - intensityRatio * 0.65 : 0.92 - intensityRatio * 0.42).toFixed(3))
    : 1
  const paperWallpaperWash = wallpaper
    ? Number((dark ? 0.96 - intensityRatio * 0.34 : 0.98 - intensityRatio * 0.3).toFixed(3))
    : 1
  const textColorHasLowContrast = documentTextColor !== 'auto' && isLowContrastForTheme(documentTextColor, dark)

  const appClasses = [
    'app',
    dark ? 'theme-dark' : 'theme-light',
    current ? 'is-editor' : 'is-home',
    wallpaper ? 'has-wallpaper' : '',
  ].filter(Boolean).join(' ')

  return (
    <main
      className={appClasses}
      style={{
        '--user-accent': accent,
        '--wallpaper-image': wallpaper ? `url("${wallpaper}")` : 'none',
        '--wallpaper-wash': workspaceWallpaperWash,
        '--home-wallpaper-wash': homeWallpaperWash,
        '--paper-wallpaper-wash': paperWallpaperWash,
        '--document-font': font,
      } as React.CSSProperties}
    >
      {current ? (
        <section className="workspace">
          <header className="editor-header">
            <button className="plain-icon" aria-label="Voltar aos documentos" onClick={() => { void closeCurrentDocument() }}>
              <ArrowLeft size={19} />
            </button>
            <div className="editor-heading">
              <input
                className="document-title"
                value={current.title}
                aria-label="Nome do documento"
                onChange={(event) => {
                  const title = event.target.value
                  isDirtyRef.current = true
                  setSaveState((prev) => (prev === 'Salvando...' ? prev : 'Salvando...'))
                  setCurrent((doc) => doc ? { ...doc, title, updatedAt: Date.now() } : doc)
                }}
              />
              <span className="save-state"><span className="save-indicator" />{saveState}</span>
            </div>
            <div className="export-control">
              <button
                className="export-trigger"
                aria-expanded={exportMenuOpen}
                onClick={() => {
                  setSettingsOpen(false)
                  setExportMenuOpen(true)
                }}
              >
                <Download size={16} />
                <span>Exportar</span>
              </button>
            </div>
            <button
              className="plain-icon"
              aria-label="Configurações de aparência"
              onClick={() => { setExportMenuOpen(false); setSettingsOpen(true) }}
            >
              <Settings2 size={19} />
            </button>
          </header>
          <Editor
            key={current.id}
            docId={current.id}
            content={current.content}
            onChange={(content) => {
              isDirtyRef.current = true
              setSaveState((prev) => (prev === 'Salvando...' ? prev : 'Salvando...'))
              setCurrent((doc) => doc ? { ...doc, content, updatedAt: Date.now() } : doc)
            }}
            toolbarPosition={toolbarPosition}
            documentTextColor={documentTextColor}
            documentFont={font}
            onRegisterBackHandler={registerEditorBackHandler}
            onCreateFromTemplate={(tpl) => void createDocumentFromTemplate(tpl)}
          />
        </section>
      ) : (
        <section className="home">
          <header className="home-header">
            <div className="brand-lockup">
              <img className="brand-logo" src={appLogo} alt="MobileText" />
              <span className="brand-name">mobiletext</span>
              <span className="brand-divider" />
              <span className="eyebrow">ESCRITA LOCAL</span>
            </div>
            <div className="home-header-actions">
              <button
                className="plain-icon"
                aria-label="Guia acadêmico e ajuda ABNT"
                title="Guia acadêmico e ajuda ABNT"
                onClick={() => setHomeHelpOpen(true)}
              >
                <HelpCircle size={19} />
              </button>
              <button
                className="plain-icon"
                aria-label="Personalizar aparência"
                onClick={() => { setExportMenuOpen(false); setSettingsOpen(true) }}
              >
                <Settings2 size={19} />
              </button>
            </div>
          </header>
          <section className="home-intro">
            <div>
              <p className="section-kicker">SEU ESPAÇO DE TRABALHO</p>
              <h1>Documentos</h1>
              <p className="intro-copy">Escreva e organize seus textos. Tudo permanece neste dispositivo.</p>
            </div>
            <div className="home-actions">
              <button className="secondary-button" onClick={() => setTemplatesOpen(true)}>
                <Sparkles size={16} />
                <span>Modelos de exemplo</span>
              </button>
              <button className="create-button" onClick={() => void createDocument()}>
                <Plus size={18} strokeWidth={2} />
                <span>Novo documento</span>
              </button>
            </div>
          </section>
          <div className="document-tools">
            <label className="search-field">
              <Search size={17} />
              <input placeholder="Buscar documentos" value={search} onChange={(event) => setSearch(event.target.value)} />
              {search && (
                <button className="clear-search" aria-label="Limpar busca" onClick={() => setSearch('')}>
                  <X size={15} />
                </button>
              )}
            </label>
            <span className="document-count">{filtered.length} {filtered.length === 1 ? 'documento' : 'documentos'}</span>
          </div>
          {filtered.length ? (
            <div className="document-list">
              <div className="document-list-head">
                <span>DOCUMENTO</span>
                <span>ÚLTIMA ALTERAÇÃO</span>
                <span />
              </div>
              {filtered.map((doc) => (
                <article className="document-row" key={doc.id}>
                  <button className="document-open" onClick={() => void openDocument(doc.id)}>
                    <FileText size={18} strokeWidth={1.6} />
                    <strong>{doc.title || 'Documento sem título'}</strong>
                  </button>
                  <time>{new Date(doc.updatedAt).toLocaleDateString('pt-BR')}</time>
                  <button className="row-action" aria-label={`Excluir ${doc.title}`} onClick={() => void removeDocument(doc.id)}>
                    <Trash2 size={16} />
                  </button>
                </article>
              ))}
            </div>
          ) : (
            <div className="empty-state">
              <FilePlus2 size={29} strokeWidth={1.2} />
              <h2>{search ? 'Nenhum documento encontrado' : 'Comece com uma página em branco'}</h2>
              <p>{search ? 'Experimente outro termo de busca.' : 'Crie seu primeiro documento. Ele será salvo automaticamente neste aparelho.'}</p>
              {!search && (
                <div className="empty-state-actions">
                  <button className="text-action" onClick={() => void createDocument()}>
                    Criar documento <span>→</span>
                  </button>
                  <button className="text-action is-subtle" onClick={() => setTemplatesOpen(true)}>
                    Abrir página de exemplo ABNT <span>→</span>
                  </button>
                </div>
              )}
            </div>
          )}
          <footer className="home-footer">
            <span><i className="status-dot" />Armazenamento local ativo</span>
            <span>Seus arquivos não saem deste aparelho.</span>
          </footer>
        </section>
      )}

      {templatesOpen && (
        <div className="abnt-modal-backdrop" onClick={() => setTemplatesOpen(false)}>
          <div className="abnt-modal help-modal" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-labelledby="templates-modal-title">
            <div className="abnt-modal-header">
              <div className="help-title-lockup">
                <BookOpen size={18} />
                <strong id="templates-modal-title">Páginas de Exemplo e Tutoriais</strong>
              </div>
              <button type="button" className="plain-icon" aria-label="Fechar modelos" onClick={() => setTemplatesOpen(false)}>
                <X size={18} />
              </button>
            </div>
            <p className="help-intro">
              Escolha um gênero acadêmico para abrir um documento completo, já formatado na ABNT e com explicações práticas dentro da própria folha.
            </p>
            <div className="help-scroll-area">
              <div className="template-list">
                {DOCUMENT_TEMPLATES.map((tpl) => (
                  <article key={tpl.id} className="template-card">
                    <div className="template-card-head">
                      <strong>{tpl.name}</strong>
                      <span className="template-badge">{tpl.badge}</span>
                    </div>
                    <p>{tpl.subtitle}</p>
                    <div className="template-tags">
                      {tpl.tags.map((tag) => (
                        <span key={tag}>{tag}</span>
                      ))}
                    </div>
                    <button
                      type="button"
                      className="template-use-btn"
                      onClick={() => void createDocumentFromTemplate(tpl)}
                    >
                      <FilePlus2 size={15} />
                      <span>Criar documento com este exemplo</span>
                    </button>
                  </article>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {exportMenuOpen && current && (
        <ExportModal
          docId={current.id}
          title={current.title}
          content={current.content}
          fontFamily={font}
          onClose={() => setExportMenuOpen(false)}
          onPrintBrowser={printDocument}
        />
      )}

      {homeHelpOpen && (
        <HelpModal
          onClose={() => setHomeHelpOpen(false)}
          onCreateTemplate={(tpl) => void createDocumentFromTemplate(tpl)}
        />
      )}

      {settingsOpen && (
        <div
          className="settings-backdrop"
          role="presentation"
          onMouseDown={(event) => { if (event.target === event.currentTarget) setSettingsOpen(false) }}
        >
          <section className="settings-panel" role="dialog" aria-modal="true" aria-labelledby="settings-title">
            <header className="settings-header">
              <div>
                <p className="section-kicker">APARÊNCIA</p>
                <h2 id="settings-title">Personalização</h2>
              </div>
              <button className="plain-icon" aria-label="Fechar configurações" onClick={() => setSettingsOpen(false)}>
                <X size={19} />
              </button>
            </header>

            <div className="setting-group">
              <span className="setting-label">Tema</span>
              <div className="theme-options">
                <button className={!dark ? 'theme-option selected' : 'theme-option'} onClick={() => handleThemeChange(false)}>
                  <Sun size={18} />Claro {!dark && <Check size={15} />}
                </button>
                <button className={dark ? 'theme-option selected' : 'theme-option'} onClick={() => handleThemeChange(true)}>
                  <Moon size={18} />Escuro {dark && <Check size={15} />}
                </button>
              </div>
            </div>

            <div className="setting-group">
              <span className="setting-label">Cor de destaque</span>
              <label className="color-setting">
                <span><Palette size={17} />Personalizar cor</span>
                <input type="color" value={accent} onChange={(event) => setAccent(event.target.value)} aria-label="Escolher cor de destaque" />
              </label>
              <div className="swatches">
                {['#343a36', '#315b76', '#76514a', '#665b83', '#58745b', '#9a6b35'].map((color) => (
                  <button
                    key={color}
                    className={accent === color ? 'swatch active' : 'swatch'}
                    style={{ background: color }}
                    aria-label={`Selecionar cor ${color}`}
                    onClick={() => setAccent(color)}
                  />
                ))}
              </div>
            </div>

            <div className="setting-group">
              <span className="setting-label">Plano de fundo do aplicativo</span>
              <label className="wallpaper-upload">
                {wallpaper ? 'Trocar imagem' : 'Escolher imagem'}
                <input
                  type="file"
                  accept="image/*"
                  onChange={(event) => {
                    const file = event.target.files?.[0]
                    if (!file || !file.type.startsWith('image/')) return
                    const reader = new FileReader()
                    reader.onload = () => {
                      const image = new Image()
                      image.onload = () => {
                        const scale = Math.min(1, 1600 / image.width, 1600 / image.height)
                        const canvas = document.createElement('canvas')
                        canvas.width = Math.round(image.width * scale)
                        canvas.height = Math.round(image.height * scale)
                        const context = canvas.getContext('2d')
                        context?.drawImage(image, 0, 0, canvas.width, canvas.height)
                        const encoded = canvas.toDataURL('image/jpeg', 0.78)
                        try {
                          localStorage.setItem(WALLPAPER_KEY, encoded)
                          setWallpaper(encoded)
                        } catch {
                          window.alert('A imagem é grande demais para o armazenamento local. Tente uma imagem menor.')
                        }
                      }
                      image.src = String(reader.result)
                    }
                    reader.readAsDataURL(file)
                    event.target.value = ''
                  }}
                />
              </label>
              {wallpaper && (
                <>
                  <label className="range-setting">
                    <span>Intensidade do fundo <strong>{wallpaperIntensity}%</strong></span>
                    <input
                      type="range"
                      min="0"
                      max="100"
                      step="1"
                      value={wallpaperIntensity}
                      onChange={(event) => setWallpaperIntensity(Number(event.target.value))}
                    />
                  </label>
                  <button className="remove-wallpaper" onClick={() => setWallpaper('')}>Remover imagem de fundo</button>
                </>
              )}
              <p className="setting-help">A imagem também pode aparecer na página durante a edição. Na exportação A4, o papel permanece branco; a exportação visual preserva este fundo.</p>
            </div>

            <div className="setting-group">
              <span className="setting-label">Fonte do documento</span>
              <select className="setting-select" value={font} onChange={(event) => setFont(event.target.value)}>
                <option value="Times New Roman">Times New Roman</option>
                <option value="Arial">Arial</option>
                <option value="Georgia">Georgia</option>
                <option value="Verdana">Verdana</option>
                <option value="Courier New">Courier New</option>
              </select>
            </div>

            <div className="setting-group">
              <span className="setting-label">Cor do texto no editor</span>
              <select
                className="setting-select"
                value={documentTextColor === 'auto' ? 'auto' : 'custom'}
                onChange={(event) => setDocumentTextColor(event.target.value === 'auto' ? 'auto' : (dark ? '#f1f1ed' : '#111311'))}
              >
                <option value="auto">Automática (acompanha o tema)</option>
                <option value="custom">Personalizada</option>
              </select>
              {documentTextColor !== 'auto' && (
                <label className="color-setting">
                  <span>Escolher cor da fonte</span>
                  <input type="color" value={documentTextColor} onChange={(event) => setDocumentTextColor(event.target.value)} aria-label="Escolher cor da fonte do documento" />
                </label>
              )}
              {textColorHasLowContrast && (
                <div className="contrast-warning">
                  <span>Esta cor tem pouco contraste no modo {dark ? 'escuro' : 'claro'} e pode dificultar a leitura.</span>
                  <button type="button" onClick={() => setDocumentTextColor('auto')}>
                    Usar cor automática ({dark ? 'texto claro' : 'texto preto'})
                  </button>
                </div>
              )}
              <p className="setting-help">A cor escolhida afeta a visualização no editor. A exportação A4 usa texto preto para manter a leitura e a impressão convencionais.</p>
            </div>

            <div className="setting-group">
              <span className="setting-label">Posição da barra de ferramentas</span>
              <div className="toolbar-options">
                {[['top', 'Superior'], ['bottom', 'Inferior'], ['left', 'Esquerda'], ['right', 'Direita']].map(([value, label]) => (
                  <button
                    key={value}
                    className={toolbarPosition === value ? 'toolbar-option selected' : 'toolbar-option'}
                    onClick={() => setToolbarPosition(value)}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <p className="settings-note">As preferências são salvas neste dispositivo.</p>
            <button className="settings-done" onClick={() => setSettingsOpen(false)}>Concluir</button>
          </section>
        </div>
      )}
    </main>
  )
}
