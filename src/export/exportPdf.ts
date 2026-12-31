import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFImage, type PDFPage } from 'pdf-lib'
import {
  collectDocumentHeadings,
  parseCssColor,
  parseFontSizePt,
  toSupIndex,
  type ExportInput,
  type SummaryLeaderStyle,
  type TiptapNode,
} from './types'
import { parseImageTargetWidthPt, prepareImageForExport, type PreparedImage } from './imageUtils'

// Dimensões A4 e margens ABNT em pontos tipográficos (1 cm = 28.3464567 pt)
const PT_PER_CM = 28.3464567
const PAGE_WIDTH = 595.28 // 21,0 cm
const PAGE_HEIGHT = 841.89 // 29,7 cm
const MARGIN_TOP = 3 * PT_PER_CM // 85.04 pt
const MARGIN_LEFT = 3 * PT_PER_CM // 85.04 pt
const MARGIN_RIGHT = 2 * PT_PER_CM // 56.69 pt
const MARGIN_BOTTOM = 2 * PT_PER_CM // 56.69 pt
const CONTENT_WIDTH = PAGE_WIDTH - MARGIN_LEFT - MARGIN_RIGHT // 453.55 pt (16,0 cm)
const TOP_Y = PAGE_HEIGHT - MARGIN_TOP
const BOTTOM_Y = MARGIN_BOTTOM

const COLOR_BLACK = rgb(0.06, 0.06, 0.06)
const COLOR_MUTED = rgb(0.36, 0.38, 0.36)
const COLOR_BORDER = rgb(0.42, 0.44, 0.42)
const COLOR_HEADER_BG = rgb(0.93, 0.94, 0.92)

type FontPack = {
  regular: PDFFont
  bold: PDFFont
  italic: PDFFont
  boldItalic: PDFFont
}

type StyledSpan = {
  text: string
  bold: boolean
  italic: boolean
  underline: boolean
  strike: boolean
  sizePt: number
  isSuper?: boolean
}

type MeasureToken = {
  kind: 'word' | 'space' | 'newline'
  text: string
  bold: boolean
  italic: boolean
  underline: boolean
  strike: boolean
  sizePt: number
  isSuper?: boolean
  width: number
}

type WrappedLine = {
  tokens: MeasureToken[]
  width: number
  maxSizePt: number
  isLast: boolean
  indentPt: number
}

// Conjunto de caracteres suportados nativamente pela codificação WinAnsi (CP1252) do PDF padrão
const WIN_ANSI_EXTRA = new Set<number>([
  0x20ac, 0x201a, 0x0192, 0x201e, 0x2026, 0x2020, 0x2021, 0x02c6, 0x2030, 0x0160, 0x2039, 0x0152,
  0x017d, 0x2018, 0x2019, 0x201c, 0x201d, 0x2022, 0x2013, 0x2014, 0x02dc, 0x2122, 0x0161, 0x203a,
  0x0153, 0x017e, 0x0178,
])

const UNICODE_FALLBACKS: Record<string, string> = {
  '\u00a0': ' ',
  '\u202f': ' ',
  '\u2009': ' ',
  '\u200b': '',
  '\ufeff': '',
  '\u2010': '-',
  '\u2011': '-',
  '\u2012': '-',
  '\u2212': '-',
  '\u2192': '->',
  '\u2190': '<-',
  '\u2194': '<->',
  '\u2264': '<=',
  '\u2265': '>=',
  '\u2260': '!=',
  '\u2248': '~=',
  '\u25aa': '-',
  '\u25cf': '\u2022',
  '\u25cb': 'o',
  '\u2713': 'v',
  '\u2714': 'v',
  '\u2070': '0',
  '\u2074': '4',
  '\u2075': '5',
  '\u2076': '6',
  '\u2077': '7',
  '\u2078': '8',
  '\u2079': '9',
}

function toWinAnsiSafe(raw: string): string {
  if (!raw) return ''
  let out = ''
  for (const ch of raw) {
    if (ch in UNICODE_FALLBACKS) {
      out += UNICODE_FALLBACKS[ch]
      continue
    }
    const code = ch.codePointAt(0) ?? 32
    if (
      (code >= 0x20 && code <= 0x7e) ||
      (code >= 0xa0 && code <= 0xff) ||
      WIN_ANSI_EXTRA.has(code)
    ) {
      out += ch
    } else if (code === 0x09) {
      out += '    '
    } else if (code === 0x0a || code === 0x0d) {
      out += ch
    } else {
      // Remove diacríticos compostos ou caracteres fora do CP1252 sem quebrar o PDF
      const folded = ch.normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
      if (folded.length === 1) {
        const fc = folded.codePointAt(0) ?? 32
        if (fc >= 0x20 && fc <= 0x7e) {
          out += folded
          continue
        }
      }
      out += ' '
    }
  }
  return out
}

function pickFont(fonts: FontPack, bold: boolean, italic: boolean): PDFFont {
  if (bold && italic) return fonts.boldItalic
  if (bold) return fonts.bold
  if (italic) return fonts.italic
  return fonts.regular
}

const charWidthCache = new WeakMap<PDFFont, Map<string, number>>()

/**
 * Mede a largura real sem kerning emitida pelo operador Tj do PDF padrão.
 * (O `widthOfTextAtSize` da string inteira na pdf-lib aplica pares de kerning AFM,
 * mas `drawText` emite `Tj` sem kerning — medir por caractere evita colisões entre palavras.)
 */
function measureText(fonts: FontPack, text: string, sizePt: number, bold: boolean, italic: boolean): number {
  if (!text) return 0
  const font = pickFont(fonts, bold, italic)
  let cache = charWidthCache.get(font)
  if (!cache) {
    cache = new Map<string, number>()
    charWidthCache.set(font, cache)
  }
  let unitSum = 0
  for (const ch of text) {
    let w = cache.get(ch)
    if (w === undefined) {
      w = font.widthOfTextAtSize(ch, 1000)
      cache.set(ch, w)
    }
    unitSum += w
  }
  return (unitSum * sizePt) / 1000
}

function extractInlineSpans(
  nodes: TiptapNode[] | undefined,
  defaults: { bold?: boolean; italic?: boolean; sizePt: number },
): StyledSpan[] {
  const spans: StyledSpan[] = []
  if (!Array.isArray(nodes)) return spans

  for (const child of nodes) {
    if (child.type === 'hardBreak') {
      spans.push({
        text: '\n',
        bold: Boolean(defaults.bold),
        italic: Boolean(defaults.italic),
        underline: false,
        strike: false,
        sizePt: defaults.sizePt,
      })
      continue
    }

    if (child.type === 'text' && typeof child.text === 'string') {
      const marks = Array.isArray(child.marks) ? child.marks : []
      let bold = Boolean(defaults.bold)
      let italic = Boolean(defaults.italic)
      let underline = false
      let strike = false
      let sizePt = defaults.sizePt

      for (const m of marks) {
        if (m.type === 'bold') bold = true
        if (m.type === 'italic') italic = true
        if (m.type === 'underline') underline = true
        if (m.type === 'strike') strike = true
        if (m.type === 'textStyle' && m.attrs?.fontSize) {
          sizePt = parseFontSizePt(m.attrs.fontSize, sizePt)
        }
      }

      // Separa sobrescritos fora de Latin-1 (⁴..⁹) para desenhar elevados em tamanho reduzido
      const parts = child.text.split(/([\u2070\u2074-\u2079]+)/)
      for (const part of parts) {
        if (!part) continue
        const isHighSup = /^[\u2070\u2074-\u2079]+$/.test(part)
        const safe = toWinAnsiSafe(part)
        if (!safe) continue
        spans.push({
          text: safe,
          bold,
          italic,
          underline,
          strike,
          sizePt: isHighSup ? Math.max(7, sizePt * 0.65) : sizePt,
          isSuper: isHighSup,
        })
      }
      continue
    }

    if (Array.isArray(child.content)) {
      spans.push(...extractInlineSpans(child.content, defaults))
    }
  }

  return spans
}

function tokenizeSpans(spans: StyledSpan[], fonts: FontPack): MeasureToken[] {
  const tokens: MeasureToken[] = []
  for (const span of spans) {
    if (span.text === '\n') {
      tokens.push({
        kind: 'newline',
        text: '',
        bold: span.bold,
        italic: span.italic,
        underline: false,
        strike: false,
        sizePt: span.sizePt,
        width: 0,
      })
      continue
    }

    const pieces = span.text.split(/(\s+)/)
    for (const piece of pieces) {
      if (!piece) continue
      if (/^\s+$/.test(piece)) {
        const spaceText = ' '
        tokens.push({
          kind: 'space',
          text: spaceText,
          bold: span.bold,
          italic: span.italic,
          underline: span.underline,
          strike: span.strike,
          sizePt: span.sizePt,
          width: measureText(fonts, spaceText, span.sizePt, span.bold, span.italic),
        })
      } else {
        tokens.push({
          kind: 'word',
          text: piece,
          bold: span.bold,
          italic: span.italic,
          underline: span.underline,
          strike: span.strike,
          sizePt: span.sizePt,
          isSuper: span.isSuper,
          width: measureText(fonts, piece, span.sizePt, span.bold, span.italic),
        })
      }
    }
  }
  return tokens
}

function splitOverlongToken(token: MeasureToken, maxWidth: number, fonts: FontPack): MeasureToken[] {
  if (token.width <= maxWidth || token.text.length <= 1) return [token]
  const out: MeasureToken[] = []
  let chunk = ''
  for (const ch of token.text) {
    const candidate = chunk + ch
    const w = measureText(fonts, candidate, token.sizePt, token.bold, token.italic)
    if (w > maxWidth && chunk.length > 0) {
      out.push({
        ...token,
        text: chunk,
        width: measureText(fonts, chunk, token.sizePt, token.bold, token.italic),
      })
      chunk = ch
    } else {
      chunk = candidate
    }
  }
  if (chunk) {
    out.push({
      ...token,
      text: chunk,
      width: measureText(fonts, chunk, token.sizePt, token.bold, token.italic),
    })
  }
  return out
}

function wrapTokens(
  tokens: MeasureToken[],
  maxWidth: number,
  firstLineIndentPt: number,
  fonts: FontPack,
  defaultSizePt: number,
): WrappedLine[] {
  const lines: WrappedLine[] = []
  let current: MeasureToken[] = []
  let currentWidth = 0
  let isFirstLine = true

  const getLineLimit = () => Math.max(40, maxWidth - (isFirstLine ? firstLineIndentPt : 0))

  const flushLine = (isLast: boolean) => {
    while (current.length > 0 && current[current.length - 1].kind === 'space') {
      const popped = current.pop()!
      currentWidth -= popped.width
    }
    const maxSizePt = current.reduce((m, t) => Math.max(m, t.sizePt), defaultSizePt)
    lines.push({
      tokens: current,
      width: Math.max(0, currentWidth),
      maxSizePt,
      isLast,
      indentPt: isFirstLine ? firstLineIndentPt : 0,
    })
    current = []
    currentWidth = 0
    isFirstLine = false
  }

  // Expande palavras gigantescas que não cabem em uma única linha
  const normalized: MeasureToken[] = []
  for (const tok of tokens) {
    if (tok.kind === 'word' && tok.width > Math.max(40, maxWidth - firstLineIndentPt)) {
      normalized.push(...splitOverlongToken(tok, Math.max(40, maxWidth - firstLineIndentPt), fonts))
    } else {
      normalized.push(tok)
    }
  }

  for (const tok of normalized) {
    if (tok.kind === 'newline') {
      flushLine(true)
      continue
    }

    if (tok.kind === 'space' && current.length === 0) {
      continue
    }

    const limit = getLineLimit()
    if (current.length > 0 && currentWidth + tok.width > limit) {
      flushLine(false)
      if (tok.kind === 'space') continue
    }

    current.push(tok)
    currentWidth += tok.width
  }

  if (current.length > 0 || lines.length === 0) {
    flushLine(true)
  }

  return lines
}

function drawWrappedLine(
  page: PDFPage,
  line: WrappedLine,
  xBase: number,
  yBaseline: number,
  maxWidth: number,
  align: 'left' | 'center' | 'right' | 'justify',
  fonts: FontPack,
  color = COLOR_BLACK,
): void {
  if (line.tokens.length === 0) return
  const availWidth = Math.max(40, maxWidth - line.indentPt)
  let x = xBase + line.indentPt

  const spaceIndices: number[] = []
  for (let i = 0; i < line.tokens.length; i++) {
    if (line.tokens[i].kind === 'space') spaceIndices.push(i)
  }

  let extraSpacePerGap = 0
  if (align === 'center') {
    x += Math.max(0, (availWidth - line.width) / 2)
  } else if (align === 'right') {
    x += Math.max(0, availWidth - line.width)
  } else if (
    align === 'justify' &&
    !line.isLast &&
    spaceIndices.length > 0 &&
    line.width > availWidth * 0.42
  ) {
    const remaining = availWidth - line.width
    if (remaining > 0) {
      extraSpacePerGap = Math.min(18, remaining / spaceIndices.length)
    }
  }

  // Quando não há expansão de espaço (alinhamento esquerda/centro/direita ou última linha),
  // agrupa tokens consecutivos de mesmo estilo em uma única chamada drawText para seleção/cópia perfeita no PDF.
  if (extraSpacePerGap === 0) {
    let i = 0
    while (i < line.tokens.length) {
      const first = line.tokens[i]
      let combinedText = first.text
      let combinedWidth = first.width
      let j = i + 1
      while (j < line.tokens.length) {
        const next = line.tokens[j]
        if (
          next.bold === first.bold &&
          next.italic === first.italic &&
          next.underline === first.underline &&
          next.strike === first.strike &&
          next.sizePt === first.sizePt &&
          Boolean(next.isSuper) === Boolean(first.isSuper)
        ) {
          combinedText += next.text
          combinedWidth += next.width
          j++
        } else {
          break
        }
      }

      if (combinedText.trim().length > 0) {
        const font = pickFont(fonts, first.bold, first.italic)
        const yDraw = first.isSuper ? yBaseline + first.sizePt * 0.48 : yBaseline
        page.drawText(combinedText, {
          x,
          y: yDraw,
          size: first.sizePt,
          font,
          color,
        })
      }

      if (first.underline) {
        page.drawLine({
          start: { x, y: yBaseline - 1.5 },
          end: { x: x + combinedWidth, y: yBaseline - 1.5 },
          thickness: 0.6,
          color,
        })
      }
      if (first.strike) {
        page.drawLine({
          start: { x, y: yBaseline + first.sizePt * 0.28 },
          end: { x: x + combinedWidth, y: yBaseline + first.sizePt * 0.28 },
          thickness: 0.6,
          color,
        })
      }

      x += combinedWidth
      i = j
    }
    return
  }

  for (const tok of line.tokens) {
    if (tok.kind === 'space') {
      const advance = tok.width + extraSpacePerGap
      if (tok.underline) {
        page.drawLine({
          start: { x, y: yBaseline - 1.5 },
          end: { x: x + advance, y: yBaseline - 1.5 },
          thickness: 0.55,
          color,
        })
      }
      if (tok.strike) {
        page.drawLine({
          start: { x, y: yBaseline + tok.sizePt * 0.28 },
          end: { x: x + advance, y: yBaseline + tok.sizePt * 0.28 },
          thickness: 0.55,
          color,
        })
      }
      x += advance
      continue
    }

    const font = pickFont(fonts, tok.bold, tok.italic)
    const yDraw = tok.isSuper ? yBaseline + tok.sizePt * 0.48 : yBaseline
    page.drawText(tok.text, {
      x,
      y: yDraw,
      size: tok.sizePt,
      font,
      color,
    })

    if (tok.underline) {
      page.drawLine({
        start: { x, y: yBaseline - 1.5 },
        end: { x: x + tok.width, y: yBaseline - 1.5 },
        thickness: 0.6,
        color,
      })
    }
    if (tok.strike) {
      page.drawLine({
        start: { x, y: yBaseline + tok.sizePt * 0.28 },
        end: { x: x + tok.width, y: yBaseline + tok.sizePt * 0.28 },
        thickness: 0.6,
        color,
      })
    }

    x += tok.width
  }
}

async function resolveFontPack(pdfDoc: PDFDocument, fontFamily: string): Promise<FontPack> {
  const lower = (fontFamily || '').toLowerCase()
  if (lower.includes('arial') || lower.includes('verdana') || lower.includes('inter') || lower.includes('helvetica')) {
    return {
      regular: await pdfDoc.embedFont(StandardFonts.Helvetica),
      bold: await pdfDoc.embedFont(StandardFonts.HelveticaBold),
      italic: await pdfDoc.embedFont(StandardFonts.HelveticaOblique),
      boldItalic: await pdfDoc.embedFont(StandardFonts.HelveticaBoldOblique),
    }
  }
  if (lower.includes('courier')) {
    return {
      regular: await pdfDoc.embedFont(StandardFonts.Courier),
      bold: await pdfDoc.embedFont(StandardFonts.CourierBold),
      italic: await pdfDoc.embedFont(StandardFonts.CourierOblique),
      boldItalic: await pdfDoc.embedFont(StandardFonts.CourierBoldOblique),
    }
  }
  return {
    regular: await pdfDoc.embedFont(StandardFonts.TimesRoman),
    bold: await pdfDoc.embedFont(StandardFonts.TimesRomanBold),
    italic: await pdfDoc.embedFont(StandardFonts.TimesRomanItalic),
    boldItalic: await pdfDoc.embedFont(StandardFonts.TimesRomanBoldItalic),
  }
}

function measureBiodataLines(authors: ExportInput['authors'], fonts: FontPack): WrappedLine[][] {
  if (!authors.length) return []
  const maxW = Math.min(CONTENT_WIDTH, 420)
  return authors.map((a, idx) => {
    const text = toWinAnsiSafe(`${toSupIndex(idx + 1)} ${a.biodata.trim()}`)
    const tokens = tokenizeSpans(
      [{ text, bold: false, italic: false, underline: false, strike: false, sizePt: 9 }],
      fonts,
    )
    return wrapTokens(tokens, maxW, 0, fonts, 9)
  })
}

function computeBiodataBlockHeight(biodataLines: WrappedLine[][]): number {
  if (!biodataLines.length) return 0
  const lineH = 11.2
  let total = 10 // espaço + linha divisória
  for (const entryLines of biodataLines) {
    total += entryLines.length * lineH + 2
  }
  return total
}

function collectAllImageNodes(nodes: TiptapNode[] | undefined, out: TiptapNode[]): void {
  if (!Array.isArray(nodes)) return
  for (const node of nodes) {
    if (node.type === 'image') out.push(node)
    if (Array.isArray(node.content)) collectAllImageNodes(node.content, out)
  }
}

/**
 * Gera um PDF vetorial A4 no padrão ABNT com texto 100% selecionável,
 * sem páginas em branco extras e com paginação real calculada em 2 passagens.
 */
export async function generateAbntPdf(input: ExportInput): Promise<Uint8Array> {
  const docNode = (input.content || { type: 'doc', content: [] }) as TiptapNode
  const blocks = Array.isArray(docNode.content) ? docNode.content : []
  const docHeadings = collectDocumentHeadings(blocks)

  // Pré-processa imagens uma única vez para usar nas passagens de medição e renderização
  const imageNodes: TiptapNode[] = []
  collectAllImageNodes(blocks, imageNodes)
  const preparedImages = new Map<TiptapNode, PreparedImage>()
  for (const imgNode of imageNodes) {
    const prepared = await prepareImageForExport(imgNode.attrs || {})
    if (prepared) preparedImages.set(imgNode, prepared)
  }

  // Passagem 1 (medição) para calcular a página real de cada título do Sumário,
  // e Passagem 2 (renderização final) com os números de página 100% exatos.
  const runLayoutPass = async (
    dryRun: boolean,
    knownHeadingPages: Map<number, number>,
  ): Promise<{ pdfBytes?: Uint8Array; headingPages: Map<number, number> }> => {
    const pdfDoc = await PDFDocument.create()
    pdfDoc.setTitle(toWinAnsiSafe(input.title || 'Documento ABNT'))
    pdfDoc.setCreator('MobileText ABNT')
    pdfDoc.setProducer('MobileText PDF Engine')

    const fonts = await resolveFontPack(pdfDoc, input.fontFamily)
    const embeddedImages = new Map<TiptapNode, PDFImage>()
    if (!dryRun) {
      for (const [imgNode, prep] of preparedImages.entries()) {
        try {
          const embedded =
            prep.mimeType === 'image/png'
              ? await pdfDoc.embedPng(prep.bytes)
              : await pdfDoc.embedJpg(prep.bytes)
          embeddedImages.set(imgNode, embedded)
        } catch {
          // ignora imagem corrompida sem quebrar exportação
        }
      }
    }

    const biodataLines = measureBiodataLines(input.authors, fonts)
    const biodataReserve = biodataLines.length > 0 ? computeBiodataBlockHeight(biodataLines) + 12 : 0

    const pages: PDFPage[] = []
    let pageIdx = 0 // 0-indexed
    let cursorY = TOP_Y
    let hasContentOnCurrentPage = false
    const headingPages = new Map<number, number>()

    const getBottomLimit = (pIdx: number) => (pIdx === 0 ? BOTTOM_Y + biodataReserve : BOTTOM_Y)

    const ensurePage = () => {
      if (pages.length === 0) {
        pages.push(pdfDoc.addPage([PAGE_WIDTH, PAGE_HEIGHT]))
        pageIdx = 0
        cursorY = TOP_Y
        hasContentOnCurrentPage = false
      }
    }

    const addNewPage = () => {
      pages.push(pdfDoc.addPage([PAGE_WIDTH, PAGE_HEIGHT]))
      pageIdx = pages.length - 1
      cursorY = TOP_Y
      hasContentOnCurrentPage = false
    }

    const currentPage = (): PDFPage => {
      ensurePage()
      return pages[pageIdx]
    }

    const ensureVerticalSpace = (neededPt: number) => {
      ensurePage()
      if (cursorY - neededPt < getBottomLimit(pageIdx) && hasContentOnCurrentPage) {
        addNewPage()
      }
    }

    const renderParagraphBlock = (
      node: TiptapNode,
      opts: {
        defaultSizePt: number
        defaultBold?: boolean
        defaultItalic?: boolean
        defaultAlign: 'left' | 'center' | 'right' | 'justify'
        defaultFirstLineIndentCm: number
        defaultLeftIndentCm: number
        defaultLineHeight: number
        spaceBeforePt?: number
        spaceAfterPt?: number
        prefixText?: string
        recordHeadingBlockIndex?: number
      },
    ) => {
      const attrs = node.attrs || {}
      const rawAlign = String(attrs.textAlign || opts.defaultAlign)
      const align: 'left' | 'center' | 'right' | 'justify' =
        rawAlign === 'left' || rawAlign === 'center' || rawAlign === 'right' || rawAlign === 'justify'
          ? rawAlign
          : opts.defaultAlign

      const firstLineIndentCm =
        attrs.firstLineIndent !== null && attrs.firstLineIndent !== undefined
          ? Math.max(0, Number(attrs.firstLineIndent) || 0)
          : opts.defaultFirstLineIndentCm

      const leftIndentCm =
        attrs.leftIndent !== null && attrs.leftIndent !== undefined
          ? Math.max(0, Number(attrs.leftIndent) || 0)
          : opts.defaultLeftIndentCm

      const parsedLineHeight = attrs.lineHeight ? parseFloat(String(attrs.lineHeight)) : opts.defaultLineHeight
      const lineHeightMult =
        Number.isFinite(parsedLineHeight) && parsedLineHeight >= 0.9 && parsedLineHeight <= 3
          ? parsedLineHeight
          : opts.defaultLineHeight

      const spans = extractInlineSpans(node.content, {
        bold: opts.defaultBold,
        italic: opts.defaultItalic,
        sizePt: opts.defaultSizePt,
      })

      if (opts.prefixText) {
        spans.unshift({
          text: toWinAnsiSafe(opts.prefixText),
          bold: Boolean(opts.defaultBold),
          italic: Boolean(opts.defaultItalic),
          underline: false,
          strike: false,
          sizePt: opts.defaultSizePt,
        })
      }

      const leftPt = leftIndentCm * PT_PER_CM
      const availWidth = Math.max(80, CONTENT_WIDTH - leftPt)
      const firstIndentPt = firstLineIndentCm * PT_PER_CM
      const xStart = MARGIN_LEFT + leftPt

      // Parágrafo vazio: preserva pequeno espaçamento sem criar página em branco no fim
      if (spans.length === 0) {
        if (hasContentOnCurrentPage) {
          const emptyH = opts.defaultSizePt * lineHeightMult * 0.75
          if (cursorY - emptyH >= getBottomLimit(pageIdx)) {
            cursorY -= emptyH
          }
        }
        return
      }

      const tokens = tokenizeSpans(spans, fonts)
      const lines = wrapTokens(tokens, availWidth, firstIndentPt, fonts, opts.defaultSizePt)

      const spaceBefore = hasContentOnCurrentPage ? (opts.spaceBeforePt ?? 0) : 0
      const firstLineStep = (lines[0]?.maxSizePt || opts.defaultSizePt) * lineHeightMult

      // Se for título/seção, mantém ao menos a primeira linha + espaço seguinte juntos (evita título órfão)
      const minKeepTogether =
        opts.recordHeadingBlockIndex !== undefined ? spaceBefore + firstLineStep * 2.1 : spaceBefore + firstLineStep
      ensureVerticalSpace(minKeepTogether)

      if (hasContentOnCurrentPage && spaceBefore > 0) {
        cursorY -= spaceBefore
      }

      if (opts.recordHeadingBlockIndex !== undefined) {
        headingPages.set(opts.recordHeadingBlockIndex, pageIdx + 1)
      }

      for (let i = 0; i < lines.length; i++) {
        const line = lines[i]
        const step = line.maxSizePt * lineHeightMult
        if (cursorY - step < getBottomLimit(pageIdx) && hasContentOnCurrentPage) {
          addNewPage()
        }
        const yBaseline = cursorY - line.maxSizePt * 0.85
        if (!dryRun) {
          drawWrappedLine(currentPage(), line, xStart, yBaseline, availWidth, align, fonts, COLOR_BLACK)
        }
        cursorY -= step
        hasContentOnCurrentPage = true
      }

      const spaceAfter = opts.spaceAfterPt ?? 6
      if (spaceAfter > 0 && cursorY - spaceAfter >= getBottomLimit(pageIdx)) {
        cursorY -= spaceAfter
      }
    }

    const renderSummaryBlock = (node: TiptapNode) => {
      const attrs = node.attrs || {}
      const leaderRaw = String(attrs.leaderStyle || 'dots')
      const leaderStyle: SummaryLeaderStyle =
        leaderRaw === 'dashed' || leaderRaw === 'solid' || leaderRaw === 'none' ? leaderRaw : 'dots'

      const items = docHeadings.map((h) => ({
        text: h.text,
        level: h.level,
        page: knownHeadingPages.get(h.blockIndex) ?? 1,
      }))

      ensureVerticalSpace(60)
      if (hasContentOnCurrentPage) cursorY -= 10

      // Título "SUMÁRIO" centralizado
      const titleText = 'SUMÁRIO'
      const titleW = measureText(fonts, titleText, 14, true, false)
      const titleY = cursorY - 14 * 0.85
      if (!dryRun) {
        currentPage().drawText(titleText, {
          x: MARGIN_LEFT + (CONTENT_WIDTH - titleW) / 2,
          y: titleY,
          size: 14,
          font: fonts.bold,
          color: COLOR_BLACK,
        })
      }
      cursorY -= 26
      hasContentOnCurrentPage = true

      if (items.length === 0) {
        const emptyText = toWinAnsiSafe('Nenhuma seção encontrada no documento.')
        const emptyW = measureText(fonts, emptyText, 11, false, true)
        if (!dryRun) {
          currentPage().drawText(emptyText, {
            x: MARGIN_LEFT + (CONTENT_WIDTH - emptyW) / 2,
            y: cursorY - 9,
            size: 11,
            font: fonts.italic,
            color: COLOR_MUTED,
          })
        }
        cursorY -= 20
        return
      }

      for (const item of items) {
        const indentPt = item.level === 0 ? 0 : item.level === 1 ? 0.8 * PT_PER_CM : 1.6 * PT_PER_CM
        const bold = item.level === 0
        const italic = item.level === 2
        const sizePt = 12
        const pageStr = String(item.page)
        const pageNumW = measureText(fonts, pageStr, sizePt, false, false)
        const labelMaxW = Math.max(120, CONTENT_WIDTH - indentPt - pageNumW - 22)

        const safeLabel = toWinAnsiSafe(item.text)
        const tokens = tokenizeSpans(
          [{ text: safeLabel, bold, italic, underline: false, strike: false, sizePt }],
          fonts,
        )
        const lines = wrapTokens(tokens, labelMaxW, 0, fonts, sizePt)
        const lineStep = 17

        ensureVerticalSpace(lines.length * lineStep + 4)

        for (let li = 0; li < lines.length; li++) {
          const line = lines[li]
          const yBase = cursorY - sizePt * 0.85
          const xLine = MARGIN_LEFT + indentPt
          if (!dryRun) {
            drawWrappedLine(currentPage(), line, xLine, yBase, labelMaxW, 'left', fonts, COLOR_BLACK)

            // Na última linha do item, desenha a linha de preenchimento e o número da página à direita
            if (li === lines.length - 1) {
              const pageX = MARGIN_LEFT + CONTENT_WIDTH - pageNumW
              currentPage().drawText(pageStr, {
                x: pageX,
                y: yBase,
                size: sizePt,
                font: fonts.regular,
                color: COLOR_BLACK,
              })

              const leaderStartX = xLine + line.width + 6
              const leaderEndX = pageX - 6
              if (leaderEndX > leaderStartX + 8 && leaderStyle !== 'none') {
                if (leaderStyle === 'dots') {
                  const dot = '.'
                  const dotStep = Math.max(3.6, measureText(fonts, '. ', 10, false, false) * 0.72)
                  for (let dx = leaderStartX; dx <= leaderEndX - 2; dx += dotStep) {
                    currentPage().drawText(dot, {
                      x: dx,
                      y: yBase,
                      size: 10,
                      font: fonts.regular,
                      color: COLOR_MUTED,
                    })
                  }
                } else if (leaderStyle === 'dashed') {
                  currentPage().drawLine({
                    start: { x: leaderStartX, y: yBase + 2 },
                    end: { x: leaderEndX, y: yBase + 2 },
                    thickness: 0.7,
                    dashArray: [3.5, 2.5],
                    color: COLOR_MUTED,
                  })
                } else if (leaderStyle === 'solid') {
                  currentPage().drawLine({
                    start: { x: leaderStartX, y: yBase + 2 },
                    end: { x: leaderEndX, y: yBase + 2 },
                    thickness: 0.65,
                    color: COLOR_MUTED,
                  })
                }
              }
            }
          }
          cursorY -= lineStep
          hasContentOnCurrentPage = true
        }
        cursorY -= 3
      }

      if (cursorY - 10 >= getBottomLimit(pageIdx)) cursorY -= 10
    }

    const renderTableBlock = (tableNode: TiptapNode) => {
      const rows = (tableNode.content || []).filter((r) => r.type === 'tableRow')
      if (rows.length === 0) return

      const tableWidthPct = Math.max(35, Math.min(100, Number(tableNode.attrs?.tableWidth) || 100))
      const tableAlign = String(tableNode.attrs?.tableAlign || 'center')
      const tableW = (CONTENT_WIDTH * tableWidthPct) / 100
      const tableX =
        tableAlign === 'left'
          ? MARGIN_LEFT
          : tableAlign === 'right'
          ? MARGIN_LEFT + (CONTENT_WIDTH - tableW)
          : MARGIN_LEFT + (CONTENT_WIDTH - tableW) / 2

      // Calcula quantidade máxima de colunas considerando colspan
      let colCount = 1
      for (const row of rows) {
        const count = (row.content || []).reduce((sum, cell) => sum + Math.max(1, Number(cell.attrs?.colspan) || 1), 0)
        if (count > colCount) colCount = count
      }

      // Determina larguras das colunas a partir da primeira linha (colWidthPct) ou distribui igualmente
      const colWidths: number[] = new Array(colCount).fill(tableW / colCount)
      const firstCells = rows[0].content || []
      const hasCustomCols = firstCells.length === colCount && firstCells.some((c) => Number(c.attrs?.colWidthPct) > 0)
      if (hasCustomCols) {
        const rawPcts = firstCells.map((c) => {
          const v = Number(c.attrs?.colWidthPct)
          return Number.isFinite(v) && v > 0 ? v : 100 / colCount
        })
        const sumPct = rawPcts.reduce((a, b) => a + b, 0) || 100
        for (let c = 0; c < colCount; c++) {
          colWidths[c] = (rawPcts[c] / sumPct) * tableW
        }
      }

      const cellPadX = 6
      const cellPadY = 5
      const cellFontPt = 10
      const cellLineH = 13

      if (hasContentOnCurrentPage) cursorY -= 8

      for (const row of rows) {
        const cells = row.content || []
        const preparedCells: Array<{
          x: number
          w: number
          isHeader: boolean
          bgColor: ReturnType<typeof parseCssColor>
          paragraphs: Array<{ lines: WrappedLine[]; align: 'left' | 'center' | 'right' | 'justify' }>
          contentHeight: number
        }> = []

        let colCursor = 0
        let cellX = tableX
        let rowHeight = cellPadY * 2 + cellLineH

        for (const cell of cells) {
          const colspan = Math.max(1, Number(cell.attrs?.colspan) || 1)
          let cellW = 0
          for (let k = 0; k < colspan && colCursor + k < colCount; k++) {
            cellW += colWidths[colCursor + k]
          }
          if (cellW <= 0) cellW = tableW / colCount

          const isHeader = cell.type === 'tableHeader'
          const bgColor = parseCssColor(cell.attrs?.backgroundColor)
          const innerW = Math.max(24, cellW - cellPadX * 2)
          const cellBlocks = Array.isArray(cell.content) ? cell.content : []
          const paragraphs: Array<{ lines: WrappedLine[]; align: 'left' | 'center' | 'right' | 'justify' }> = []
          let contentHeight = 0

          for (const cb of cellBlocks) {
            const rawAlign = String(cb.attrs?.textAlign || 'left')
            const align: 'left' | 'center' | 'right' | 'justify' =
              rawAlign === 'center' || rawAlign === 'right' || rawAlign === 'justify' ? rawAlign : 'left'
            const spans = extractInlineSpans(cb.content, { bold: isHeader, sizePt: cellFontPt })
            const tokens = tokenizeSpans(spans, fonts)
            const lines =
              tokens.length > 0
                ? wrapTokens(tokens, innerW, 0, fonts, cellFontPt)
                : []
            paragraphs.push({ lines, align })
            contentHeight += Math.max(1, lines.length) * cellLineH + 2
          }

          if (contentHeight > 0) contentHeight -= 2
          const neededH = Math.max(cellPadY * 2 + cellLineH, cellPadY * 2 + contentHeight)
          if (neededH > rowHeight) rowHeight = neededH

          preparedCells.push({
            x: cellX,
            w: cellW,
            isHeader,
            bgColor,
            paragraphs,
            contentHeight,
          })

          cellX += cellW
          colCursor += colspan
        }

        ensureVerticalSpace(rowHeight + 2)
        const rowBottomY = cursorY - rowHeight

        if (!dryRun) {
          const p = currentPage()
          for (const pc of preparedCells) {
            if (pc.bgColor) {
              p.drawRectangle({
                x: pc.x,
                y: rowBottomY,
                width: pc.w,
                height: rowHeight,
                color: rgb(pc.bgColor.r / 255, pc.bgColor.g / 255, pc.bgColor.b / 255),
              })
            } else if (pc.isHeader) {
              p.drawRectangle({
                x: pc.x,
                y: rowBottomY,
                width: pc.w,
                height: rowHeight,
                color: COLOR_HEADER_BG,
              })
            }

            p.drawRectangle({
              x: pc.x,
              y: rowBottomY,
              width: pc.w,
              height: rowHeight,
              borderColor: COLOR_BORDER,
              borderWidth: 0.6,
            })

            let textY = cursorY - cellPadY
            const innerW = Math.max(24, pc.w - cellPadX * 2)
            for (const para of pc.paragraphs) {
              for (const line of para.lines) {
                const yBase = textY - cellFontPt * 0.85
                drawWrappedLine(p, line, pc.x + cellPadX, yBase, innerW, para.align, fonts, COLOR_BLACK)
                textY -= cellLineH
              }
              textY -= 2
            }
          }
        }

        cursorY = rowBottomY
        hasContentOnCurrentPage = true
      }

      if (cursorY - 10 >= getBottomLimit(pageIdx)) cursorY -= 10
    }

    const renderImageBlock = (imgNode: TiptapNode) => {
      const prep = preparedImages.get(imgNode)
      if (!prep) return

      const attrs = imgNode.attrs || {}
      const caption = toWinAnsiSafe(String(attrs.caption || '').trim())
      const source = toWinAnsiSafe(String(attrs.source || '').trim())
      const align = String(attrs.align || 'center')

      let drawW = parseImageTargetWidthPt(attrs.width, CONTENT_WIDTH)
      let drawH = (drawW * prep.heightPx) / Math.max(1, prep.widthPx)

      const maxAvailPageH = TOP_Y - BOTTOM_Y - 70
      if (drawH > maxAvailPageH) {
        const shrink = maxAvailPageH / drawH
        drawH *= shrink
        drawW *= shrink
      }

      const captionLines = caption
        ? wrapTokens(
            tokenizeSpans([{ text: caption, bold: false, italic: false, underline: false, strike: false, sizePt: 10 }], fonts),
            CONTENT_WIDTH,
            0,
            fonts,
            10,
          )
        : []
      const sourceLines = source
        ? wrapTokens(
            tokenizeSpans([{ text: source, bold: false, italic: false, underline: false, strike: false, sizePt: 10 }], fonts),
            CONTENT_WIDTH,
            0,
            fonts,
            10,
          )
        : []

      const totalHeight =
        (captionLines.length > 0 ? captionLines.length * 13 + 5 : 0) +
        drawH +
        (sourceLines.length > 0 ? sourceLines.length * 13 + 6 : 0) +
        14

      ensureVerticalSpace(totalHeight)
      if (hasContentOnCurrentPage) cursorY -= 6

      const textAlign: 'left' | 'center' | 'right' =
        align === 'left' || align === 'right' ? align : 'center'

      for (const line of captionLines) {
        const yBase = cursorY - 10 * 0.85
        if (!dryRun) drawWrappedLine(currentPage(), line, MARGIN_LEFT, yBase, CONTENT_WIDTH, textAlign, fonts, COLOR_BLACK)
        cursorY -= 13
        hasContentOnCurrentPage = true
      }
      if (captionLines.length > 0) cursorY -= 4

      const imgX =
        align === 'left'
          ? MARGIN_LEFT
          : align === 'right'
          ? MARGIN_LEFT + (CONTENT_WIDTH - drawW)
          : MARGIN_LEFT + (CONTENT_WIDTH - drawW) / 2

      if (!dryRun) {
        const embedded = embeddedImages.get(imgNode)
        if (embedded) {
          currentPage().drawImage(embedded, {
            x: imgX,
            y: cursorY - drawH,
            width: drawW,
            height: drawH,
          })
        }
      }
      cursorY -= drawH + 5
      hasContentOnCurrentPage = true

      for (const line of sourceLines) {
        const yBase = cursorY - 10 * 0.85
        if (!dryRun) drawWrappedLine(currentPage(), line, MARGIN_LEFT, yBase, CONTENT_WIDTH, textAlign, fonts, COLOR_BLACK)
        cursorY -= 13
      }

      if (cursorY - 8 >= getBottomLimit(pageIdx)) cursorY -= 8
    }

    const renderListBlock = (listNode: TiptapNode, ordered: boolean, depth = 0) => {
      const items = (listNode.content || []).filter((n) => n.type === 'listItem')
      items.forEach((item, idx) => {
        const prefix = ordered ? `${idx + 1}. ` : '• '
        const children = item.content || []
        children.forEach((child, cIdx) => {
          if (child.type === 'paragraph') {
            renderParagraphBlock(child, {
              defaultSizePt: 12,
              defaultAlign: 'justify',
              defaultFirstLineIndentCm: 0,
              defaultLeftIndentCm: 0.75 + depth * 0.65,
              defaultLineHeight: 1.5,
              spaceAfterPt: 4,
              prefixText: cIdx === 0 ? prefix : undefined,
            })
          } else if (child.type === 'bulletList') {
            renderListBlock(child, false, depth + 1)
          } else if (child.type === 'orderedList') {
            renderListBlock(child, true, depth + 1)
          }
        })
      })
    }

    const renderBlock = (node: TiptapNode, blockIndex: number) => {
      switch (node.type) {
        case 'heading': {
          const level = Number(node.attrs?.level) || 2
          const sizePt = level === 1 ? 14 : level === 2 ? 13 : 12
          const defaultAlign = node.attrs?.isDocTitle ? 'center' : 'left'
          renderParagraphBlock(node, {
            defaultSizePt: sizePt,
            defaultBold: true,
            defaultAlign,
            defaultFirstLineIndentCm: 0,
            defaultLeftIndentCm: 0,
            defaultLineHeight: 1.3,
            spaceBeforePt: level === 1 ? 6 : 12,
            spaceAfterPt: 6,
            recordHeadingBlockIndex: blockIndex,
          })
          break
        }
        case 'paragraph': {
          renderParagraphBlock(node, {
            defaultSizePt: 12,
            defaultAlign: 'justify',
            defaultFirstLineIndentCm: 1.25,
            defaultLeftIndentCm: 0,
            defaultLineHeight: 1.5,
            spaceAfterPt: 6,
          })
          break
        }
        case 'blockquote': {
          const inner = node.content || []
          inner.forEach((child, idx) => {
            if (child.type === 'paragraph') {
              renderParagraphBlock(child, {
                defaultSizePt: 10,
                defaultAlign: 'justify',
                defaultFirstLineIndentCm: 0,
                defaultLeftIndentCm: 4,
                defaultLineHeight: 1.15,
                spaceBeforePt: idx === 0 ? 8 : 0,
                spaceAfterPt: idx === inner.length - 1 ? 10 : 4,
              })
            }
          })
          break
        }
        case 'bulletList':
          renderListBlock(node, false)
          break
        case 'orderedList':
          renderListBlock(node, true)
          break
        case 'abntSummary':
          renderSummaryBlock(node)
          break
        case 'table':
          renderTableBlock(node)
          break
        case 'image':
          renderImageBlock(node)
          break
        case 'horizontalRule': {
          ensureVerticalSpace(16)
          if (!dryRun) {
            currentPage().drawLine({
              start: { x: MARGIN_LEFT, y: cursorY - 6 },
              end: { x: MARGIN_LEFT + CONTENT_WIDTH, y: cursorY - 6 },
              thickness: 0.7,
              color: COLOR_BORDER,
            })
          }
          cursorY -= 14
          hasContentOnCurrentPage = true
          break
        }
        default: {
          if (Array.isArray(node.content)) {
            node.content.forEach((child) => renderBlock(child, -1))
          }
          break
        }
      }
    }

    // Garante pelo menos 1 página mesmo se o documento estiver vazio
    ensurePage()
    blocks.forEach((block, idx) => renderBlock(block, idx))

    if (!dryRun) {
      // Desenha número da página no canto superior direito (padrão ABNT) em todas as páginas reais
      pages.forEach((p, idx) => {
        const numStr = String(idx + 1)
        const numW = measureText(fonts, numStr, 10, false, false)
        p.drawText(numStr, {
          x: PAGE_WIDTH - MARGIN_RIGHT - numW,
          y: PAGE_HEIGHT - 54,
          size: 10,
          font: fonts.regular,
          color: COLOR_MUTED,
        })
      })

      // Desenha biodata do(s) autor(es) no rodapé da Página 1 (NBR 6022)
      if (biodataLines.length > 0 && pages.length > 0) {
        const p1 = pages[0]
        const blockH = computeBiodataBlockHeight(biodataLines)
        const ruleY = BOTTOM_Y + blockH - 2
        p1.drawLine({
          start: { x: MARGIN_LEFT, y: ruleY },
          end: { x: MARGIN_LEFT + 200, y: ruleY },
          thickness: 0.65,
          color: COLOR_BLACK,
        })
        let yCursor = ruleY - 12
        const maxW = Math.min(CONTENT_WIDTH, 420)
        for (const entryLines of biodataLines) {
          for (const line of entryLines) {
            drawWrappedLine(p1, line, MARGIN_LEFT, yCursor, maxW, 'left', fonts, COLOR_BLACK)
            yCursor -= 11.2
          }
          yCursor -= 2
        }
      }

      const pdfBytes = await pdfDoc.save()
      return { pdfBytes, headingPages }
    }

    return { headingPages }
  }

  // Passagem 1: calcula exatamente em qual página PDF cada seção cai
  const pass1 = await runLayoutPass(true, new Map())
  // Passagem 2: gera o PDF vetorial final com Sumário 100% sincronizado
  const pass2 = await runLayoutPass(false, pass1.headingPages)
  return pass2.pdfBytes!
}
