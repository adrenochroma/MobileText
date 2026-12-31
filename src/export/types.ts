export type AuthorItem = {
  name: string
  biodata: string
}

export type TiptapMark = {
  type: string
  attrs?: Record<string, unknown>
}

export type TiptapNode = {
  type?: string
  attrs?: Record<string, unknown>
  text?: string
  marks?: TiptapMark[]
  content?: TiptapNode[]
}

export type ExportInput = {
  docId: string
  title: string
  content: Record<string, unknown>
  fontFamily: string
  authors: AuthorItem[]
}

export type SummaryLeaderStyle = 'dots' | 'dashed' | 'solid' | 'none'

export type SummaryEntry = {
  text: string
  level: number
  page: number
  headingIndex: number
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

export function normalizeHeadingText(text: string): string {
  return text.trim().toUpperCase().replace(/\s+/g, ' ')
}

export function isPostTextualHeading(text: string): boolean {
  const norm = normalizeHeadingText(text)
  return POST_TEXTUAL_TITLES.some((kw) => norm === kw || norm.startsWith(`${kw} `))
}

export function isExcludedHeading(text: string): boolean {
  const norm = normalizeHeadingText(text)
  return EXCLUDED_TITLES.includes(norm)
}

export function extractPlainText(node: TiptapNode | undefined): string {
  if (!node) return ''
  if (node.type === 'text') return node.text || ''
  if (node.type === 'hardBreak') return '\n'
  if (!Array.isArray(node.content)) return ''
  return node.content.map((child) => extractPlainText(child)).join('')
}

export function loadAuthorsForDoc(docId: string): AuthorItem[] {
  try {
    const raw = window.localStorage.getItem(`mobiletext_abnt_authors_${docId}`)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed.filter(
      (item): item is AuthorItem =>
        Boolean(item) && typeof item.name === 'string' && typeof item.biodata === 'string',
    )
  } catch {
    return []
  }
}

export function sanitizeFileName(rawTitle: string, ext: 'pdf' | 'docx'): string {
  const cleaned = (rawTitle || '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[<>:"/\\|?*\x00-\x1F]/g, ' ')
    .replace(/[—–]/g, '-')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 72)

  const base = cleaned || 'documento-abnt'
  return `${base}.${ext}`
}

export function parseFontSizePt(raw: unknown, fallback: number): number {
  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 0) return raw
  if (typeof raw !== 'string') return fallback
  const trimmed = raw.trim().toLowerCase()
  const ptMatch = trimmed.match(/^(\d+(?:\.\d+)?)pt$/)
  if (ptMatch) return parseFloat(ptMatch[1])
  const pxMatch = trimmed.match(/^(\d+(?:\.\d+)?)px$/)
  if (pxMatch) return Number((parseFloat(pxMatch[1]) * 0.75).toFixed(1))
  const num = parseFloat(trimmed)
  return Number.isFinite(num) && num > 0 ? num : fallback
}

export function parseCssColor(raw: unknown): { r: number; g: number; b: number; hex: string } | null {
  if (typeof raw !== 'string') return null
  const s = raw.trim()
  if (!s || s === 'transparent' || s === 'none') return null

  const hexMatch = s.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i)
  if (hexMatch) {
    const h = hexMatch[1]
    const full = h.length === 3 ? h.split('').map((c) => c + c).join('') : h
    const r = parseInt(full.slice(0, 2), 16)
    const g = parseInt(full.slice(2, 4), 16)
    const b = parseInt(full.slice(4, 6), 16)
    return { r, g, b, hex: full.toUpperCase() }
  }

  const rgbMatch = s.match(/^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i)
  if (rgbMatch) {
    const r = Math.min(255, Math.max(0, parseInt(rgbMatch[1], 10)))
    const g = Math.min(255, Math.max(0, parseInt(rgbMatch[2], 10)))
    const b = Math.min(255, Math.max(0, parseInt(rgbMatch[3], 10)))
    const hex = [r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('').toUpperCase()
    return { r, g, b, hex }
  }

  return null
}

export function toSupIndex(n: number): string {
  const map = ['⁰', '¹', '²', '³', '⁴', '⁵', '⁶', '⁷', '⁸', '⁹']
  return String(n)
    .split('')
    .map((d) => map[Number(d)] || d)
    .join('')
}

export function collectDocumentHeadings(blocks: TiptapNode[]): Array<{
  blockIndex: number
  text: string
  level: number
  postTextual: boolean
}> {
  const summaryIndex = blocks.findIndex((b) => b.type === 'abntSummary')
  const raw: Array<{ blockIndex: number; text: string; headingLevel: number; postTextual: boolean }> = []

  blocks.forEach((node, idx) => {
    if (node.type !== 'heading') return
    const text = extractPlainText(node).trim()
    if (!text || isExcludedHeading(text)) return
    if (node.attrs?.isDocTitle) return

    const headingLevel = Number(node.attrs?.level) || 2
    const align = String(node.attrs?.textAlign || '')
    const postTextual = isPostTextualHeading(text)

    if (headingLevel === 1 && align === 'center' && !postTextual) return
    if (summaryIndex !== -1 && idx < summaryIndex && !postTextual) return

    raw.push({ blockIndex: idx, text, headingLevel, postTextual })
  })

  const numbered = raw.filter((r) => !r.postTextual)
  const minHeadingLevel = numbered.length > 0 ? Math.min(...numbered.map((r) => r.headingLevel)) : 2

  return raw.map((r) => ({
    blockIndex: r.blockIndex,
    text: r.text,
    level: r.postTextual ? 0 : Math.max(0, Math.min(2, r.headingLevel - minHeadingLevel)),
    postTextual: r.postTextual,
  }))
}
