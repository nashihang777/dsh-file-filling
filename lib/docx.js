/**
 * DOCX (WordprocessingML) support for the file-filling plugin.
 *
 * The plugin ships no runtime dependencies, so this module contains:
 *   - buildDocx(model)        : build a complete, valid OOXML package
 *   - readDocx(buffer)        : parse a package into a neutral block model
 *   - fillDocxTemplate(...)   : replace placeholder text inside a template
 *
 * Everything is plain ESM and runs on Node >= 20. ZIP packing/unpacking is
 * delegated to ./zip.js.
 *
 * Design notes
 * ------------
 * * The writer always emits explicit run fonts and sizes so previews and
 *   converters (LibreOffice, pandoc, Word) agree on the result.
 * * The default typography follows common Chinese official-document practice
 *   (A4, wide top/bottom margins, 宋体 body, 黑体 headings, 1.5 line spacing).
 * * The reader is a tolerant, hand-written XML walker: a damaged part never
 *   throws, it degrades to an empty result plus a `warning` string.
 * * The template filler rewrites only `w:t` text nodes of paragraphs, so all
 *   unrelated XML bytes (formatting, headers, footers, images, relationships)
 *   are preserved.
 */

import { unzip, zip } from './zip.js'

/* ------------------------------------------------------------------------- */
/* XML helpers                                                               */
/* ------------------------------------------------------------------------- */

const XML_ENTITIES = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
}

/** Escape text for use in XML text nodes and attribute values. */
function escapeXml(value) {
  return String(value).replace(/[&<>"']/g, (character) => {
    switch (character) {
      case '&':
        return '&amp;'
      case '<':
        return '&lt;'
      case '>':
        return '&gt;'
      case '"':
        return '&quot;'
      default:
        return '&apos;'
    }
  })
}

/** Decode the five XML entities plus numeric character references. */
function decodeXml(value) {
  return String(value).replace(
    /&(?:#(\d+)|#x([0-9a-fA-F]+)|(amp|lt|gt|quot|apos));/g,
    (whole, decimal, hex, named) => {
      if (decimal !== undefined) {
        const code = Number.parseInt(decimal, 10)
        return code >= 0 && code <= 0x10ffff ? String.fromCodePoint(code) : whole
      }
      if (hex !== undefined) {
        const code = Number.parseInt(hex, 16)
        return code >= 0 && code <= 0x10ffff ? String.fromCodePoint(code) : whole
      }
      return XML_ENTITIES[named] ?? whole
    },
  )
}

/**
 * Coerce arbitrary model input to a string without ever throwing.
 * Objects/arrays/functions become '' (never "[object Object]").
 */
function asText(value) {
  if (value === null || value === undefined) return ''
  if (typeof value === 'string') return value
  if (typeof value === 'number' || typeof value === 'boolean' || typeof value === 'bigint') {
    return String(value)
  }
  return ''
}

/** Normalise line endings so downstream code only deals with `\n`. */
function normaliseNewlines(value) {
  return String(value).replace(/\r\n?/g, '\n')
}

/* ------------------------------------------------------------------------- */
/* A tiny, tolerant XML parser                                                */
/* ------------------------------------------------------------------------- */

function createNode(name) {
  return { name, attrs: Object.create(null), children: [] }
}

function parseAttributes(source) {
  const attrs = Object.create(null)
  const pattern = /([A-Za-z_][\w.:-]*)\s*=\s*(?:"([^"]*)"|'([^']*)')/g
  let match
  while ((match = pattern.exec(source)) !== null) {
    attrs[match[1]] = match[2] !== undefined ? match[2] : match[3]
  }
  return attrs
}

/**
 * Parse an XML document into a light tree of `{name, attrs, children}` nodes.
 * Text nodes are stored as `{name: '#text', text}` so document order is kept.
 *
 * The parser is intentionally forgiving: unknown/ill-formed fragments are
 * skipped instead of throwing, which is what a preview needs.
 */
function parseXml(xml) {
  const root = createNode('#root')
  const stack = [root]
  const length = xml.length
  let position = 0
  let malformed = false

  const appendText = (source) => {
    if (!source) return
    stack[stack.length - 1].children.push({ name: '#text', text: source })
  }

  while (position < length) {
    const open = xml.indexOf('<', position)
    if (open < 0) {
      appendText(xml.slice(position))
      break
    }
    if (open > position) appendText(xml.slice(position, open))

    if (xml.startsWith('<!--', open)) {
      const end = xml.indexOf('-->', open + 4)
      position = end < 0 ? length : end + 3
      continue
    }
    if (xml.startsWith('<![CDATA[', open)) {
      const end = xml.indexOf(']]>', open + 9)
      appendText(xml.slice(open + 9, end < 0 ? length : end))
      position = end < 0 ? length : end + 3
      continue
    }
    if (xml.startsWith('<?', open)) {
      const end = xml.indexOf('?>', open + 2)
      position = end < 0 ? length : end + 2
      continue
    }
    if (xml.startsWith('<!', open)) {
      const end = xml.indexOf('>', open + 2)
      position = end < 0 ? length : end + 1
      continue
    }

    // Find the end of the tag, ignoring `>` inside quoted attribute values.
    let index = open + 1
    let quote = ''
    while (index < length) {
      const character = xml[index]
      if (quote) {
        if (character === quote) quote = ''
      } else if (character === '"' || character === "'") {
        quote = character
      } else if (character === '>') {
        break
      }
      index += 1
    }
    if (index >= length) {
      malformed = true
      break
    }

    const raw = xml.slice(open, index + 1)
    if (raw[1] === '/') {
      const name = raw.slice(2, -1).trim()
      let matched = false
      for (let depth = stack.length - 1; depth > 0; depth -= 1) {
        if (stack[depth].name === name) {
          stack.length = depth
          matched = true
          break
        }
      }
      if (!matched) malformed = true
    } else {
      const selfClosing = raw[raw.length - 2] === '/'
      const inner = selfClosing ? raw.slice(1, -2) : raw.slice(1, -1)
      const nameMatch = /^([A-Za-z_][\w.:-]*)([\s\S]*)$/.exec(inner)
      if (nameMatch) {
        const node = createNode(nameMatch[1])
        node.attrs = parseAttributes(nameMatch[2])
        stack[stack.length - 1].children.push(node)
        if (!selfClosing) stack.push(node)
      } else {
        malformed = true
      }
    }
    position = index + 1
  }

  if (stack.length > 1) malformed = true
  root.malformed = malformed
  return root
}

function childByName(node, name) {
  if (!node) return null
  for (const child of node.children) {
    if (child.name === name) return child
  }
  return null
}

/** Depth-first search for the first element with the given name. */
function findFirstElement(node, name) {
  if (!node) return null
  for (const child of node.children) {
    if (child.name === '#text') continue
    if (child.name === name) return child
    const found = findFirstElement(child, name)
    if (found) return found
  }
  return null
}

function childrenByName(node, name) {
  if (!node) return []
  return node.children.filter((child) => child.name === name)
}

function attribute(node, name) {
  if (!node) return undefined
  return node.attrs[name]
}

/** Concatenated text of directly nested `#text` nodes. */
function elementText(node) {
  if (!node) return ''
  let text = ''
  for (const child of node.children) {
    if (child.name === '#text') text += child.text
  }
  return text
}

/* ------------------------------------------------------------------------- */
/* Writer: fonts, sizes, spacing constants                                   */
/* ------------------------------------------------------------------------- */

const NS_W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main'
const NS_R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
const NS_CT = 'http://schemas.openxmlformats.org/package/2006/content-types'
const NS_PKG_REL = 'http://schemas.openxmlformats.org/package/2006/relationships'
const NS_CP = 'http://schemas.openxmlformats.org/package/2006/metadata/core-properties'
const NS_DC = 'http://purl.org/dc/elements/1.1/'
const NS_DCTERMS = 'http://purl.org/dc/terms/'
const NS_XSI = 'http://www.w3.org/2001/XMLSchema-instance'
const NS_EP = 'http://schemas.openxmlformats.org/officeDocument/2006/extended-properties'

/** Font stacks: eastAsia drives Chinese glyphs, ascii/hAnsi drive Latin. */
const FONT_BODY = { eastAsia: '宋体', ascii: 'Times New Roman', hAnsi: 'Times New Roman' }
const FONT_HEADING = { eastAsia: '黑体', ascii: 'Arial', hAnsi: 'Arial' }

/** A4 portrait in twips plus the Chinese official-document margins. */
const PAGE = {
  width: 11906,
  height: 16838,
  margin: { top: 2098, bottom: 1984, left: 1588, right: 1474, header: 851, footer: 992 },
}
/** Usable text width in twips, used to size table grid columns. */
const CONTENT_WIDTH = PAGE.width - PAGE.margin.left - PAGE.margin.right

const SIZE_BODY = 24 // 12pt
const SIZE_TITLE = 44 // 22pt
const SIZE_HEADING = { 1: 32, 2: 28, 3: 24, 4: 24, 5: 24, 6: 24 } // 16/14/12pt
const SIZE_TABLE = 21 // 10.5pt
const SIZE_NOTE = 21 // 10.5pt
const SIZE_FOOTER = 18 // 9pt

const SPACING_BODY = '<w:spacing w:before="0" w:after="0" w:line="360" w:lineRule="auto"/>'
const INDENT_FIRST_LINE = '<w:ind w:firstLineChars="200" w:firstLine="480"/>'

/** Build run properties. Fonts and size are always explicit. */
function rPrXml({ font = FONT_BODY, size = SIZE_BODY, bold = false, italic = false, color = '' } = {}) {
  const parts = ['<w:rPr>']
  parts.push(
    `<w:rFonts w:ascii="${font.ascii}" w:hAnsi="${font.hAnsi}" ` +
      `w:eastAsia="${font.eastAsia}" w:cs="${font.ascii}"/>`,
  )
  if (bold) parts.push('<w:b/><w:bCs/>')
  if (italic) parts.push('<w:i/><w:iCs/>')
  if (color) parts.push(`<w:color w:val="${color}"/>`)
  parts.push(`<w:sz w:val="${size}"/><w:szCs w:val="${size}"/>`)
  parts.push('<w:lang w:val="en-US" w:eastAsia="zh-CN"/>')
  parts.push('</w:rPr>')
  return parts.join('')
}

/**
 * Render text (which may contain `\n` / `\t`) as one or more runs that share
 * the same run properties. Tabs and hard breaks become their own runs.
 */
function textRunsXml(value, runProperties) {
  const text = normaliseNewlines(asText(value))
  if (text === '') return ''
  const chunks = text.split(/(\n|\t)/)
  const out = []
  for (const chunk of chunks) {
    if (chunk === '') continue
    if (chunk === '\n') out.push(`<w:r>${runProperties}<w:br/></w:r>`)
    else if (chunk === '\t') out.push(`<w:r>${runProperties}<w:tab/></w:r>`)
    else out.push(`<w:r>${runProperties}<w:t xml:space="preserve">${escapeXml(chunk)}</w:t></w:r>`)
  }
  return out.join('')
}

/** Translate model alignment names into `w:jc` values. */
function alignToJc(value) {
  switch (String(value ?? '').trim().toLowerCase()) {
    case 'left':
    case 'start':
      return 'left'
    case 'center':
    case 'centre':
      return 'center'
    case 'right':
    case 'end':
      return 'right'
    case 'justify':
    case 'both':
    case 'distributed':
      return 'both'
    default:
      return ''
  }
}

function paragraphXml(properties, runs) {
  return `<w:p>${properties}${runs}</w:p>`
}

/** Empty paragraph, used as the document fallback and after trailing tables. */
function emptyParagraphXml() {
  return `<w:p><w:pPr>${SPACING_BODY}</w:pPr></w:p>`
}

/* ------------------------------------------------------------------------- */
/* Writer: block rendering                                                   */
/* ------------------------------------------------------------------------- */

function titleParagraphXml(text) {
  const properties =
    '<w:pPr><w:pStyle w:val="Title"/>' +
    '<w:spacing w:before="240" w:after="240" w:line="360" w:lineRule="auto"/>' +
    '<w:ind w:firstLine="0"/><w:jc w:val="center"/></w:pPr>'
  const runs = textRunsXml(text, rPrXml({ font: FONT_HEADING, size: SIZE_TITLE, bold: true }))
  return paragraphXml(properties, runs)
}

function headingParagraphXml(level, text) {
  const safeLevel = Math.min(6, Math.max(1, Number.parseInt(level, 10) || 1))
  const size = SIZE_HEADING[safeLevel] ?? SIZE_HEADING[3]
  const before = safeLevel === 1 ? '240' : safeLevel === 2 ? '180' : '120'
  const outline = safeLevel <= 3 ? `<w:outlineLvl w:val="${safeLevel - 1}"/>` : ''
  const properties =
    `<w:pPr><w:pStyle w:val="Heading${safeLevel}"/><w:keepNext/><w:keepLines/>` +
    `<w:spacing w:before="${before}" w:after="120" w:line="360" w:lineRule="auto"/>` +
    `<w:ind w:firstLine="0"/><w:jc w:val="left"/>${outline}</w:pPr>`
  const runs = textRunsXml(
    text,
    rPrXml({ font: FONT_HEADING, size, bold: true }),
  )
  return paragraphXml(properties, runs)
}

function bodyParagraphXml(block) {
  const align = alignToJc(block.align) || 'both'
  const properties =
    `<w:pPr>${SPACING_BODY}${INDENT_FIRST_LINE}<w:jc w:val="${align}"/></w:pPr>`
  const runs = textRunsXml(
    block.text,
    rPrXml({
      font: FONT_BODY,
      size: SIZE_BODY,
      bold: block.bold === true,
      italic: block.italic === true,
    }),
  )
  return paragraphXml(properties, runs)
}

function quoteParagraphXml(text) {
  const properties =
    '<w:pPr><w:pStyle w:val="Quote"/>' +
    '<w:pBdr><w:left w:val="single" w:sz="18" w:space="8" w:color="A6A6A6"/></w:pBdr>' +
    '<w:spacing w:before="120" w:after="120" w:line="360" w:lineRule="auto"/>' +
    '<w:ind w:left="840" w:right="420"/><w:jc w:val="both"/></w:pPr>'
  const runs = textRunsXml(text, rPrXml({ font: FONT_BODY, size: SIZE_BODY, color: '404040' }))
  return paragraphXml(properties, runs)
}

function noteParagraphXml(text) {
  const properties =
    '<w:pPr><w:pStyle w:val="Note"/>' +
    '<w:spacing w:before="60" w:after="120" w:line="300" w:lineRule="auto"/>' +
    '<w:ind w:firstLineChars="200" w:firstLine="420"/><w:jc w:val="both"/></w:pPr>'
  const runs = textRunsXml(text, rPrXml({ font: FONT_BODY, size: SIZE_NOTE, color: '595959' }))
  return paragraphXml(properties, runs)
}

function pageBreakParagraphXml() {
  const properties = '<w:pPr><w:spacing w:before="0" w:after="0"/></w:pPr>'
  const runProperties = rPrXml({ font: FONT_BODY, size: SIZE_BODY })
  return paragraphXml(properties, `<w:r>${runProperties}<w:br w:type="page"/></w:r>`)
}

/**
 * Render a list block as real numbered paragraphs (w:numPr), never as text
 * prefixes. `numId` 1 is the bullet list, 2 the decimal list.
 */
function listParagraphsXml(items, numId) {
  if (!Array.isArray(items)) return []
  const out = []
  for (const item of items) {
    const text = normaliseNewlines(asText(item))
    if (text.trim() === '') continue
    const properties =
      '<w:pPr>' +
      `<w:numPr><w:ilvl w:val="0"/><w:numId w:val="${numId}"/></w:numPr>` +
      `${SPACING_BODY}<w:ind w:left="420" w:hanging="420"/><w:jc w:val="both"/></w:pPr>`
    const runs = textRunsXml(text, rPrXml({ font: FONT_BODY, size: SIZE_BODY }))
    out.push(paragraphXml(properties, runs))
  }
  return out
}

function tableBorderXml() {
  const border = (side) =>
    `<w:${side} w:val="single" w:sz="4" w:space="0" w:color="auto"/>`
  return (
    '<w:tblBorders>' +
    border('top') +
    border('left') +
    border('bottom') +
    border('right') +
    border('insideH') +
    border('insideV') +
    '</w:tblBorders>'
  )
}

/** Build a real `w:tbl`; header row gets shading, bold text and repeat flag. */
function tableXml(block) {
  const header = Array.isArray(block.header) ? block.header.map((cell) => asText(cell)) : null
  const rawRows = Array.isArray(block.rows) ? block.rows : []
  const dataRows = rawRows.map((row) => (Array.isArray(row) ? row.map((cell) => asText(cell)) : [asText(row)]))
  const allRows = header && header.length > 0 ? [header, ...dataRows] : dataRows
  if (allRows.length === 0) return ''

  const columnCount = Math.max(1, ...allRows.map((row) => row.length))
  const padded = allRows.map((row) => {
    const copy = row.slice(0, columnCount)
    while (copy.length < columnCount) copy.push('')
    return copy
  })

  // Optional percentage widths: normalised so they always sum to 100%.
  let percentages = null
  if (Array.isArray(block.widths) && block.widths.length === columnCount) {
    const numbers = block.widths.map((value) => Number(value))
    if (numbers.every((value) => Number.isFinite(value) && value > 0)) {
      const total = numbers.reduce((sum, value) => sum + value, 0)
      percentages = numbers.map((value) => (value / total) * 100)
    }
  }
  const gridWidths = percentages
    ? percentages.map((percentage) => Math.round((percentage / 100) * CONTENT_WIDTH))
    : new Array(columnCount).fill(Math.round(CONTENT_WIDTH / columnCount))

  const properties = [
    '<w:tblPr>',
    '<w:tblStyle w:val="TableGrid"/>',
    percentages
      ? '<w:tblW w:w="5000" w:type="pct"/>'
      : '<w:tblW w:w="0" w:type="auto"/>',
    tableBorderXml(),
    '<w:tblLayout w:type="autofit"/>',
    '<w:tblCellMar><w:top w:w="28" w:type="dxa"/><w:left w:w="108" w:type="dxa"/>' +
      '<w:bottom w:w="28" w:type="dxa"/><w:right w:w="108" w:type="dxa"/></w:tblCellMar>',
    '<w:tblLook w:val="04A0" w:firstRow="1" w:lastRow="0" w:firstColumn="0" ' +
      'w:lastColumn="0" w:noHBand="0" w:noVBand="1"/>',
    '</w:tblPr>',
  ].join('')

  const grid =
    '<w:tblGrid>' +
    gridWidths.map((width) => `<w:gridCol w:w="${width}"/>`).join('') +
    '</w:tblGrid>'

  const rowsXml = padded.map((row, rowIndex) => {
    const isHeader = rowIndex === 0 && header !== null && header.length > 0
    const trProperties = isHeader
      ? '<w:trPr><w:cantSplit/><w:tblHeader/></w:trPr>'
      : '<w:trPr><w:cantSplit/></w:trPr>'

    const cells = row.map((text, columnIndex) => {
      const cellWidth = percentages
        ? `<w:tcW w:w="${Math.round(percentages[columnIndex] * 50)}" w:type="pct"/>`
        : `<w:tcW w:w="${gridWidths[columnIndex]}" w:type="dxa"/>`
      const shading = isHeader ? '<w:shd w:val="clear" w:color="auto" w:fill="D9D9D9"/>' : ''
      const cellProperties = `<w:tcPr>${cellWidth}${shading}<w:vAlign w:val="center"/></w:tcPr>`
      const paragraphProperties =
        '<w:pPr><w:spacing w:before="0" w:after="0" w:line="300" w:lineRule="auto"/>' +
        '<w:ind w:firstLine="0"/>' +
        `<w:jc w:val="${isHeader ? 'center' : 'left'}"/></w:pPr>`
      const runs = textRunsXml(
        text,
        rPrXml({ font: FONT_BODY, size: SIZE_TABLE, bold: isHeader }),
      )
      return `<w:tc>${cellProperties}<w:p>${paragraphProperties}${runs}</w:p></w:tc>`
    })

    return `<w:tr>${trProperties}${cells.join('')}</w:tr>`
  })

  return `<w:tbl>${properties}${grid}${rowsXml.join('')}</w:tbl>`
}

/** Render the model's block list into body XML. Never throws. */
function renderBlocks(blocks) {
  const out = []
  for (const block of blocks) {
    if (!block || typeof block !== 'object') continue
    const type = String(block.type ?? '').trim().toLowerCase()
    switch (type) {
      case 'title':
        out.push(titleParagraphXml(block.text))
        break
      case 'heading': {
        const text = asText(block.text)
        if (text.trim() === '') break
        out.push(headingParagraphXml(block.level, text))
        break
      }
      case 'p':
      case 'paragraph':
      case 'text':
        out.push(bodyParagraphXml(block))
        break
      case 'bullet':
      case 'bullets':
      case 'ul':
        out.push(...listParagraphsXml(block.items, 1))
        break
      case 'number':
      case 'numbered':
      case 'ol':
      case 'ordered':
        out.push(...listParagraphsXml(block.items, 2))
        break
      case 'table':
        out.push(tableXml(block))
        break
      case 'quote':
      case 'blockquote':
        out.push(quoteParagraphXml(block.text))
        break
      case 'note':
        out.push(noteParagraphXml(block.text))
        break
      case 'pagebreak':
      case 'page-break':
      case 'page_break':
        out.push(pageBreakParagraphXml())
        break
      default:
        // Unknown block types are ignored on purpose.
        break
    }
  }
  const content = out.filter((fragment) => fragment !== '').join('')
  if (content === '') return emptyParagraphXml()
  // A table as the very last body element is technically invalid; add a spacer.
  if (content.endsWith('</w:tbl>')) return content + emptyParagraphXml()
  return content
}

/* ------------------------------------------------------------------------- */
/* Writer: package parts                                                     */
/* ------------------------------------------------------------------------- */

const XML_HEADER = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'

function contentTypesXml() {
  return (
    XML_HEADER +
    `<Types xmlns="${NS_CT}">` +
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
    '<Default Extension="xml" ContentType="application/xml"/>' +
    '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>' +
    '<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>' +
    '<Override PartName="/word/numbering.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml"/>' +
    '<Override PartName="/word/settings.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.settings+xml"/>' +
    '<Override PartName="/word/footer1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/>' +
    '<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>' +
    '<Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/>' +
    '</Types>'
  )
}

function packageRelsXml() {
  return (
    XML_HEADER +
    `<Relationships xmlns="${NS_PKG_REL}">` +
    `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>` +
    `<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>` +
    `<Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties" Target="docProps/app.xml"/>` +
    '</Relationships>'
  )
}

function documentRelsXml() {
  return (
    XML_HEADER +
    `<Relationships xmlns="${NS_PKG_REL}">` +
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>' +
    '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/numbering" Target="numbering.xml"/>' +
    '<Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/settings" Target="settings.xml"/>' +
    '<Relationship Id="rId4" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer" Target="footer1.xml"/>' +
    '</Relationships>'
  )
}

function stylesXml() {
  const bodyRun = rPrXml({ font: FONT_BODY, size: SIZE_BODY })
  const headingStyle = (level, size) => {
    const before = level === 1 ? '240' : level === 2 ? '180' : '120'
    return (
      `<w:style w:type="paragraph" w:styleId="Heading${level}">` +
      `<w:name w:val="heading ${level}"/>` +
      '<w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:uiPriority w:val="9"/><w:qFormat/>' +
      '<w:pPr><w:keepNext/><w:keepLines/>' +
      `<w:spacing w:before="${before}" w:after="120" w:line="360" w:lineRule="auto"/>` +
      `<w:ind w:firstLine="0"/><w:outlineLvl w:val="${level - 1}"/></w:pPr>` +
      rPrXml({ font: FONT_HEADING, size, bold: true }) +
      '</w:style>'
    )
  }

  return (
    XML_HEADER +
    `<w:styles xmlns:w="${NS_W}">` +
    '<w:docDefaults><w:rPrDefault>' +
    rPrXml({ font: FONT_BODY, size: SIZE_BODY }) +
    '</w:rPrDefault><w:pPrDefault><w:pPr>' +
    SPACING_BODY +
    '</w:pPr></w:pPrDefault></w:docDefaults>' +
    // Normal: Chinese body text baseline, justified, 2-character first indent.
    '<w:style w:type="paragraph" w:default="1" w:styleId="Normal">' +
    '<w:name w:val="Normal"/><w:qFormat/><w:pPr>' +
    SPACING_BODY +
    INDENT_FIRST_LINE +
    '<w:jc w:val="both"/></w:pPr>' +
    bodyRun +
    '</w:style>' +
    // Title: 22pt 黑体, bold, centered.
    '<w:style w:type="paragraph" w:styleId="Title">' +
    '<w:name w:val="Title"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/>' +
    '<w:pPr><w:spacing w:before="240" w:after="240" w:line="360" w:lineRule="auto"/>' +
    '<w:ind w:firstLine="0"/><w:jc w:val="center"/></w:pPr>' +
    rPrXml({ font: FONT_HEADING, size: SIZE_TITLE, bold: true }) +
    '</w:style>' +
    headingStyle(1, SIZE_HEADING[1]) +
    headingStyle(2, SIZE_HEADING[2]) +
    headingStyle(3, SIZE_HEADING[3]) +
    // Quote / Note are referenced by the writer; define them so Word is happy.
    '<w:style w:type="paragraph" w:styleId="Quote">' +
    '<w:name w:val="Quote"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/>' +
    '<w:pPr><w:spacing w:before="120" w:after="120" w:line="360" w:lineRule="auto"/>' +
    '<w:ind w:left="840" w:right="420"/><w:jc w:val="both"/></w:pPr>' +
    rPrXml({ font: FONT_BODY, size: SIZE_BODY, color: '404040' }) +
    '</w:style>' +
    '<w:style w:type="paragraph" w:styleId="Note">' +
    '<w:name w:val="Note"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/>' +
    '<w:pPr><w:spacing w:before="60" w:after="120" w:line="300" w:lineRule="auto"/>' +
    '<w:ind w:firstLineChars="200" w:firstLine="420"/><w:jc w:val="both"/></w:pPr>' +
    rPrXml({ font: FONT_BODY, size: SIZE_NOTE, color: '595959' }) +
    '</w:style>' +
    // Table style used by generated tables.
    '<w:style w:type="table" w:default="1" w:styleId="TableNormal">' +
    '<w:name w:val="Normal Table"/><w:uiPriority w:val="99"/>' +
    '<w:tblPr><w:tblInd w:w="0" w:type="dxa"/><w:tblCellMar>' +
    '<w:top w:w="0" w:type="dxa"/><w:left w:w="108" w:type="dxa"/>' +
    '<w:bottom w:w="0" w:type="dxa"/><w:right w:w="108" w:type="dxa"/>' +
    '</w:tblCellMar></w:tblPr></w:style>' +
    '<w:style w:type="table" w:styleId="TableGrid">' +
    '<w:name w:val="Table Grid"/><w:basedOn w:val="TableNormal"/><w:uiPriority w:val="59"/>' +
    '<w:tblPr>' +
    tableBorderXml() +
    '</w:tblPr></w:style>' +
    '</w:styles>'
  )
}

function numberingXml() {
  const bulletLevels = [
    { text: '•', left: 420 },
    { text: '◦', left: 840 },
    { text: '▪', left: 1260 },
  ]
  const decimalLevels = [
    { format: '%1.', left: 420 },
    { format: '%2.', left: 840 },
    { format: '%3.', left: 1260 },
  ]

  // Build the bullet abstract definition.
  let bullets = '<w:abstractNum w:abstractNumId="0"><w:multiLevelType w:val="hybridMultilevel"/>'
  for (let index = 0; index < bulletLevels.length; index += 1) {
    const level = bulletLevels[index]
    bullets +=
      `<w:lvl w:ilvl="${index}"><w:start w:val="1"/><w:numFmt w:val="bullet"/>` +
      `<w:lvlText w:val="${level.text}"/><w:lvlJc w:val="left"/>` +
      `<w:pPr><w:ind w:left="${level.left}" w:hanging="420"/></w:pPr>` +
      '<w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:eastAsia="Arial" w:hint="default"/></w:rPr>' +
      '</w:lvl>'
  }
  bullets += '</w:abstractNum>'

  // Build the decimal abstract definition.
  let decimals = '<w:abstractNum w:abstractNumId="1"><w:multiLevelType w:val="hybridMultilevel"/>'
  for (let index = 0; index < decimalLevels.length; index += 1) {
    const level = decimalLevels[index]
    decimals +=
      `<w:lvl w:ilvl="${index}"><w:start w:val="1"/><w:numFmt w:val="decimal"/>` +
      `<w:lvlText w:val="${level.format}"/><w:lvlJc w:val="left"/>` +
      `<w:pPr><w:ind w:left="${level.left}" w:hanging="420"/></w:pPr></w:lvl>`
  }
  decimals += '</w:abstractNum>'

  return (
    XML_HEADER +
    `<w:numbering xmlns:w="${NS_W}">` +
    bullets +
    decimals +
    '<w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num>' +
    '<w:num w:numId="2"><w:abstractNumId w:val="1"/></w:num>' +
    '</w:numbering>'
  )
}

function settingsXml() {
  return (
    XML_HEADER +
    `<w:settings xmlns:w="${NS_W}">` +
    '<w:zoom w:percent="100"/>' +
    '<w:defaultTabStop w:val="420"/>' +
    '<w:characterSpacingControl w:val="compressPunctuation"/>' +
    '<w:compat><w:compatSetting w:name="compatibilityMode" ' +
    'w:uri="http://schemas.microsoft.com/office/word" w:val="15"/></w:compat>' +
    '</w:settings>'
  )
}

function footerXml() {
  const runProperties = rPrXml({ font: FONT_BODY, size: SIZE_FOOTER })
  const fieldRun = (inner) => `<w:r>${runProperties}${inner}</w:r>`
  return (
    XML_HEADER +
    `<w:ftr xmlns:w="${NS_W}" xmlns:r="${NS_R}">` +
    '<w:p><w:pPr><w:spacing w:before="0" w:after="0"/><w:jc w:val="center"/></w:pPr>' +
    fieldRun('<w:fldChar w:fldCharType="begin"/>') +
    fieldRun('<w:instrText xml:space="preserve"> PAGE </w:instrText>') +
    fieldRun('<w:fldChar w:fldCharType="separate"/>') +
    fieldRun('<w:t>1</w:t>') +
    fieldRun('<w:fldChar w:fldCharType="end"/>') +
    '</w:p></w:ftr>'
  )
}

function sectionPropertiesXml() {
  return (
    '<w:sectPr>' +
    '<w:footerReference w:type="default" r:id="rId4"/>' +
    `<w:pgSz w:w="${PAGE.width}" w:h="${PAGE.height}"/>` +
    `<w:pgMar w:top="${PAGE.margin.top}" w:right="${PAGE.margin.right}" ` +
    `w:bottom="${PAGE.margin.bottom}" w:left="${PAGE.margin.left}" ` +
    `w:header="${PAGE.margin.header}" w:footer="${PAGE.margin.footer}" w:gutter="0"/>` +
    '<w:cols w:space="425"/>' +
    '<w:docGrid w:type="lines" w:linePitch="312"/>' +
    '</w:sectPr>'
  )
}

function documentXml(body) {
  return (
    XML_HEADER +
    `<w:document xmlns:w="${NS_W}" xmlns:r="${NS_R}">` +
    `<w:body>${body}${sectionPropertiesXml()}</w:body>` +
    '</w:document>'
  )
}

function isoNow() {
  return new Date().toISOString().replace(/\.\d{3}Z$/, 'Z')
}

function corePropertiesXml(title, meta) {
  const creator = asText(meta.creator) || 'DeepSeek Harness'
  const subject = asText(meta.subject)
  const description = asText(meta.description)
  const timestamp = isoNow()
  const parts = [XML_HEADER, '<cp:coreProperties']
  parts.push(` xmlns:cp="${NS_CP}" xmlns:dc="${NS_DC}"`)
  parts.push(` xmlns:dcterms="${NS_DCTERMS}" xmlns:xsi="${NS_XSI}">`)
  if (title) parts.push(`<dc:title>${escapeXml(title)}</dc:title>`)
  if (subject) parts.push(`<dc:subject>${escapeXml(subject)}</dc:subject>`)
  parts.push(`<dc:creator>${escapeXml(creator)}</dc:creator>`)
  parts.push(`<cp:lastModifiedBy>${escapeXml(creator)}</cp:lastModifiedBy>`)
  parts.push('<cp:revision>1</cp:revision>')
  if (description) parts.push(`<dc:description>${escapeXml(description)}</dc:description>`)
  parts.push(`<dcterms:created xsi:type="dcterms:W3CDTF">${timestamp}</dcterms:created>`)
  parts.push(`<dcterms:modified xsi:type="dcterms:W3CDTF">${timestamp}</dcterms:modified>`)
  parts.push('</cp:coreProperties>')
  return parts.join('')
}

function extendedPropertiesXml() {
  return (
    XML_HEADER +
    `<Properties xmlns="${NS_EP}" xmlns:vt="http://schemas.openxmlformats.org/officeDocument/2006/docPropsVTypes">` +
    '<Application>DeepSeek Harness</Application>' +
    '<DocSecurity>0</DocSecurity>' +
    '<ScaleCrop>false</ScaleCrop>' +
    '<LinksUpToDate>false</LinksUpToDate>' +
    '<SharedDoc>false</SharedDoc>' +
    '<HyperlinksChanged>false</HyperlinksChanged>' +
    '<AppVersion>16.0000</AppVersion>' +
    '</Properties>'
  )
}

function packageEntries(model) {
  const safeModel = model && typeof model === 'object' ? model : {}
  const title = asText(safeModel.title).trim()
  const meta = safeModel.meta && typeof safeModel.meta === 'object' ? safeModel.meta : {}
  const blocks = Array.isArray(safeModel.blocks) ? safeModel.blocks : []

  // A model-level title doubles as the leading document title paragraph. Skip
  // it when the first block already renders that same title.
  const firstBlock = blocks.length > 0 && blocks[0] && typeof blocks[0] === 'object' ? blocks[0] : null
  const firstType = firstBlock ? String(firstBlock.type ?? '').trim().toLowerCase() : ''
  const firstText = firstBlock ? asText(firstBlock.text).trim() : ''
  const titleAlreadyRendered =
    title !== '' && (firstType === 'title' || firstType === 'heading') && firstText === title
  const effectiveBlocks = title && !titleAlreadyRendered
    ? [{ type: 'title', text: title }, ...blocks]
    : blocks

  const document = documentXml(renderBlocks(effectiveBlocks))

  return [
    { name: '[Content_Types].xml', data: contentTypesXml() },
    { name: '_rels/.rels', data: packageRelsXml() },
    { name: 'word/document.xml', data: document },
    { name: 'word/styles.xml', data: stylesXml() },
    { name: 'word/numbering.xml', data: numberingXml() },
    { name: 'word/settings.xml', data: settingsXml() },
    { name: 'word/footer1.xml', data: footerXml() },
    { name: 'word/_rels/document.xml.rels', data: documentRelsXml() },
    { name: 'docProps/core.xml', data: corePropertiesXml(title, meta) },
    { name: 'docProps/app.xml', data: extendedPropertiesXml() },
  ]
}

/**
 * Build a `.docx` package from a neutral document model.
 *
 * Never throws: invalid input degrades to a minimal but valid document.
 * @param {object} model
 * @returns {Buffer}
 */
export function buildDocx(model) {
  try {
    return zip(packageEntries(model))
  } catch {
    // Absolute fallback: a package with a single empty paragraph.
    try {
      const fallbackBody = emptyParagraphXml()
      return zip([
        { name: '[Content_Types].xml', data: contentTypesXml() },
        { name: '_rels/.rels', data: packageRelsXml() },
        { name: 'word/document.xml', data: documentXml(fallbackBody) },
        { name: 'word/styles.xml', data: stylesXml() },
        { name: 'word/numbering.xml', data: numberingXml() },
        { name: 'word/settings.xml', data: settingsXml() },
        { name: 'word/footer1.xml', data: footerXml() },
        { name: 'word/_rels/document.xml.rels', data: documentRelsXml() },
        { name: 'docProps/core.xml', data: corePropertiesXml('', {}) },
        { name: 'docProps/app.xml', data: extendedPropertiesXml() },
      ])
    } catch {
      return zip([
        { name: '[Content_Types].xml', data: contentTypesXml() },
        { name: '_rels/.rels', data: packageRelsXml() },
        { name: 'word/document.xml', data: documentXml(emptyParagraphXml()) },
      ])
    }
  }
}

/* ------------------------------------------------------------------------- */
/* Reader: constants and helpers                                             */
/* ------------------------------------------------------------------------- */

const MAX_BLOCKS = 4000
const MAX_BLOCK_TEXT = 20000
const MAX_CELL_TEXT = 20000

/** OOXML on/off attribute check (val may be absent, 1/0, true/false, on/off). */
function isOn(node) {
  if (!node) return false
  const value = attribute(node, 'w:val')
  if (value === undefined) return true
  return !/^(?:0|false|off)$/i.test(String(value).trim())
}

function paragraphStyleName(paragraph) {
  const properties = childByName(paragraph, 'w:pPr')
  const style = childByName(properties, 'w:pStyle')
  return attribute(style, 'w:val')
}

function outlineLevelOf(paragraph) {
  const properties = childByName(paragraph, 'w:pPr')
  const outline = childByName(properties, 'w:outlineLvl')
  const value = attribute(outline, 'w:val')
  if (value === undefined) return -1
  const level = Number.parseInt(value, 10)
  return Number.isFinite(level) ? level : -1
}

/**
 * Map a `w:pStyle` value to a block kind. Supports the English style ids,
 * localized numeric ids and Chinese "标题 N" variants.
 */
function blockKindFromStyle(styleValue) {
  if (!styleValue) return { kind: 'p' }
  const compact = String(styleValue).replace(/[\s_-]+/g, '')
  if (/^title$/i.test(compact) || compact === '标题') return { kind: 'title' }
  let match = /^heading([1-9])$/i.exec(compact)
  if (match) return { kind: 'heading', level: Number(match[1]) }
  match = /^([1-9])$/.exec(compact)
  if (match) return { kind: 'heading', level: Number(match[1]) }
  match = /^标题([1-9])$/.exec(compact)
  if (match) return { kind: 'heading', level: Number(match[1]) }
  return { kind: 'p' }
}

function alignFromParagraph(paragraph) {
  const properties = childByName(paragraph, 'w:pPr')
  const jc = childByName(properties, 'w:jc')
  switch (String(attribute(jc, 'w:val') ?? '').trim().toLowerCase()) {
    case 'center':
    case 'centre':
      return 'center'
    case 'right':
    case 'end':
      return 'right'
    case 'both':
    case 'distribute':
    case 'justify':
      return 'justify'
    case 'left':
    case 'start':
      return 'left'
    default:
      return undefined
  }
}

/** Read one `w:r` element into its visible text and formatting flags. */
function readRun(runNode) {
  let text = ''
  let pageBreak = false
  const properties = childByName(runNode, 'w:rPr')
  const bold = isOn(childByName(properties, 'w:b'))
  const italic = isOn(childByName(properties, 'w:i'))

  const walk = (node) => {
    for (const child of node.children) {
      if (child.name === '#text') continue
      switch (child.name) {
        case 'w:t':
          text += decodeXml(elementText(child))
          break
        case 'w:tab':
          text += '\t'
          break
        case 'w:br': {
          const type = String(attribute(child, 'w:type') ?? '').trim()
          if (type === 'page') pageBreak = true
          else text += '\n'
          break
        }
        case 'w:cr':
          text += '\n'
          break
        case 'w:noBreakHyphen':
          text += '-'
          break
        case 'w:softHyphen':
        case 'w:instrText':
        case 'w:delText':
        case 'w:fldChar':
        case 'w:rPr':
        case 'w:drawing':
        case 'w:pict':
        case 'w:object':
          // Field instructions, deleted text and drawings contribute nothing
          // to the visible text a preview needs.
          break
        default:
          walk(child)
          break
      }
    }
  }

  walk(runNode)
  return { text, bold, italic, pageBreak }
}

/**
 * Collect paragraph text plus run-level flags. Order is document order;
 * `w:del` subtrees and field instructions are skipped.
 */
function readParagraphContent(paragraph) {
  const runs = []
  let text = ''
  let hasPageBreak = false

  const walk = (node) => {
    for (const child of node.children) {
      if (child.name === '#text') continue
      switch (child.name) {
        case 'w:pPr':
        case 'w:del':
        case 'w:moveFrom':
          break
        case 'w:instrText':
        case 'w:delText':
        case 'w:fldChar':
          break
        case 'w:r': {
          const run = readRun(child)
          if (run.pageBreak) hasPageBreak = true
          runs.push(run)
          text += run.text
          break
        }
        case 'w:t':
          text += decodeXml(elementText(child))
          break
        case 'w:hyperlink':
        case 'w:ins':
        case 'w:smartTag':
        case 'w:sdt':
        case 'w:sdtContent':
        case 'w:customXml':
        case 'w:moveTo':
        case 'w:fldSimple':
          walk(child)
          break
        default:
          break
      }
    }
  }

  walk(paragraph)
  return { text, runs, hasPageBreak }
}

/** Paragraph mark run properties (`w:pPr/w:rPr`), used for empty paragraphs. */
function paragraphMarkFlags(paragraph) {
  const properties = childByName(paragraph, 'w:pPr')
  const runProperties = childByName(properties, 'w:rPr')
  return {
    bold: isOn(childByName(runProperties, 'w:b')),
    italic: isOn(childByName(runProperties, 'w:i')),
  }
}

/**
 * Bold is only reported when every non-empty run agrees, otherwise undefined
 * (mirrors "mixed/absent stays unknown").
 */
function aggregateFlag(runs, flag, markFlag) {
  const visible = runs.filter((run) => run.text.trim() !== '')
  if (visible.length === 0) return markFlag ? true : undefined
  if (visible.every((run) => run[flag] === true)) return true
  return undefined
}

/** Describe a paragraph for block/cell consumption. */
function describeParagraph(paragraph) {
  const content = readParagraphContent(paragraph)
  const mark = paragraphMarkFlags(paragraph)
  return {
    text: content.text.slice(0, MAX_BLOCK_TEXT),
    bold: aggregateFlag(content.runs, 'bold', mark.bold),
    italic: aggregateFlag(content.runs, 'italic', mark.italic),
    align: alignFromParagraph(paragraph),
    pageBreak: content.hasPageBreak,
    hasText: content.text.trim() !== '',
    style: paragraphStyleName(paragraph),
    outlineLevel: outlineLevelOf(paragraph),
  }
}

/** True when a first table row carries a visible shading fill. */
function rowHasShading(row) {
  for (const cell of expandCells(row)) {
    const properties = childByName(cell, 'w:tcPr')
    const shading = childByName(properties, 'w:shd')
    const fill = String(attribute(shading, 'w:fill') ?? '').trim().toLowerCase()
    if (fill && fill !== 'auto' && fill !== 'ffffff') return true
  }
  return false
}

/** Cells of a row; unwraps content-control wrappers so nothing is lost. */
function expandCells(row) {
  const cells = []
  const visit = (node) => {
    for (const child of node.children) {
      if (child.name === '#text') continue
      if (child.name === 'w:tc') cells.push(child)
      else if (child.name === 'w:sdt' || child.name === 'w:sdtContent' || child.name === 'w:customXml') {
        visit(child)
      }
    }
  }
  visit(row)
  return cells
}

/**
 * Collect the paragraphs of a table cell. Nested tables (rare) are flattened:
 * their cell text is appended to the parent cell.
 */
function collectCellParagraphs(cell) {
  const paragraphs = []
  const visitTable = (table) => {
    for (const row of childrenByName(table, 'w:tr')) {
      for (const nestedCell of expandCells(row)) visit(nestedCell)
    }
  }
  const visit = (node) => {
    for (const child of node.children) {
      if (child.name === '#text') continue
      if (child.name === 'w:p') {
        paragraphs.push(describeParagraph(child))
        continue
      }
      if (child.name === 'w:tbl') {
        visitTable(child)
        continue
      }
      if (child.name === 'w:tcPr' || child.name === 'w:del') continue
      visit(child)
    }
  }
  visit(cell)
  return paragraphs
}

/** Trim table rows so a single block stays under MAX_BLOCK_TEXT characters. */
function trimTableRows(rows) {
  const kept = []
  let characters = 0
  let truncated = false
  for (const row of rows) {
    let rowCharacters = 0
    for (const cell of row) rowCharacters += cell.text.length + 1
    if (characters + rowCharacters > MAX_BLOCK_TEXT) {
      truncated = true
      break
    }
    characters += rowCharacters
    kept.push(row)
  }
  return { rows: kept, truncated }
}

/* ------------------------------------------------------------------------- */
/* Reader: main entry                                                        */
/* ------------------------------------------------------------------------- */

/**
 * Read a `.docx` into an ordered block model plus plain text and statistics.
 *
 * Never throws for an ordinary document. A damaged part is recovered as far
 * as possible (possibly to nothing) and reported through `result.warning`.
 *
 * @param {Buffer|Uint8Array} buffer
 */
export function readDocx(buffer) {
  const emptyResult = () => ({
    blocks: [],
    text: '',
    title: '',
    stats: { paragraphs: 0, tables: 0, characters: 0 },
  })

  try {
    const files = unzip(buffer)
    const documentPart = files.get('word/document.xml')
    if (!documentPart) {
      return { ...emptyResult(), warning: 'DOCX 缺少 word/document.xml，无法预览' }
    }

    const xml = documentPart.toString('utf8')
    const root = parseXml(xml)
    const body = findFirstElement(root, 'w:body') ?? root

    const state = {
      blocks: [],
      paragraphCount: 0,
      tableCount: 0,
      truncated: false,
      warnings: [],
    }
    if (root.malformed) {
      // Recover what we can, but tell the caller the part is damaged.
      state.warnings.push('文档 XML 结构不完整，预览内容可能不准确')
    }

    const pushBlock = (block) => {
      if (state.blocks.length >= MAX_BLOCKS) {
        state.truncated = true
        return false
      }
      state.blocks.push(block)
      return true
    }

    const addParagraph = (paragraph) => {
      if (state.blocks.length >= MAX_BLOCKS) {
        state.truncated = true
        return
      }
      const description = describeParagraph(paragraph)
      const id = `p${state.paragraphCount}`
      state.paragraphCount += 1

      const kindInfo = blockKindFromStyle(description.style)
      let kind = kindInfo.kind
      let level = kindInfo.level

      if (kind === 'p' && description.outlineLevel >= 0 && description.outlineLevel <= 2) {
        kind = 'heading'
        level = description.outlineLevel + 1
      }
      if (kind === 'p' && !description.hasText && description.pageBreak) {
        pushBlock({ id, type: 'pageBreak' })
        return
      }
      if (kind === 'title') {
        pushBlock({ id, type: 'title', text: description.text })
        return
      }
      if (kind === 'heading') {
        const block = { id, type: 'heading', level: level ?? 1, text: description.text }
        if (description.bold) block.bold = description.bold
        if (description.italic) block.italic = description.italic
        if (description.align) block.align = description.align
        pushBlock(block)
        return
      }
      const block = { id, type: 'p', text: description.text }
      if (description.bold) block.bold = description.bold
      if (description.italic) block.italic = description.italic
      if (description.align) block.align = description.align
      pushBlock(block)
    }

    const addTable = (table) => {
      if (state.blocks.length >= MAX_BLOCKS) {
        state.truncated = true
        return
      }
      const tableIndex = state.tableCount
      state.tableCount += 1
      const tableId = `t${tableIndex}`
      const rows = []
      let header = false

      const rowNodes = childrenByName(table, 'w:tr')
      for (let rowIndex = 0; rowIndex < rowNodes.length; rowIndex += 1) {
        const rowNode = rowNodes[rowIndex]
        const trProperties = childByName(rowNode, 'w:trPr')
        const markedHeader = Boolean(childByName(trProperties, 'w:tblHeader'))
        const cells = []
        for (const cellNode of expandCells(rowNode)) {
          const paragraphs = collectCellParagraphs(cellNode)
          const text = paragraphs
            .map((paragraph) => paragraph.text)
            .join('\n')
            .slice(0, MAX_CELL_TEXT)
          const nonEmpty = paragraphs.filter((paragraph) => paragraph.text.trim() !== '')
          const bold =
            nonEmpty.length > 0 && nonEmpty.every((paragraph) => paragraph.bold === true)
              ? true
              : undefined
          const cell = {
            id: `${tableId}-r${rowIndex}-c${cells.length}`,
            text,
          }
          if (bold) cell.bold = true
          const align = nonEmpty.length > 0 ? nonEmpty[0].align : undefined
          if (align) cell.align = align
          cells.push(cell)
        }

        if (rowIndex === 0) {
          const boldRow =
            cells.some((cell) => cell.text.trim() !== '') &&
            cells.filter((cell) => cell.text.trim() !== '').every((cell) => cell.bold === true)
          header = markedHeader || rowHasShading(rowNode) || boldRow
        }
        rows.push(cells)
      }

      const trimmed = trimTableRows(rows)
      if (trimmed.truncated) {
        state.truncated = true
        state.warnings.push('表格内容超过预览上限，已截断')
      }
      state.blocks.push({ id: tableId, type: 'table', header, rows: trimmed.rows })
    }

    const collectBlocks = (node) => {
      for (const child of node.children) {
        if (child.name === '#text') continue
        switch (child.name) {
          case 'w:p':
            addParagraph(child)
            break
          case 'w:tbl':
            addTable(child)
            break
          case 'w:sectPr':
          case 'w:del':
            break
          case 'w:body':
          case 'w:sdt':
          case 'w:sdtContent':
          case 'w:customXml':
          case 'w:ins':
          case 'w:moveTo':
            collectBlocks(child)
            break
          default:
            break
        }
        if (state.blocks.length >= MAX_BLOCKS) {
          state.truncated = true
          return
        }
      }
    }

    collectBlocks(body)

    // Assemble the flat text: paragraph -> newline, table row -> newline,
    // table cells -> tab.
    const lines = []
    for (const block of state.blocks) {
      if (block.type === 'table') {
        for (const row of block.rows) {
          lines.push(row.map((cell) => cell.text).join('\t'))
        }
      } else if (block.type !== 'pageBreak') {
        lines.push(block.text)
      }
    }
    const text = lines.join('\n')

    const firstTitle = state.blocks.find((block) => block.type === 'title')
    let title = firstTitle ? firstTitle.text : ''
    if (!title) title = readCoreTitle(files)

    if (state.truncated) state.warnings.push('文档内容超过预览上限，已截断')

    const result = {
      blocks: state.blocks,
      text,
      title,
      stats: {
        paragraphs: state.blocks.filter(
          (block) => block.type === 'title' || block.type === 'heading' || block.type === 'p',
        ).length,
        tables: state.blocks.filter((block) => block.type === 'table').length,
        characters: text.length,
      },
    }
    if (state.warnings.length > 0) result.warning = state.warnings.join('；')
    return result
  } catch (error) {
    return {
      ...emptyResult(),
      warning: `无法解析 DOCX：${error && error.message ? error.message : String(error)}`,
    }
  }
}

/** Read `dc:title` from docProps/core.xml; tolerant of a missing part. */
function readCoreTitle(files) {
  try {
    const part = files.get('docProps/core.xml')
    if (!part) return ''
    const match = /<dc:title[^>]*>([\s\S]*?)<\/dc:title>/.exec(part.toString('utf8'))
    if (!match) return ''
    return decodeXml(match[1]).trim()
  } catch {
    return ''
  }
}

/* ------------------------------------------------------------------------- */
/* Template filler                                                           */
/* ------------------------------------------------------------------------- */

const MAX_REPLACEMENTS = 500

/** Normalised, de-duplicated replacement rules. */
function normaliseReplacements(replacements) {
  const rules = []
  const seen = new Set()
  if (!Array.isArray(replacements)) return rules
  for (const entry of replacements) {
    if (!entry || typeof entry !== 'object') continue
    const find = typeof entry.find === 'string' ? entry.find : asText(entry.find)
    if (!find || seen.has(find)) continue
    seen.add(find)
    const replace = typeof entry.replace === 'string' ? entry.replace : asText(entry.replace)
    rules.push({ find, replace })
    if (rules.length >= MAX_REPLACEMENTS) break
  }
  return rules
}

/** Parts that get placeholder replacement. */
function isFillTarget(name) {
  return name === 'word/document.xml' || /^word\/(?:header|footer)[^/]*\.xml$/i.test(name)
}

/**
 * Locate `w:t` text nodes inside a paragraph. Only these nodes are rewritten,
 * so run properties and every other byte of the paragraph stay untouched.
 */
function scanTextNodes(xml) {
  const nodes = []
  const pattern = /<w:t(?=[\s>/])([^>]*?)(\/?)>/g
  let match
  while ((match = pattern.exec(xml)) !== null) {
    const selfClosing = match[2] === '/'
    const attrs = match[1] || ''
    const start = match.index
    let end
    let inner
    if (selfClosing) {
      end = pattern.lastIndex
      inner = ''
    } else {
      const close = xml.indexOf('</w:t>', pattern.lastIndex)
      if (close < 0) break
      inner = xml.slice(pattern.lastIndex, close)
      end = close + '</w:t>'.length
      pattern.lastIndex = end
    }
    nodes.push({ start, end, attrs, selfClosing, inner })
  }
  return nodes
}

/** Render a replacement `w:t` node, splitting hard breaks and tabs. */
function textNodeXml(attrs, text) {
  const value = normaliseNewlines(text)
  const preserveNeeded = /^\s|\s$/.test(value) && !/xml:space\s*=/.test(attrs)
  const finalAttrs = attrs + (preserveNeeded ? ' xml:space="preserve"' : '')
  if (value === '') return `<w:t${finalAttrs}></w:t>`
  const body = escapeXml(value)
    .replace(/\n/g, `</w:t><w:br/><w:t${finalAttrs}>`)
    .replace(/\t/g, `</w:t><w:tab/><w:t${finalAttrs}>`)
  return `<w:t${finalAttrs}>${body}</w:t>`
}

/**
 * Apply one match to the per-`w:t` text array. The replacement goes into the
 * first text node touched; later nodes merely lose the matched characters.
 */
function applyTextEdit(texts, start, end, replacement, changed) {
  let offset = 0
  let inserted = false
  for (let index = 0; index < texts.length; index += 1) {
    const length = texts[index].length
    const pieceStart = offset
    const pieceEnd = offset + length
    const overlapStart = Math.max(start, pieceStart)
    const overlapEnd = Math.min(end, pieceEnd)
    if (overlapStart < overlapEnd) {
      const localStart = overlapStart - pieceStart
      const localEnd = overlapEnd - pieceStart
      if (!inserted) {
        texts[index] =
          texts[index].slice(0, localStart) + replacement + texts[index].slice(localEnd)
        inserted = true
      } else {
        texts[index] = texts[index].slice(0, localStart) + texts[index].slice(localEnd)
      }
      changed.add(index)
    }
    offset = pieceEnd
  }
  return inserted
}

/** Replace all placeholders inside a single paragraph. */
function replaceInParagraph(xml, rules, counts) {
  const nodes = scanTextNodes(xml)
  if (nodes.length === 0) return xml

  const texts = nodes.map((node) => decodeXml(node.inner))
  const changed = new Set()

  for (const rule of rules) {
    let searchStart = 0
    let guard = 0
    for (;;) {
      const combined = texts.join('')
      const at = combined.indexOf(rule.find, searchStart)
      if (at < 0) break
      applyTextEdit(texts, at, at + rule.find.length, rule.replace, changed)
      counts.set(rule.find, (counts.get(rule.find) || 0) + 1)
      // Skip past the inserted text so a replacement containing the original
      // placeholder is never re-scanned (no duplicate growth).
      searchStart = at + rule.replace.length
      guard += 1
      if (guard > 20000) break
    }
  }

  if (changed.size === 0) return xml

  const out = []
  let cursor = 0
  for (let index = 0; index < nodes.length; index += 1) {
    if (!changed.has(index)) continue
    const node = nodes[index]
    out.push(xml.slice(cursor, node.start), textNodeXml(node.attrs, texts[index]))
    cursor = node.end
  }
  out.push(xml.slice(cursor))
  return out.join('')
}

/** Find non-overlapping paragraph spans (nesting aware) in a part. */
function findParagraphSpans(xml) {
  const spans = []
  const pattern = /<w:p(?=[\s>/])([^>]*?)(\/?)>|<\/w:p>/g
  let depth = 0
  let startIndex = -1
  let match
  while ((match = pattern.exec(xml)) !== null) {
    if (match[0] === '</w:p>') {
      if (depth > 0) {
        depth -= 1
        if (depth === 0 && startIndex >= 0) {
          spans.push([startIndex, pattern.lastIndex])
          startIndex = -1
        }
      }
      continue
    }
    const selfClosing = match[2] === '/'
    if (depth === 0) startIndex = match.index
    if (selfClosing) {
      if (depth === 0) {
        spans.push([startIndex, pattern.lastIndex])
        startIndex = -1
      }
    } else {
      depth += 1
    }
  }
  return spans
}

/** Replace placeholders in a whole XML part, leaving unrelated bytes intact. */
function replaceInPart(xml, rules, counts) {
  const spans = findParagraphSpans(xml)
  if (spans.length === 0) return xml

  const chunks = []
  let cursor = 0
  let changed = false
  for (const [start, end] of spans) {
    if (start < cursor) continue
    const paragraph = xml.slice(start, end)
    const replaced = replaceInParagraph(paragraph, rules, counts)
    if (replaced !== paragraph) {
      changed = true
      chunks.push(xml.slice(cursor, start), replaced)
    } else {
      chunks.push(xml.slice(cursor, end))
    }
    cursor = end
  }
  if (!changed) return xml
  chunks.push(xml.slice(cursor))
  return chunks.join('')
}

/**
 * Fill an existing `.docx` template, preserving formatting and all parts that
 * are not rewritten.
 *
 * @param {Buffer|Uint8Array} buffer
 * @param {Array<{find: string, replace: string}>} replacements
 * @returns {{ buffer: Buffer, applied: Array<{find: string, count: number}>, missed: string[], total: number }}
 */
export function fillDocxTemplate(buffer, replacements) {
  const files = unzip(buffer)
  const rules = normaliseReplacements(replacements)
  const counts = new Map(rules.map((rule) => [rule.find, 0]))
  const rewritten = new Map()

  if (rules.length > 0) {
    for (const [name, data] of files) {
      if (!isFillTarget(name)) continue
      const xml = data.toString('utf8')
      const next = replaceInPart(xml, rules, counts)
      if (next !== xml) rewritten.set(name, Buffer.from(next, 'utf8'))
    }
  }

  const applied = []
  const missed = []
  let total = 0
  for (const rule of rules) {
    const count = counts.get(rule.find) || 0
    if (count > 0) {
      applied.push({ find: rule.find, count })
      total += count
    } else {
      missed.push(rule.find)
    }
  }

  const entries = []
  for (const [name, data] of files) {
    entries.push({ name, data: rewritten.get(name) ?? data })
  }

  return { buffer: zip(entries), applied, missed, total }
}
