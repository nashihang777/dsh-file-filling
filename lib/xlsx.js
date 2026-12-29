/**
 * Dependency-free .xlsx reader and template filler.
 *
 * The plugin ships no npm packages, so this module works directly on the XML
 * parts of an Office Open XML package. It is deliberately tolerant: real
 * workbooks come from Excel, WPS, LibreOffice and openpyxl, and small
 * structural differences must not break preview or filling.
 *
 * Two public entry points:
 *   readXlsx(buffer)                          -> { sheets, text, warning? }
 *   fillXlsxTemplate(buffer, sheetIndex, cells) -> { buffer, applied, missed, warning? }
 *
 * The ZIP layer lives in ./zip.js (unzip -> Map<name, Buffer>, zip(entries) -> Buffer).
 */
import { unzip, zip } from './zip.js'
import { BUILTIN_FORMATS, computeFormulas } from './xlsx-preview.js'

// ---------------------------------------------------------------------------
// Caps
// ---------------------------------------------------------------------------

const MAX_SHEETS = 30
const MAX_ROWS = 2000
const MAX_COLUMNS = 100
const MAX_CELLS = 20000
const MAX_FILL_CELLS = 2000

// Excel hard limits (0-based indexes are checked against these).
const EXCEL_MAX_ROW = 1048576
const EXCEL_MAX_COLUMN = 16384

// Tag names that may follow <sheetData> inside <worksheet>. Used when a sheet
// has no <sheetData> at all and we must insert one in schema order.
const AFTER_SHEET_DATA_ELEMENTS = [
  'mergeCells', 'autoFilter', 'sortState', 'dataConsolidate', 'customSheetViews',
  'phoneticPr', 'conditionalFormatting', 'dataValidations', 'hyperlinks',
  'printOptions', 'pageMargins', 'pageSetup', 'headerFooter', 'rowBreaks',
  'colBreaks', 'customProperties', 'cellWatches', 'ignoredErrors', 'smartTags',
  'drawing', 'legacyDrawing', 'legacyDrawingHF', 'picture', 'oleObjects',
  'controls', 'webPublishItems', 'tableParts', 'extLst'
]

// ---------------------------------------------------------------------------
// XML helpers
// ---------------------------------------------------------------------------

const NAMED_ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }

/** Decode XML character and entity references. Unknown entities are left alone. */
function decodeXml (text) {
  const source = text == null ? '' : String(text)
  if (source.indexOf('&') < 0) return source
  return source.replace(/&(#x?[0-9a-fA-F]+|[a-zA-Z][\w.-]*);/g, (match, body) => {
    if (body[0] === '#') {
      const hex = body[1] === 'x' || body[1] === 'X'
      const code = hex ? Number.parseInt(body.slice(2), 16) : Number.parseInt(body.slice(1), 10)
      if (!Number.isFinite(code) || code < 0 || code > 0x10ffff) return match
      try {
        return String.fromCodePoint(code)
      } catch {
        return match
      }
    }
    const named = NAMED_ENTITIES[body]
    return named === undefined ? match : named
  })
}

/**
 * Escape text for XML element content. Characters that XML 1.0 forbids
 * (most C0 controls) are dropped instead of producing an unreadable file.
 */
function escapeXml (text) {
  return String(text)
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
    .replace(/[\uFFFE\uFFFF]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
}

/** Parse ` name="value" other='value'` into a plain object. */
function attrMap (rawAttrs) {
  const attrs = {}
  const re = /([A-Za-z_][\w.:-]*)\s*=\s*(?:"([^"]*)"|'([^']*)')/g
  let match
  while ((match = re.exec(rawAttrs || ''))) {
    attrs[match[1]] = decodeXml(match[2] !== undefined ? match[2] : match[3])
  }
  return attrs
}

/**
 * Read an on/off formatting flag such as <b/> or <b val="0"/>.
 * Returns false when the element is missing.
 */
function readOnOffFlag (inner, tag) {
  const re = new RegExp(`<${tag}\\b([^>]*?)(?:/>|>[\\s\\S]*?</${tag}>)`)
  const match = re.exec(inner || '')
  if (!match) return false
  const attrs = attrMap(match[1] || '')
  return !(attrs.val === '0' || attrs.val === 'false' || attrs.val === 'off')
}

/** Concatenate the <t> runs of an <si>, <is> element (phonetic hints ignored). */
function textRuns (xml) {
  const source = String(xml || '').replace(/<rPh\b[\s\S]*?<\/rPh>/g, '')
  let out = ''
  const re = /<t\b[^>]*>([\s\S]*?)<\/t>/g
  let match
  while ((match = re.exec(source))) out += decodeXml(match[1])
  return out
}

// ---------------------------------------------------------------------------
// A1 helpers (0-based row/column indexes everywhere inside this module)
// ---------------------------------------------------------------------------

const REF_PATTERN = /^\$?([A-Za-z]{1,3})\$?(\d{1,7})$/

function columnToIndex (letters) {
  let index = 0
  for (const character of letters.toUpperCase()) {
    const code = character.charCodeAt(0) - 64
    if (code < 1 || code > 26) return -1
    index = index * 26 + code
  }
  return index - 1
}

function indexToColumn (index) {
  let value = index + 1
  let out = ''
  while (value > 0) {
    const remainder = (value - 1) % 26
    out = String.fromCharCode(65 + remainder) + out
    value = Math.floor((value - remainder) / 26)
  }
  return out
}

function cellRef (row, column) {
  return indexToColumn(column) + String(row + 1)
}

/** 'B2' -> { row: 1, col: 1 }; also accepts '$B$2'. Returns null when invalid. */
function parseRef (ref) {
  const match = REF_PATTERN.exec(String(ref == null ? '' : ref).trim())
  if (!match) return null
  const row = Number(match[2]) - 1
  const col = columnToIndex(match[1])
  if (col < 0 || !Number.isInteger(row) || row < 0) return null
  return { row, col }
}

/** 'A1:D4' or 'A1' -> range; null when unparseable. */
function parseRange (ref) {
  const text = String(ref == null ? '' : ref).trim()
  const parts = text.split(':')
  const start = parseRef(parts[0])
  const end = parts.length > 1 ? parseRef(parts[1]) : start
  if (!start || !end) return null
  return {
    minRow: Math.min(start.row, end.row),
    maxRow: Math.max(start.row, end.row),
    minCol: Math.min(start.col, end.col),
    maxCol: Math.max(start.col, end.col)
  }
}

// ---------------------------------------------------------------------------
// Package part helpers
// ---------------------------------------------------------------------------

function entryText (files, name) {
  const data = files.get(name)
  if (!data) return null
  return data.toString('utf8').replace(/^\uFEFF/, '')
}

/** Resolve a relationship target against the directory that owns it. */
function resolveZipPath (baseDir, target) {
  let path = String(target == null ? '' : target).replace(/\\/g, '/').trim()
  if (!path) return null
  try {
    path = decodeURIComponent(path)
  } catch {
    // Leave malformed escapes untouched; they are still valid file names.
  }
  if (path.startsWith('/')) return path.replace(/^\/+/, '')
  const segments = baseDir ? baseDir.split('/').filter(Boolean) : []
  for (const part of path.split('/')) {
    if (!part || part === '.') continue
    if (part === '..') segments.pop()
    else segments.push(part)
  }
  return segments.join('/')
}

/**
 * Read xl/workbook.xml + its relationships into an ordered sheet list.
 * Every entry keeps the workbook order and its resolved ZIP path; hidden
 * sheets are reported through `state` so callers can filter them.
 */
function readWorkbookSheets (files, workbookXml) {
  const workbook = parseWorkbookXml(workbookXml)
  const rels = parseRelationships(entryText(files, 'xl/_rels/workbook.xml.rels'))
  const worksheetPaths = [...files.keys()]
    .filter((name) => /^xl\/worksheets\/[^/]+\.xml$/i.test(name))
    .sort(naturalCompare)

  const used = new Set()
  return workbook.map((sheet, index) => {
    let target = null
    const rel = sheet.relId ? rels.get(sheet.relId) : undefined
    const looksLikeChart = rel && (/chartsheet|dialogsheet/i.test(rel.type) || /chartsheets?|dialogsheets?/i.test(rel.target))
    if (rel && !looksLikeChart) {
      const resolved = resolveZipPath('xl', rel.target)
      if (resolved && files.has(resolved)) target = resolved
    }
    // Fallback 1: conventional worksheet file name.
    if (!target) {
      const guess = `xl/worksheets/sheet${index + 1}.xml`
      if (files.has(guess)) target = guess
    }
    // Fallback 2: any worksheet part that has not been claimed yet.
    if (!target) {
      const spare = worksheetPaths.find((path) => !used.has(path))
      if (spare) target = spare
    }
    if (target) used.add(target)
    return { name: sheet.name, state: sheet.state, relId: sheet.relId, index, target }
  })
}

function naturalCompare (left, right) {
  return left.localeCompare(right, 'en', { numeric: true })
}

function parseWorkbookXml (workbookXml) {
  const sheets = []
  const block = /<sheets\b[^>]*>([\s\S]*?)<\/sheets>/.exec(workbookXml || '')
  const source = block ? block[1] : (workbookXml || '')
  const re = /<sheet\b([^>]*?)(?:\/>|>)/g
  let match
  while ((match = re.exec(source))) {
    const attrs = attrMap(match[1])
    if (attrs.name === undefined && attrs.sheetId === undefined) continue
    let relId = ''
    for (const [key, value] of Object.entries(attrs)) {
      // Relationship namespace prefixes vary (r:id, rel:id, ...).
      if (key !== 'sheetId' && key.endsWith(':id')) relId = value
    }
    sheets.push({
      name: attrs.name === undefined ? `Sheet${sheets.length + 1}` : attrs.name,
      state: attrs.state || 'visible',
      relId
    })
  }
  return sheets
}

function parseRelationships (relsXml) {
  const map = new Map()
  if (!relsXml) return map
  const re = /<Relationship\b([^>]*?)\/?>/g
  let match
  while ((match = re.exec(relsXml))) {
    const attrs = attrMap(match[1])
    if (!attrs.Id) continue
    map.set(attrs.Id, { type: attrs.Type || '', target: attrs.Target || '' })
  }
  return map
}

// ---------------------------------------------------------------------------
// Styles (fonts / fills / cellXfs)
// ---------------------------------------------------------------------------

/**
 * Parse xl/styles.xml. Style resolution is best effort: a malformed sheet
 * simply loses bold/alignment decoration, it never throws.
 */
function parseStyles (stylesXml) {
  const styles = { fonts: [], fills: [], cellXfs: [], numFmts: new Map(), resolved: new Map() }
  if (!stylesXml) return styles
  try {
    const fontsBlock = /<fonts\b[^>]*>([\s\S]*?)<\/fonts>/.exec(stylesXml)
    if (fontsBlock) {
      const fontRe = /<font\b[^>]*>([\s\S]*?)<\/font>|<font\b[^>]*\/>/g
      let match
      while ((match = fontRe.exec(fontsBlock[1]))) {
        styles.fonts.push({ bold: readOnOffFlag(match[1] || '', 'b') })
      }
    }

    const fillsBlock = /<fills\b[^>]*>([\s\S]*?)<\/fills>/.exec(stylesXml)
    if (fillsBlock) {
      const fillRe = /<fill\b[^>]*>([\s\S]*?)<\/fill>|<fill\b[^>]*\/>/g
      let match
      while ((match = fillRe.exec(fillsBlock[1]))) {
        const inner = match[1] || ''
        if (/<gradientFill\b/.test(inner)) {
          styles.fills.push({ filled: true })
          continue
        }
        const pattern = /<patternFill\b([^>]*?)(?:\/>|>)/.exec(inner)
        let filled = false
        if (pattern) {
          const attrs = attrMap(pattern[1])
          const patternType = attrs.patternType || 'none'
          filled = patternType !== 'none' && patternType !== 'gray125'
        }
        styles.fills.push({ filled })
      }
    }

    const numFmtsBlock = /<numFmts\b[^>]*>([\s\S]*?)<\/numFmts>/.exec(stylesXml)
    if (numFmtsBlock) {
      const numFmtRe = /<numFmt\b([^>]*?)\/?>/g
      let numFmtMatch
      while ((numFmtMatch = numFmtRe.exec(numFmtsBlock[1]))) {
        const attrs = attrMap(numFmtMatch[1])
        const id = Number(attrs.numFmtId)
        if (Number.isFinite(id) && typeof attrs.formatCode === 'string') {
          styles.numFmts.set(id, decodeXml(attrs.formatCode))
        }
      }
    }

    const xfsBlock = /<cellXfs\b[^>]*>([\s\S]*?)<\/cellXfs>/.exec(stylesXml)
    if (xfsBlock) {
      const xfRe = /<xf\b([^>]*?)(?:\/>|>([\s\S]*?)<\/xf>)/g
      let match
      while ((match = xfRe.exec(xfsBlock[1]))) {
        const attrs = attrMap(match[1])
        const alignment = /<alignment\b([^>]*?)\/?>/.exec(match[2] || '')
        const alignmentAttrs = alignment ? attrMap(alignment[1]) : {}
        styles.cellXfs.push({
          fontId: Number(attrs.fontId || 0),
          fillId: Number(attrs.fillId || 0),
          numFmtId: attrs.numFmtId === undefined ? 0 : Number(attrs.numFmtId || 0),
          align: alignmentAttrs.horizontal || ''
        })
      }
    }
  } catch {
    // Keep whatever was parsed; callers treat missing entries as "no style".
  }
  return styles
}

function resolveCellStyle (styles, styleIndex) {
  if (!styles || !Number.isFinite(styleIndex)) return { bold: false, filled: false, align: '' }
  const cached = styles.resolved.get(styleIndex)
  if (cached) return cached
  let resolved = { bold: false, filled: false, align: '' }
  const xf = styles.cellXfs[styleIndex]
  if (xf) {
    const font = styles.fonts[xf.fontId]
    const fill = styles.fills[xf.fillId]
    const numFmtId = Number.isFinite(xf.numFmtId) ? xf.numFmtId : 0
    resolved = {
      bold: Boolean(font && font.bold),
      filled: Boolean(fill && fill.filled),
      align: xf.align && xf.align !== 'general' ? xf.align : '',
      numberFormat: styles.numFmts.get(numFmtId) ?? BUILTIN_FORMATS[numFmtId] ?? 'General'
    }
  }
  styles.resolved.set(styleIndex, resolved)
  return resolved
}

// ---------------------------------------------------------------------------
// Shared strings
// ---------------------------------------------------------------------------

function parseSharedStrings (sharedXml) {
  const strings = []
  if (!sharedXml) return strings
  const block = /<sst\b[^>]*>([\s\S]*?)<\/sst>/.exec(sharedXml)
  const source = block ? block[1] : sharedXml
  const re = /<si\b[^>]*>([\s\S]*?)<\/si>|<si\b[^>]*\/>/g
  let match
  while ((match = re.exec(source))) strings.push(textRuns(match[1] || ''))
  return strings
}

// ---------------------------------------------------------------------------
// Worksheet reading
// ---------------------------------------------------------------------------

/**
 * Parse a worksheet part into a sparse cell map plus the used range.
 * The scan is capped so a 100k-row sheet cannot exhaust memory.
 */
function parseWorksheet (xml, sharedStrings, styles) {
  const rows = new Map() // absolute row index -> Map(absolute column -> cell)
  let minRow = Number.POSITIVE_INFINITY
  let minCol = Number.POSITIVE_INFINITY
  let maxRow = -1
  let maxCol = -1
  let cellCount = 0
  let rowCount = 0
  let truncated = false
  let previousRow = -1

  const rowRe = /<row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/row>)/g
  let rowMatch
  scan: while ((rowMatch = rowRe.exec(xml))) {
    const rowAttrs = attrMap(rowMatch[1])
    let rowIndex = rowAttrs.r ? Number(rowAttrs.r) - 1 : previousRow + 1
    if (!Number.isInteger(rowIndex) || rowIndex < 0) rowIndex = previousRow + 1
    previousRow = rowIndex

    const body = rowMatch[2] || ''
    const cellRe = /<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g
    let colCursor = 0
    let cellMatch
    let rowHasCells = false
    while ((cellMatch = cellRe.exec(body))) {
      const attrs = attrMap(cellMatch[1])
      let row = rowIndex
      let col = colCursor
      if (attrs.r !== undefined) {
        const parsed = parseRef(attrs.r)
        if (!parsed) continue
        row = parsed.row
        col = parsed.col
      }
      colCursor = col + 1

      if (cellCount >= MAX_CELLS) {
        // Only claim truncation when cells actually remain in the document.
        if (/<c(?:\s|>)/.test(xml.slice(rowRe.lastIndex))) truncated = true
        break scan
      }

      const cell = parseCellElement(attrs, cellMatch[2] || '', sharedStrings, styles, row, col)
      if (!cell) continue
      cellCount += 1
      rowHasCells = true

      let rowCells = rows.get(row)
      if (!rowCells) {
        rowCells = new Map()
        rows.set(row, rowCells)
      }
      rowCells.set(col, cell)
      if (row < minRow) minRow = row
      if (col < minCol) minCol = col
      if (row > maxRow) maxRow = row
      if (col > maxCol) maxCol = col
    }

    if (rowHasCells) {
      rowCount += 1
      if (rowCount >= MAX_ROWS) {
        // Another row means the document continues beyond the cap.
        if (/<row(?:\s|>)/.test(xml.slice(rowRe.lastIndex))) truncated = true
        break
      }
    }
  }

  if (maxRow < 0) {
    return { rows: [], minRow: 0, minCol: 0, rowCount: 0, colCount: 0, truncated }
  }

  let height = maxRow - minRow + 1
  let width = maxCol - minCol + 1
  if (height > MAX_ROWS) {
    height = MAX_ROWS
    truncated = true
  }
  if (width > MAX_COLUMNS) {
    width = MAX_COLUMNS
    truncated = true
  }

  const matrix = Array.from({ length: height }, () => new Array(width).fill(null))
  for (const [row, cells] of rows) {
    const r = row - minRow
    if (r < 0 || r >= height) {
      truncated = true
      continue
    }
    for (const [col, cell] of cells) {
      const c = col - minCol
      if (c < 0 || c >= width) {
        truncated = true
        continue
      }
      matrix[r][c] = cell
    }
  }

  return { rows: matrix, minRow, minCol, rowCount: height, colCount: width, truncated }
}

/**
 * Convert one <c> element into the public cell shape, or null when the cell
 * carries neither a value, a formula nor an explicit style.
 */
function parseCellElement (attrs, inner, sharedStrings, styles, row, col) {
  const styleIndex = attrs.s === undefined || attrs.s === '' ? undefined : Number(attrs.s)
  const hasStyle = Number.isFinite(styleIndex)
  const style = hasStyle ? resolveCellStyle(styles, styleIndex) : null

  const formulaMatch = /<f\b([^>]*?)(?:\/>|>([\s\S]*?)<\/f>)/.exec(inner)
  const formula = formulaMatch ? decodeXml(formulaMatch[2] || '').trim() : undefined

  const valueMatch = /<v\b[^>]*>([\s\S]*?)<\/v>/.exec(inner)
  const rawValue = valueMatch ? decodeXml(valueMatch[1]) : undefined
  const inlineMatch = /<is\b[^>]*>([\s\S]*?)<\/is>/.exec(inner)

  const dataType = attrs.t || 'n'
  let value = ''
  let type = 'empty'

  if (inlineMatch) {
    value = textRuns(inlineMatch[1])
    type = 'string'
  } else if (rawValue !== undefined) {
    switch (dataType) {
      case 's': {
        const index = Number(rawValue.trim())
        const resolved = Number.isInteger(index) ? sharedStrings[index] : undefined
        value = resolved === undefined ? '' : resolved
        type = 'string'
        break
      }
      case 'b':
        value = rawValue === '1' || rawValue === 'true' ? 'TRUE' : 'FALSE'
        type = 'boolean'
        break
      case 'e':
        value = rawValue
        type = 'error'
        break
      case 'str':
      case 'd':
      case 'inlineStr':
        value = rawValue
        type = 'string'
        break
      default:
        value = rawValue
        type = rawValue === '' ? 'empty' : 'number'
        break
    }
  }

  // A formula cell is reported as such; the cached value stays in `value` and
  // the formula text (without a leading '=') is exposed separately.
  if (formula !== undefined) type = 'formula'

  if (type === 'empty' && formula === undefined && !hasStyle) return null

  const cell = {
    ref: cellRef(row, col),
    row,
    col,
    value,
    type,
    bold: Boolean(style && style.bold),
    filled: Boolean(style && style.filled),
    align: style && style.align ? style.align : ''
  }
  if (style && style.numberFormat) cell.numberFormat = style.numberFormat
  if (formula !== undefined) cell.formula = formula
  if (hasStyle) cell.style = styleIndex
  return cell
}

function parseMerges (xml) {
  const merges = []
  const seen = new Set()
  const re = /<mergeCell\b([^>]*?)\/?>/g
  let match
  while ((match = re.exec(xml))) {
    const attrs = attrMap(match[1])
    const ref = attrs.ref
    if (!ref || seen.has(ref)) continue
    seen.add(ref)
    merges.push(ref)
  }
  return merges
}

/**
 * The header row is the first row below an optional single-cell title that has
 * at least two filled cells and looks emphasized (bold or filled) on the
 * majority of them. Pure data rows are never promoted to header.
 */
function detectHeaderRow (rows) {
  let skippedTitle = false
  for (let r = 0; r < rows.length; r += 1) {
    const present = rows[r].filter((cell) => cell && cell.value !== '')
    if (present.length === 0) continue
    if (present.length === 1 && !skippedTitle) {
      skippedTitle = true
      continue
    }
    if (present.length < 2) return -1
    const styled = present.filter((cell) => cell.bold || cell.filled).length
    return styled / present.length >= 0.5 ? r : -1
  }
  return -1
}

/**
 * Build the preview blocks for one sheet. Cell ids are stable across reads:
 * s<sheetIndex>-r<absoluteRow>-c<absoluteColumn>.
 */
function buildBlocks (sheetIndex, sheetRows, minRow, minCol) {
  const headerRow = detectHeaderRow(sheetRows)
  const blocks = []
  for (let r = 0; r < sheetRows.length; r += 1) {
    const row = sheetRows[r]
    let first = -1
    let last = -1
    for (let c = 0; c < row.length; c += 1) {
      if (!row[c]) continue
      if (first < 0) first = c
      last = c
    }
    if (first < 0) continue

    const cells = []
    for (let c = first; c <= last; c += 1) {
      const absoluteRow = minRow + r
      const absoluteColumn = minCol + c
      const cell = row[c]
      const item = {
        id: `s${sheetIndex}-r${absoluteRow}-c${absoluteColumn}`,
        ref: cellRef(absoluteRow, absoluteColumn),
        text: cellText(cell)
      }
      if (cell && cell.formula) item.formula = cell.formula
      if (cell && cell.bold) item.bold = true
      if (cell && cell.align) item.align = cell.align
      if (r === headerRow) item.header = true
      cells.push(item)
    }

    blocks.push({
      id: `s${sheetIndex}-r${minRow + r}`,
      type: 'row',
      cells,
      header: r === headerRow
    })
  }
  return blocks
}

/** Join the visible matrix of one sheet into tab separated text. */
/**
 * What a cell should look like when it is rendered or described.
 *
 * Excel shows a formula cell as its computed, formatted value. `computeFormulas`
 * fills `value` and `display` for formula cells without a cached result; if a
 * formula could not be evaluated, its text is shown instead, which is truthful.
 */
function cellText (cell) {
  if (cell === null || cell === undefined) return ''
  if (typeof cell.display === 'string' && cell.display !== '') return cell.display
  const value = cell.value
  if (value !== '' && value !== null && value !== undefined) return String(value)
  if (typeof cell.formula === 'string' && cell.formula !== '') return `=${cell.formula}`
  return value === null || value === undefined ? '' : String(value)
}

/**
 * The raw value a model should see, without display formatting.
 *
 * The render column shows Excel-like formatting (thousands separators, percent
 * signs), but a model reading the sheet has to be able to copy a number verbatim,
 * so `sheetText` deliberately stays unformatted.
 */
function rawCellText (cell) {
  if (cell === null || cell === undefined) return ''
  const value = cell.value
  if (value !== '' && value !== null && value !== undefined) return String(value)
  if (typeof cell.formula === 'string' && cell.formula !== '') return `=${cell.formula}`
  return value === null || value === undefined ? '' : String(value)
}

function sheetText (sheet) {
  const lines = [sheet.name]
  for (const row of sheet.rows) {
    const parts = row.map((cell) => rawCellText(cell))
    while (parts.length > 0 && parts[parts.length - 1] === '') parts.pop()
    lines.push(parts.join('\t'))
  }
  return lines
}

/**
 * Read an .xlsx package for preview and placeholder discovery.
 *
 * @param {Buffer|Uint8Array} buffer
 * @returns {{ sheets: Array<object>, text: string, truncated?: boolean, warning?: string }}
 */
export function readXlsx (buffer) {
  let files
  try {
    files = unzip(buffer)
  } catch (error) {
    return {
      sheets: [],
      text: '',
      warning: `无法读取 Excel 文件：${errorMessage(error)}`
    }
  }

  const workbookXml = entryText(files, 'xl/workbook.xml')
  if (!workbookXml) {
    return {
      sheets: [],
      text: '',
      warning: '缺少 xl/workbook.xml，文件可能不是有效的 .xlsx 工作簿'
    }
  }

  const warnings = []
  let truncated = false
  const sheets = []

  try {
    const sharedStrings = parseSharedStrings(entryText(files, 'xl/sharedStrings.xml'))
    const styles = parseStyles(entryText(files, 'xl/styles.xml'))
    const entries = readWorkbookSheets(files, workbookXml)
    const visible = entries.filter((sheet) => sheet.state !== 'hidden' && sheet.state !== 'veryHidden')

    if (entries.length === 0) {
      return { sheets: [], text: '', warning: '工作簿中没有工作表' }
    }
    if (visible.length === 0) {
      return { sheets: [], text: '', warning: '工作簿中没有可见的工作表' }
    }
    if (visible.length > MAX_SHEETS) {
      truncated = true
      warnings.push(`工作表数量超过 ${MAX_SHEETS}，仅预览前 ${MAX_SHEETS} 个`)
    }

    visible.slice(0, MAX_SHEETS).forEach((entry, sheetIndex) => {
      // An unreadable sheet still occupies its index, so a sheetIndex taken
      // from this result keeps pointing at the same sheet in fillXlsxTemplate.
      let xml = entry.target ? entryText(files, entry.target) : null
      let parsed = { rows: [], minRow: 0, minCol: 0, rowCount: 0, colCount: 0, truncated: false }
      if (!entry.target) {
        warnings.push(`工作表“${entry.name}”缺少 XML 数据`)
      } else if (xml == null) {
        warnings.push(`工作表“${entry.name}”无法读取`)
      } else {
        try {
          parsed = parseWorksheet(xml, sharedStrings, styles)
        } catch (error) {
          warnings.push(`工作表“${entry.name}”解析失败：${errorMessage(error)}`)
          xml = null
        }
      }
      if (parsed.truncated) truncated = true

      // Excel shows computed values, so the preview has to compute the formulas the
      // workbook left uncached; nothing here mutates the file itself.
      const formulaStats = { computed: 0, failed: 0, errors: [] }
      computeFormulas(parsed.rows, formulaStats)
      if (formulaStats.failed > 0) {
        warnings.push(`工作表“${entry.name}”有 ${formulaStats.failed} 个公式无法计算，已显示公式原文：${formulaStats.errors.join('；')}`)
      }

      const sheet = {
        name: entry.name,
        index: sheetIndex,
        rows: parsed.rows,
        rowCount: parsed.rowCount,
        colCount: parsed.colCount,
        merges: xml == null ? [] : parseMerges(xml),
        blocks: buildBlocks(sheetIndex, parsed.rows, parsed.minRow, parsed.minCol)
      }
      if (parsed.truncated) sheet.truncated = true
      sheets.push(sheet)
    })
  } catch (error) {
    return {
      sheets: [],
      text: '',
      warning: `无法解析 Excel 文件：${errorMessage(error)}`
    }
  }

  if (truncated) {
    warnings.push(`文件较大，预览已按 ${MAX_ROWS} 行 / ${MAX_COLUMNS} 列 / ${MAX_CELLS} 单元格截断`)
  }

  const lines = []
  for (const sheet of sheets) lines.push(...sheetText(sheet))

  const result = { sheets, text: lines.join('\n') }
  if (truncated) result.truncated = true
  if (warnings.length > 0) result.warning = warnings.join('；')
  return result
}

// ---------------------------------------------------------------------------
// Worksheet structure scanning (used by the filler)
// ---------------------------------------------------------------------------

/**
 * Locate <sheetData> and its content region. Returns null when the worksheet
 * has no sheetData at all (the caller may need to insert one).
 */
function locateSheetData (xml) {
  const match = /<sheetData\b([^>]*?)(\/?)>/.exec(xml)
  if (!match) return null
  const openStart = match.index
  const openEnd = openStart + match[0].length
  const selfClosing = match[2] === '/'
  if (selfClosing) {
    return { openStart, openEnd, closeStart: openEnd, closeEnd: openEnd, selfClosing, openTag: match[0], attrsRaw: match[1] }
  }
  const closeStart = xml.indexOf('</sheetData>', openEnd)
  if (closeStart < 0) return null
  return {
    openStart,
    openEnd,
    closeStart,
    closeEnd: closeStart + '</sheetData>'.length,
    selfClosing: false,
    openTag: match[0],
    attrsRaw: match[1]
  }
}

/** Find where a missing <sheetData> should be inserted to keep schema order. */
function findSheetDataAnchor (xml) {
  const elementPattern = AFTER_SHEET_DATA_ELEMENTS.join('|')
  const after = new RegExp(`<(${elementPattern})\\b`).exec(xml)

  // Leading worksheet children that must precede <sheetData>.
  const leading = []
  const worksheetOpen = /<worksheet\b[^>]*>/.exec(xml)
  if (worksheetOpen) leading.push(worksheetOpen.index + worksheetOpen[0].length)
  for (const pattern of [/<dimension\b[^>]*?\/?>/, /<\/sheetViews>/, /<sheetFormatPr\b[^>]*?\/?>/, /<\/cols>/]) {
    const match = pattern.exec(xml)
    if (match) leading.push(match.index + match[0].length)
  }
  const anchor = leading.length > 0 ? Math.max(...leading) : null

  if (after && (anchor === null || after.index > anchor)) return after.index
  if (anchor !== null) return anchor

  const close = xml.lastIndexOf('</worksheet>')
  return close < 0 ? null : close
}

function scanRows (xml, start, end) {
  const rows = []
  const rowRe = /<row\b([^>]*?)(\/?)>/g
  rowRe.lastIndex = start
  let match
  while ((match = rowRe.exec(xml)) && match.index < end) {
    const openStart = match.index
    const openEnd = openStart + match[0].length
    const selfClosing = match[2] === '/'
    let contentEnd = openEnd
    let rowEnd = openEnd
    if (!selfClosing) {
      const closeIndex = xml.indexOf('</row>', openEnd)
      if (closeIndex < 0 || closeIndex > end) break
      contentEnd = closeIndex
      rowEnd = closeIndex + '</row>'.length
    }
    const attrs = attrMap(match[1])
    const previous = rows.length > 0 ? rows[rows.length - 1].rowIndex : -1
    const rowIndex = attrs.r ? Number(attrs.r) - 1 : previous + 1
    rows.push({
      rowIndex: Number.isInteger(rowIndex) && rowIndex >= 0 ? rowIndex : previous + 1,
      attrsRaw: match[1],
      selfClosing,
      start: openStart,
      end: rowEnd,
      contentEnd,
      cells: scanCells(xml, openEnd, contentEnd, rowIndex)
    })
    rowRe.lastIndex = rowEnd
  }
  return rows
}

function scanCells (xml, start, end, rowIndex) {
  const cells = []
  if (end <= start) return cells
  const cellRe = /<c\b([^>]*?)(\/?)>/g
  cellRe.lastIndex = start
  let match
  let colCursor = 0
  while ((match = cellRe.exec(xml)) && match.index < end) {
    const openStart = match.index
    const openEnd = openStart + match[0].length
    const selfClosing = match[2] === '/'
    let contentEnd = openEnd
    let cellEnd = openEnd
    if (!selfClosing) {
      const closeIndex = xml.indexOf('</c>', openEnd)
      if (closeIndex < 0 || closeIndex > end) break
      contentEnd = closeIndex
      cellEnd = closeIndex + '</c>'.length
    }
    const attrs = attrMap(match[1])
    let row = rowIndex
    let col = colCursor
    if (attrs.r !== undefined) {
      const parsed = parseRef(attrs.r)
      if (parsed) {
        row = parsed.row
        col = parsed.col
      }
    }
    colCursor = col + 1
    cells.push({
      row,
      col,
      ref: attrs.r !== undefined ? String(attrs.r).trim() : cellRef(row, col),
      attrsRaw: match[1],
      attrs,
      selfClosing,
      start: openStart,
      end: cellEnd,
      contentEnd,
      inner: selfClosing ? '' : xml.slice(openEnd, contentEnd)
    })
    cellRe.lastIndex = cellEnd
  }
  return cells
}

// ---------------------------------------------------------------------------
// Worksheet writing
// ---------------------------------------------------------------------------

/** Normalize a caller supplied value into kind + XML safe text. */
function normalizeFillValue (value) {
  if (value === null || value === undefined) return { kind: 'empty', text: '' }
  if (typeof value === 'boolean') return { kind: 'boolean', text: value ? 'TRUE' : 'FALSE' }
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return { kind: 'string', text: String(value) }
    return { kind: 'number', text: String(value) }
  }
  if (typeof value === 'bigint') return { kind: 'number', text: value.toString() }
  const text = String(value)
  if (text === '') return { kind: 'empty', text: '' }
  return { kind: 'string', text }
}

/** Rebuild a cell's attribute list, keeping style and other attributes. */
function rewriteCellAttrs (rawAttrs, ref, typeTag) {
  const kept = []
  const re = /([A-Za-z_][\w.:-]*)\s*=\s*(?:"([^"]*)"|'([^']*)')/g
  let match
  while ((match = re.exec(rawAttrs || ''))) {
    const name = match[1]
    if (name === 'r' || name === 't') continue
    kept.push(`${name}=${match[2] !== undefined ? `"${match[2]}"` : `'${match[3]}'`}`)
  }
  const attrs = [`r="${ref}"`, ...kept]
  if (typeTag) attrs.push(`t="${typeTag}"`)
  return attrs.length > 0 ? ` ${attrs.join(' ')}` : ''
}

/**
 * Build the XML for one written cell.
 *
 * String values become inline strings (sharedStrings is never touched).
 * Formula cells keep their <f> element exactly as stored; the supplied value
 * is written as the cached <v> so the displayed result is right before Excel
 * recalculates.
 */
function buildCellXml (existingCell, value, ref) {
  const normalized = normalizeFillValue(value)
  const inner = existingCell ? existingCell.inner : ''
  const formulaMatch = /<f\b[^>]*?(?:\/>|>[\s\S]*?<\/f>)/.exec(inner)
  const formulaXml = formulaMatch ? formulaMatch[0] : ''
  const hasFormula = formulaXml !== ''

  let typeTag = ''
  let body = ''
  if (normalized.kind === 'string') {
    if (hasFormula) {
      typeTag = 'str'
      body = `<v>${escapeXml(normalized.text)}</v>`
    } else {
      typeTag = 'inlineStr'
      body = `<is><t xml:space="preserve">${escapeXml(normalized.text)}</t></is>`
    }
  } else if (normalized.kind === 'number') {
    body = `<v>${normalized.text}</v>`
  } else if (normalized.kind === 'boolean') {
    typeTag = 'b'
    body = `<v>${normalized.text === 'TRUE' ? '1' : '0'}</v>`
  }

  const attrs = rewriteCellAttrs(existingCell ? existingCell.attrsRaw : '', ref, typeTag)
  if (!formulaXml && !body) return `<c${attrs}/>`
  return `<c${attrs}>${formulaXml}${body}</c>`
}

function rebuildRowAttrs (attrsRaw, rowIndex, maxCol) {
  const attrs = attrMap(attrsRaw)
  let out = ` r="${rowIndex + 1}"`
  for (const [key, value] of Object.entries(attrs)) {
    if (key === 'r' || key === 'spans') continue
    out += ` ${key}="${escapeXml(value).replace(/"/g, '&quot;')}"`
  }
  if (attrs.spans !== undefined) {
    const match = /^(\d+):(\d+)$/.exec(attrs.spans)
    const from = match ? Number(match[1]) : 1
    const to = Math.max(match ? Number(match[2]) : 1, maxCol + 1, from)
    out += ` spans="${from}:${to}"`
  }
  return out
}

function rebuildRowXml (xml, row, editsForRow) {
  const pending = new Map(editsForRow)
  const parts = []
  let maxCol = -1
  for (const cell of row.cells) {
    const edit = pending.get(cell.col)
    if (edit) {
      parts.push({ col: cell.col, text: buildCellXml(cell, edit.value, edit.ref) })
      pending.delete(cell.col)
    } else {
      parts.push({ col: cell.col, text: xml.slice(cell.start, cell.end) })
    }
    if (cell.col > maxCol) maxCol = cell.col
  }
  for (const [col, edit] of pending) {
    parts.push({ col, text: buildCellXml(null, edit.value, edit.ref) })
    if (col > maxCol) maxCol = col
  }
  parts.sort((left, right) => left.col - right.col)
  const attrs = rebuildRowAttrs(row.attrsRaw, row.rowIndex, maxCol)
  return `<row${attrs}>${parts.map((part) => part.text).join('')}</row>`
}

function buildNewRowXml (rowIndex, editsForRow) {
  const cells = [...editsForRow.entries()]
    .sort((left, right) => left[0] - right[0])
    .map(([, edit]) => buildCellXml(null, edit.value, edit.ref))
  return `<row r="${rowIndex + 1}">${cells.join('')}</row>`
}

function editExtent (edits) {
  let minRow = Number.POSITIVE_INFINITY
  let minCol = Number.POSITIVE_INFINITY
  let maxRow = -1
  let maxCol = -1
  for (const [row, columns] of edits) {
    for (const col of columns.keys()) {
      if (row < minRow) minRow = row
      if (row > maxRow) maxRow = row
      if (col < minCol) minCol = col
      if (col > maxCol) maxCol = col
    }
  }
  return { minRow, minCol, maxRow, maxCol }
}

/** Grow (never shrink) the worksheet dimension to cover the written cells. */
function updateDimensionRef (xml, edits) {
  const match = /<dimension\b([^>]*?)(\/?)>/.exec(xml)
  if (!match) return xml
  const attrs = attrMap(match[1])
  const range = parseRange(attrs.ref)
  if (!range) return xml
  const extent = editExtent(edits)
  if (extent.maxRow < 0) return xml
  const next = {
    minRow: Math.min(range.minRow, extent.minRow),
    minCol: Math.min(range.minCol, extent.minCol),
    maxRow: Math.max(range.maxRow, extent.maxRow),
    maxCol: Math.max(range.maxCol, extent.maxCol)
  }
  if (next.minRow === range.minRow && next.maxRow === range.maxRow &&
      next.minCol === range.minCol && next.maxCol === range.maxCol) {
    return xml
  }
  const ref = `${cellRef(next.minRow, next.minCol)}:${cellRef(next.maxRow, next.maxCol)}`
  const replacement = `<dimension ref="${ref}"/>`
  if (match[0].endsWith('/>')) {
    return `${xml.slice(0, match.index)}${replacement}${xml.slice(match.index + match[0].length)}`
  }
  // Tolerate a paired (non self-closing) dimension element.
  const closeIndex = xml.indexOf('</dimension>', match.index + match[0].length)
  if (closeIndex < 0) return xml
  return `${xml.slice(0, match.index)}${replacement}${xml.slice(closeIndex + '</dimension>'.length)}`
}

/**
 * Write all edits into one worksheet XML string.
 * Returns null when the worksheet structure cannot be patched safely.
 */
function applyCellEdits (xml, edits) {
  const data = locateSheetData(xml)
  let regionStart
  let regionEnd
  let insertedOpenTag = ''

  if (data) {
    regionStart = data.openEnd
    regionEnd = data.closeStart
  } else {
    const anchor = findSheetDataAnchor(xml)
    if (anchor === null) return null
    regionStart = anchor
    regionEnd = anchor
    insertedOpenTag = '<sheetData>'
  }

  const existingRows = data ? scanRows(xml, regionStart, regionEnd) : []
  const rowMap = new Map()
  for (const row of existingRows) {
    if (!rowMap.has(row.rowIndex)) rowMap.set(row.rowIndex, row)
  }
  const allIndexes = [...new Set([...rowMap.keys(), ...edits.keys()])].sort((left, right) => left - right)
  const separator = /\n/.test(xml.slice(regionStart, regionEnd)) ? '\n' : ''

  const output = []
  for (const rowIndex of allIndexes) {
    const row = rowMap.get(rowIndex)
    const rowEdits = edits.get(rowIndex)
    if (row && !rowEdits) {
      output.push(xml.slice(row.start, row.end))
      continue
    }
    if (row) {
      output.push(rebuildRowXml(xml, row, rowEdits))
      continue
    }
    output.push(buildNewRowXml(rowIndex, rowEdits))
  }
  const content = output.join(separator)

  let next
  if (!data) {
    next = xml.slice(0, regionStart) + `${insertedOpenTag}${content}</sheetData>` + xml.slice(regionStart)
  } else if (data.selfClosing) {
    next = xml.slice(0, data.openStart) + data.openTag.replace(/\/>\s*$/, '>') + content + '</sheetData>' + xml.slice(data.openEnd)
  } else {
    next = xml.slice(0, regionStart) + content + xml.slice(regionEnd)
  }

  return { xml: next, applied: countEdits(edits) }
}

function countEdits (edits) {
  let count = 0
  for (const columns of edits.values()) count += columns.size
  return count
}

// ---------------------------------------------------------------------------
// Fill sheet selection
// ---------------------------------------------------------------------------

/**
 * Resolve the caller's sheetIndex to a worksheet part.
 * readXlsx exposes visible sheets only, so visible indexes win; the raw
 * workbook order is kept as a tolerant fallback.
 */
function selectSheet (entries, sheetIndex) {
  const visible = entries.filter((sheet) => sheet.state !== 'hidden' && sheet.state !== 'veryHidden')
  const fromVisible = visible[sheetIndex]
  if (fromVisible) return fromVisible
  return entries[sheetIndex]
}

/**
 * Fill an existing .xlsx template without disturbing styles, merges, formulas
 * or any unrelated part of the package.
 *
 * @param {Buffer|Uint8Array} buffer
 * @param {number} sheetIndex 0-based, matching readXlsx order
 * @param {Array<{ cell: string, value: string|number|null }>} cells
 * @returns {{ buffer: Buffer, applied: number, missed: string[], warning?: string }}
 */
export function fillXlsxTemplate (buffer, sheetIndex, cells) {
  const source = Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer)
  const items = Array.isArray(cells) ? cells : []
  const requestedRefs = items.map((item) => (item && typeof item.cell === 'string' ? item.cell.trim() : ''))
  const missed = []

  let files
  try {
    files = unzip(source)
  } catch (error) {
    return {
      buffer: source,
      applied: 0,
      missed: requestedRefs.filter(Boolean),
      warning: `无法读取 Excel 文件：${errorMessage(error)}`
    }
  }

  const workbookXml = entryText(files, 'xl/workbook.xml')
  if (!workbookXml) {
    return {
      buffer: source,
      applied: 0,
      missed: requestedRefs.filter(Boolean),
      warning: '缺少 xl/workbook.xml，无法定位工作表'
    }
  }

  const entries = readWorkbookSheets(files, workbookXml)
  const requestedIndex = Number(sheetIndex)
  const index = Number.isInteger(requestedIndex) && requestedIndex >= 0 ? requestedIndex : -1
  const sheet = index >= 0 ? selectSheet(entries, index) : undefined
  if (!sheet || !sheet.target) {
    return {
      buffer: source,
      applied: 0,
      missed: requestedRefs.filter(Boolean),
      warning: `找不到第 ${Number.isFinite(requestedIndex) ? requestedIndex + 1 : ''} 个工作表`
    }
  }

  const sheetXml = entryText(files, sheet.target)
  if (sheetXml == null) {
    return {
      buffer: source,
      applied: 0,
      missed: requestedRefs.filter(Boolean),
      warning: `工作表“${sheet.name}”数据缺失，无法写入`
    }
  }

  // Group edits by row -> column. Duplicate references keep the last value.
  const edits = new Map()
  let accepted = 0
  let hitCap = false
  for (const item of items) {
    const rawRef = item && typeof item.cell === 'string' ? item.cell.trim().toUpperCase() : ''
    if (!rawRef) {
      missed.push('')
      continue
    }
    const coords = parseRef(rawRef)
    if (!coords || coords.row >= EXCEL_MAX_ROW || coords.col >= EXCEL_MAX_COLUMN) {
      missed.push(rawRef)
      continue
    }
    let rowEdits = edits.get(coords.row)
    if (!rowEdits) {
      rowEdits = new Map()
      edits.set(coords.row, rowEdits)
    }
    if (!rowEdits.has(coords.col)) {
      if (accepted >= MAX_FILL_CELLS) {
        hitCap = true
        missed.push(rawRef)
        continue
      }
      accepted += 1
    }
    rowEdits.set(coords.col, { ref: cellRef(coords.row, coords.col), value: item ? item.value : null })
  }

  if (accepted === 0) {
    if (items.length === 0) {
      // Nothing to do: not an error, so no warning either.
      return { buffer: source, applied: 0, missed: [] }
    }
    return {
      buffer: source,
      applied: 0,
      missed,
      warning: hitCap ? `一次最多写入 ${MAX_FILL_CELLS} 个单元格` : '没有可写入的单元格'
    }
  }

  let patched = null
  try {
    patched = applyCellEdits(sheetXml, edits)
  } catch {
    // Treated like an unreadable structure: report it instead of throwing.
  }
  if (!patched) {
    return {
      buffer: source,
      applied: 0,
      missed: [...missed, ...requestedRefs.filter(Boolean)],
      warning: `工作表“${sheet.name}”结构异常，无法写入`
    }
  }

  let nextBuffer
  try {
    const nextXml = updateDimensionRef(patched.xml, edits)
    nextBuffer = zip([...files.entries()].map(([name, data]) => ({
      name,
      data: name === sheet.target ? Buffer.from(nextXml, 'utf8') : data
    })))
  } catch (error) {
    return {
      buffer: source,
      applied: 0,
      missed: [...missed, ...requestedRefs.filter(Boolean)],
      warning: `写入工作表“${sheet.name}”失败：${errorMessage(error)}`
    }
  }

  const result = { buffer: nextBuffer, applied: patched.applied, missed }
  if (hitCap) result.warning = `一次最多写入 ${MAX_FILL_CELLS} 个单元格，超出部分未写入`
  return result
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function errorMessage (error) {
  return error instanceof Error ? error.message : String(error)
}
