import {
  AlignmentType,
  BorderStyle,
  Document,
  Footer,
  Header,
  HeadingLevel,
  ImageRun,
  LeaderType,
  Packer,
  PageNumber,
  Paragraph,
  ShadingType,
  TabStopType,
  Table,
  TableCell,
  TableRow,
  TextRun,
  UnderlineType,
  WidthType,
  convertMillimetersToTwip,
  type IParagraphOptions,
} from 'docx'
import {
  collectDocumentHeadings,
  parseCssColor,
  parseFontSizePt,
  toSupIndex,
  type ExportInput,
  type SummaryLeaderStyle,
  type TiptapNode,
} from './types'
import { parseImageTargetWidthPt, prepareImageForExport } from './imageUtils'

const TWIP_PER_CM = convertMillimetersToTwip(10) // ~567 twips
const CONTENT_WIDTH_TWIP = convertMillimetersToTwip(160) // 16 cm (21 - 3 - 2)
const CONTENT_WIDTH_PT = 453.55

function mapAlignment(raw: unknown, fallback: (typeof AlignmentType)[keyof typeof AlignmentType]) {
  switch (String(raw || '').toLowerCase()) {
    case 'left':
      return AlignmentType.LEFT
    case 'center':
      return AlignmentType.CENTER
    case 'right':
      return AlignmentType.RIGHT
    case 'justify':
      return AlignmentType.JUSTIFIED
    default:
      return fallback
  }
}

function cleanFontName(rawFont: string | undefined, fallback: string): string {
  if (!rawFont) return fallback
  const first = rawFont.split(',')[0]?.replace(/["']/g, '').trim()
  return first || fallback
}

function buildTextRuns(
  nodes: TiptapNode[] | undefined,
  opts: { fontName: string; sizePt: number; bold?: boolean; italic?: boolean },
): TextRun[] {
  const runs: TextRun[] = []
  if (!Array.isArray(nodes)) return runs

  for (const child of nodes) {
    if (child.type === 'hardBreak') {
      runs.push(new TextRun({ break: 1 }))
      continue
    }

    if (child.type === 'text' && typeof child.text === 'string') {
      const marks = Array.isArray(child.marks) ? child.marks : []
      let bold = Boolean(opts.bold)
      let italic = Boolean(opts.italic)
      let underline = false
      let strike = false
      let sizePt = opts.sizePt
      let fontName = opts.fontName

      for (const m of marks) {
        if (m.type === 'bold') bold = true
        if (m.type === 'italic') italic = true
        if (m.type === 'underline') underline = true
        if (m.type === 'strike') strike = true
        if (m.type === 'textStyle') {
          if (m.attrs?.fontSize) sizePt = parseFontSizePt(m.attrs.fontSize, sizePt)
          if (typeof m.attrs?.fontFamily === 'string') {
            fontName = cleanFontName(m.attrs.fontFamily, fontName)
          }
        }
      }

      runs.push(
        new TextRun({
          text: child.text,
          bold,
          italics: italic,
          underline: underline ? { type: UnderlineType.SINGLE } : undefined,
          strike,
          font: fontName,
          size: Math.round(sizePt * 2), // Word usa meios-pontos (12pt = 24)
          color: '111111',
        }),
      )
      continue
    }

    if (Array.isArray(child.content)) {
      runs.push(...buildTextRuns(child.content, opts))
    }
  }

  return runs
}

function lineHeightToWord(rawLineHeight: unknown, fallback: number): number {
  const parsed = rawLineHeight ? parseFloat(String(rawLineHeight)) : fallback
  const mult = Number.isFinite(parsed) && parsed >= 0.9 && parsed <= 3 ? parsed : fallback
  return Math.round(mult * 240)
}

function buildParagraphFromNode(
  node: TiptapNode,
  opts: {
    fontName: string
    defaultSizePt: number
    defaultBold?: boolean
    defaultItalic?: boolean
    defaultAlign: (typeof AlignmentType)[keyof typeof AlignmentType]
    defaultFirstLineCm: number
    defaultLeftCm: number
    defaultLineHeight: number
    spaceBeforePt?: number
    spaceAfterPt?: number
    heading?: (typeof HeadingLevel)[keyof typeof HeadingLevel]
    prefixText?: string
  },
): Paragraph {
  const attrs = node.attrs || {}
  const firstLineCm =
    attrs.firstLineIndent !== null && attrs.firstLineIndent !== undefined
      ? Math.max(0, Number(attrs.firstLineIndent) || 0)
      : opts.defaultFirstLineCm
  const leftCm =
    attrs.leftIndent !== null && attrs.leftIndent !== undefined
      ? Math.max(0, Number(attrs.leftIndent) || 0)
      : opts.defaultLeftCm

  const runs = buildTextRuns(node.content, {
    fontName: opts.fontName,
    sizePt: opts.defaultSizePt,
    bold: opts.defaultBold,
    italic: opts.defaultItalic,
  })

  if (opts.prefixText) {
    runs.unshift(
      new TextRun({
        text: opts.prefixText,
        bold: Boolean(opts.defaultBold),
        italics: Boolean(opts.defaultItalic),
        font: opts.fontName,
        size: Math.round(opts.defaultSizePt * 2),
        color: '111111',
      }),
    )
  }

  const config: IParagraphOptions = {
    children: runs,
    alignment: mapAlignment(attrs.textAlign, opts.defaultAlign),
    heading: opts.heading,
    indent: {
      left: leftCm > 0 ? Math.round(leftCm * TWIP_PER_CM) : undefined,
      firstLine: firstLineCm > 0 ? Math.round(firstLineCm * TWIP_PER_CM) : undefined,
    },
    spacing: {
      before: opts.spaceBeforePt ? Math.round(opts.spaceBeforePt * 20) : 0,
      after: opts.spaceAfterPt !== undefined ? Math.round(opts.spaceAfterPt * 20) : 120,
      line: lineHeightToWord(attrs.lineHeight, opts.defaultLineHeight),
    },
  }

  return new Paragraph(config)
}

function buildSummaryParagraphs(
  summaryNode: TiptapNode,
  allBlocks: TiptapNode[],
  fontName: string,
): Paragraph[] {
  const attrs = summaryNode.attrs || {}
  const leaderRaw = String(attrs.leaderStyle || 'dots') as SummaryLeaderStyle
  const leaderType =
    leaderRaw === 'dashed'
      ? LeaderType.HYPHEN
      : leaderRaw === 'solid'
      ? LeaderType.UNDERSCORE
      : leaderRaw === 'none'
      ? LeaderType.NONE
      : LeaderType.DOT

  // Prefere os itens já sincronizados no nó (com páginas calculadas), ou coleta automaticamente das seções
  const storedItems = Array.isArray(attrs.items)
    ? (attrs.items as Array<{ text?: string; level?: number; page?: number }>).filter((it) => it?.text)
    : []

  const items =
    storedItems.length > 0
      ? storedItems.map((it) => ({
          text: String(it.text || ''),
          level: Number(it.level) || 0,
          page: Number(it.page) || 1,
        }))
      : collectDocumentHeadings(allBlocks).map((h) => ({
          text: h.text,
          level: h.level,
          page: 1,
        }))

  const out: Paragraph[] = [
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: 160, after: 240, line: 300 },
      children: [
        new TextRun({
          text: 'SUMÁRIO',
          bold: true,
          font: fontName,
          size: 28,
          color: '111111',
        }),
      ],
    }),
  ]

  if (items.length === 0) {
    out.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { after: 200 },
        children: [
          new TextRun({
            text: 'Nenhuma seção encontrada no documento.',
            italics: true,
            font: fontName,
            size: 22,
            color: '666666',
          }),
        ],
      }),
    )
    return out
  }

  for (const item of items) {
    const leftTwip = item.level === 0 ? 0 : item.level === 1 ? Math.round(0.8 * TWIP_PER_CM) : Math.round(1.6 * TWIP_PER_CM)
    const bold = item.level === 0
    const italics = item.level === 2

    out.push(
      new Paragraph({
        alignment: AlignmentType.LEFT,
        indent: leftTwip > 0 ? { left: leftTwip } : undefined,
        spacing: { before: 0, after: 80, line: 300 },
        tabStops: [
          {
            type: TabStopType.RIGHT,
            position: CONTENT_WIDTH_TWIP,
            leader: leaderType,
          },
        ],
        children: [
          new TextRun({
            text: item.text,
            bold,
            italics,
            font: fontName,
            size: 24,
            color: '111111',
          }),
          new TextRun({
            text: `\t${item.page}`,
            font: fontName,
            size: 24,
            color: '111111',
          }),
        ],
      }),
    )
  }

  out.push(new Paragraph({ spacing: { after: 140 }, children: [] }))
  return out
}

function buildWordTable(tableNode: TiptapNode, fontName: string): Table | null {
  const rows = (tableNode.content || []).filter((r) => r.type === 'tableRow')
  if (rows.length === 0) return null

  const tableWidthPct = Math.max(35, Math.min(100, Number(tableNode.attrs?.tableWidth) || 100))
  const tableWidthTwip = Math.round((CONTENT_WIDTH_TWIP * tableWidthPct) / 100)
  const tableAlignRaw = String(tableNode.attrs?.tableAlign || 'center')
  const tableAlignment =
    tableAlignRaw === 'left'
      ? AlignmentType.LEFT
      : tableAlignRaw === 'right'
      ? AlignmentType.RIGHT
      : AlignmentType.CENTER

  let colCount = 1
  for (const row of rows) {
    const count = (row.content || []).reduce((sum, cell) => sum + Math.max(1, Number(cell.attrs?.colspan) || 1), 0)
    if (count > colCount) colCount = count
  }

  const colWidthsTwip: number[] = new Array(colCount).fill(Math.round(tableWidthTwip / colCount))
  const firstCells = rows[0].content || []
  const hasCustomCols = firstCells.length === colCount && firstCells.some((c) => Number(c.attrs?.colWidthPct) > 0)
  if (hasCustomCols) {
    const rawPcts = firstCells.map((c) => {
      const v = Number(c.attrs?.colWidthPct)
      return Number.isFinite(v) && v > 0 ? v : 100 / colCount
    })
    const sumPct = rawPcts.reduce((a, b) => a + b, 0) || 100
    for (let c = 0; c < colCount; c++) {
      colWidthsTwip[c] = Math.max(480, Math.round((rawPcts[c] / sumPct) * tableWidthTwip))
    }
  }

  const borderDef = {
    style: BorderStyle.SINGLE,
    size: 4,
    color: '7A7F7A',
  }

  const wordRows = rows.map((row) => {
    const cells = row.content || []
    let colIdx = 0
    const wordCells = cells.map((cell) => {
      const colspan = Math.max(1, Number(cell.attrs?.colspan) || 1)
      const rowspan = Math.max(1, Number(cell.attrs?.rowspan) || 1)
      let cellTwip = 0
      for (let k = 0; k < colspan && colIdx + k < colCount; k++) {
        cellTwip += colWidthsTwip[colIdx + k]
      }
      if (cellTwip <= 0) cellTwip = Math.round(tableWidthTwip / colCount)
      colIdx += colspan

      const isHeader = cell.type === 'tableHeader'
      const parsedBg = parseCssColor(cell.attrs?.backgroundColor)
      const fillHex = parsedBg ? parsedBg.hex : isHeader ? 'ECEEE9' : undefined

      const cellParagraphs = (cell.content || []).map((cb) =>
        buildParagraphFromNode(cb, {
          fontName,
          defaultSizePt: 10,
          defaultBold: isHeader,
          defaultAlign: AlignmentType.LEFT,
          defaultFirstLineCm: 0,
          defaultLeftCm: 0,
          defaultLineHeight: 1.15,
          spaceBeforePt: 0,
          spaceAfterPt: 2,
        }),
      )

      return new TableCell({
        width: { size: cellTwip, type: WidthType.DXA },
        columnSpan: colspan > 1 ? colspan : undefined,
        rowSpan: rowspan > 1 ? rowspan : undefined,
        shading: fillHex ? { type: ShadingType.CLEAR, color: 'auto', fill: fillHex } : undefined,
        margins: { top: 80, bottom: 80, left: 110, right: 110 },
        borders: {
          top: borderDef,
          bottom: borderDef,
          left: borderDef,
          right: borderDef,
        },
        children: cellParagraphs.length > 0 ? cellParagraphs : [new Paragraph({ children: [] })],
      })
    })

    return new TableRow({
      tableHeader: (row.content || []).every((c) => c.type === 'tableHeader'),
      children: wordCells,
    })
  })

  return new Table({
    alignment: tableAlignment,
    width: { size: tableWidthTwip, type: WidthType.DXA },
    columnWidths: colWidthsTwip,
    rows: wordRows,
  })
}

async function buildImageParagraphs(imgNode: TiptapNode, fontName: string): Promise<Paragraph[]> {
  const prep = await prepareImageForExport(imgNode.attrs || {})
  if (!prep) return []

  const attrs = imgNode.attrs || {}
  const caption = String(attrs.caption || '').trim()
  const source = String(attrs.source || '').trim()
  const align = mapAlignment(attrs.align, AlignmentType.CENTER)

  const targetWpt = parseImageTargetWidthPt(attrs.width, CONTENT_WIDTH_PT)
  const pxW = Math.round(targetWpt / 0.75)
  const pxH = Math.max(1, Math.round((pxW * prep.heightPx) / Math.max(1, prep.widthPx)))

  const out: Paragraph[] = []

  if (caption) {
    out.push(
      new Paragraph({
        alignment: align,
        spacing: { before: 120, after: 60, line: 276 },
        children: [
          new TextRun({
            text: caption,
            font: fontName,
            size: 20,
            color: '111111',
          }),
        ],
      }),
    )
  }

  out.push(
    new Paragraph({
      alignment: align,
      spacing: { before: caption ? 0 : 120, after: source ? 60 : 140 },
      children: [
        new ImageRun({
          type: prep.mimeType === 'image/png' ? 'png' : 'jpg',
          data: prep.bytes,
          transformation: {
            width: pxW,
            height: pxH,
          },
        }),
      ],
    }),
  )

  if (source) {
    out.push(
      new Paragraph({
        alignment: align,
        spacing: { before: 0, after: 140, line: 276 },
        children: [
          new TextRun({
            text: source,
            font: fontName,
            size: 20,
            color: '111111',
          }),
        ],
      }),
    )
  }

  return out
}

function buildListParagraphs(
  listNode: TiptapNode,
  ordered: boolean,
  fontName: string,
  depth = 0,
): Paragraph[] {
  const out: Paragraph[] = []
  const items = (listNode.content || []).filter((n) => n.type === 'listItem')
  items.forEach((item, idx) => {
    const prefix = ordered ? `${idx + 1}. ` : '• '
    const children = item.content || []
    children.forEach((child, cIdx) => {
      if (child.type === 'paragraph') {
        out.push(
          buildParagraphFromNode(child, {
            fontName,
            defaultSizePt: 12,
            defaultAlign: AlignmentType.JUSTIFIED,
            defaultFirstLineCm: 0,
            defaultLeftCm: 0.75 + depth * 0.65,
            defaultLineHeight: 1.5,
            spaceAfterPt: 4,
            prefixText: cIdx === 0 ? prefix : undefined,
          }),
        )
      } else if (child.type === 'bulletList') {
        out.push(...buildListParagraphs(child, false, fontName, depth + 1))
      } else if (child.type === 'orderedList') {
        out.push(...buildListParagraphs(child, true, fontName, depth + 1))
      }
    })
  })
  return out
}

/**
 * Gera um documento Word (.docx) 100% editável no padrão ABNT (A4, margens 3/2 cm,
 * recuos de parágrafo e citação longa, sumário com tabulação, tabelas, imagens e biodata).
 */
export async function generateAbntDocx(input: ExportInput): Promise<Uint8Array> {
  const fontName = cleanFontName(input.fontFamily, 'Times New Roman')
  const docNode = (input.content || { type: 'doc', content: [] }) as TiptapNode
  const blocks = Array.isArray(docNode.content) ? docNode.content : []
  const bodyChildren: Array<Paragraph | Table> = []

  const appendBlock = async (node: TiptapNode) => {
    switch (node.type) {
      case 'heading': {
        const level = Number(node.attrs?.level) || 2
        const sizePt = level === 1 ? 14 : level === 2 ? 13 : 12
        const heading =
          level === 1
            ? HeadingLevel.HEADING_1
            : level === 2
            ? HeadingLevel.HEADING_2
            : HeadingLevel.HEADING_3
        bodyChildren.push(
          buildParagraphFromNode(node, {
            fontName,
            defaultSizePt: sizePt,
            defaultBold: true,
            defaultAlign: node.attrs?.isDocTitle ? AlignmentType.CENTER : AlignmentType.LEFT,
            defaultFirstLineCm: 0,
            defaultLeftCm: 0,
            defaultLineHeight: 1.3,
            spaceBeforePt: level === 1 ? 6 : 12,
            spaceAfterPt: 6,
            heading,
          }),
        )
        break
      }
      case 'paragraph': {
        bodyChildren.push(
          buildParagraphFromNode(node, {
            fontName,
            defaultSizePt: 12,
            defaultAlign: AlignmentType.JUSTIFIED,
            defaultFirstLineCm: 1.25,
            defaultLeftCm: 0,
            defaultLineHeight: 1.5,
            spaceAfterPt: 6,
          }),
        )
        break
      }
      case 'blockquote': {
        const inner = node.content || []
        inner.forEach((child, idx) => {
          if (child.type === 'paragraph') {
            bodyChildren.push(
              buildParagraphFromNode(child, {
                fontName,
                defaultSizePt: 10,
                defaultAlign: AlignmentType.JUSTIFIED,
                defaultFirstLineCm: 0,
                defaultLeftCm: 4,
                defaultLineHeight: 1.15,
                spaceBeforePt: idx === 0 ? 8 : 0,
                spaceAfterPt: idx === inner.length - 1 ? 10 : 4,
              }),
            )
          }
        })
        break
      }
      case 'bulletList':
        bodyChildren.push(...buildListParagraphs(node, false, fontName))
        break
      case 'orderedList':
        bodyChildren.push(...buildListParagraphs(node, true, fontName))
        break
      case 'abntSummary':
        bodyChildren.push(...buildSummaryParagraphs(node, blocks, fontName))
        break
      case 'table': {
        const tbl = buildWordTable(node, fontName)
        if (tbl) {
          bodyChildren.push(tbl)
          bodyChildren.push(new Paragraph({ spacing: { after: 100 }, children: [] }))
        }
        break
      }
      case 'image':
        bodyChildren.push(...(await buildImageParagraphs(node, fontName)))
        break
      case 'horizontalRule':
        bodyChildren.push(
          new Paragraph({
            border: {
              bottom: { style: BorderStyle.SINGLE, size: 6, color: '888888', space: 4 },
            },
            spacing: { before: 120, after: 120 },
            children: [],
          }),
        )
        break
      default:
        if (Array.isArray(node.content)) {
          for (const child of node.content) {
            await appendBlock(child)
          }
        }
        break
    }
  }

  for (const block of blocks) {
    await appendBlock(block)
  }

  if (bodyChildren.length === 0) {
    bodyChildren.push(new Paragraph({ children: [] }))
  }

  const pageNumberHeader = new Header({
    children: [
      new Paragraph({
        alignment: AlignmentType.RIGHT,
        children: [
          new TextRun({
            children: [PageNumber.CURRENT],
            font: fontName,
            size: 20,
            color: '555555',
          }),
        ],
      }),
    ],
  })

  const firstPageBiodataFooter =
    input.authors.length > 0
      ? new Footer({
          children: input.authors.map(
            (a, idx) =>
              new Paragraph({
                alignment: AlignmentType.LEFT,
                spacing: { before: idx === 0 ? 40 : 0, after: 40, line: 240 },
                border:
                  idx === 0
                    ? { top: { style: BorderStyle.SINGLE, size: 6, color: '111111', space: 4 } }
                    : undefined,
                children: [
                  new TextRun({
                    text: `${toSupIndex(idx + 1)} ${a.biodata.trim()}`,
                    font: fontName,
                    size: 18,
                    color: '111111',
                  }),
                ],
              }),
          ),
        })
      : undefined

  const doc = new Document({
    title: input.title || 'Documento ABNT',
    creator: 'MobileText',
    styles: {
      default: {
        document: {
          run: {
            font: fontName,
            size: 24,
            color: '111111',
          },
        },
      },
    },
    sections: [
      {
        properties: {
          titlePage: Boolean(firstPageBiodataFooter),
          page: {
            size: {
              width: convertMillimetersToTwip(210),
              height: convertMillimetersToTwip(297),
            },
            margin: {
              top: convertMillimetersToTwip(30),
              left: convertMillimetersToTwip(30),
              right: convertMillimetersToTwip(20),
              bottom: convertMillimetersToTwip(20),
              header: convertMillimetersToTwip(18),
              footer: convertMillimetersToTwip(15),
            },
          },
        },
        headers: {
          default: pageNumberHeader,
          first: firstPageBiodataFooter ? pageNumberHeader : undefined,
        },
        footers: firstPageBiodataFooter
          ? {
              first: firstPageBiodataFooter,
              default: new Footer({ children: [] }),
            }
          : undefined,
        children: bodyChildren,
      },
    ],
  })

  const buffer = await Packer.toArrayBuffer(doc)
  return new Uint8Array(buffer)
}
