/**
 * Targeted edits for templates that carry no placeholders.
 *
 * Real forms from an office usually have blank cells, "填报单位：" followed by
 * nothing, or an empty paragraph — not {{field}}. Rewriting such a file by
 * generating a fresh document loses its layout, so instead the model returns
 * edits addressed by the ids `readDocx` already assigns (pN, tN-rX-cY) and these
 * helpers apply them to the original XML, touching nothing else.
 */
import { unzip, zip } from './zip.js'

const MAX_EDITS = 400

function escapeXml(text) {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '')
}

/** One or more `<w:t>` runs for a value, honouring newlines and edge spaces. */
function runsXml(text, rPr = '') {
  const value = String(text ?? '')
  if (value === '') return ''
  const parts = value.split('\n')
  const body = parts
    .map((part, index) => {
      const br = index === 0 ? '' : '<w:br/>'
      const preserve = /^\s|\s$/.test(part) || part === '' ? ' xml:space="preserve"' : ''
      return `${br}<w:t${preserve}>${escapeXml(part)}</w:t>`
    })
    .join('')
  return `<w:r>${rPr}${body}</w:r>`
}

function innerOf(xml, tag, from = 0) {
  const openPattern = new RegExp(`<${tag}(\\s[^>]*)?>`, 'g')
  openPattern.lastIndex = from
  const open = openPattern.exec(xml)
  if (open === null) return null
  const start = open.index + open[0].length
  const close = xml.indexOf(`</${tag}>`, start)
  if (close < 0) return null
  return { start, end: close, openTag: open[0], inner: xml.slice(start, close) }
}

function firstRunProperties(xml) {
  const run = innerOf(xml, 'w:r')
  if (run === null) return ''
  const rPr = innerOf(run.inner, 'w:rPr')
  return rPr === null ? '' : `<w:rPr>${rPr.inner}</w:rPr>`
}

function paragraphProperties(xml) {
  const pPr = innerOf(xml, 'w:pPr')
  return pPr === null ? '' : `<w:pPr>${pPr.inner}</w:pPr>`
}

/**
 * Locate body paragraphs and tables in document order using the same numbering
 * `readDocx` exposes, without needing a DOM.
 */
export function scanDocumentXml(xml) {
  const tagPattern = /<(\/?)([A-Za-z][\w:.-]*)((?:"[^"]*"|'[^']*'|[^>"'])*?)(\/?)>/g
  const paragraphs = []
  const tables = []
  let tableDepth = 0
  let currentTable = null
  let currentRow = null
  let currentCell = null
  let paragraphCount = 0
  let tableCount = 0
  let match

  while ((match = tagPattern.exec(xml)) !== null) {
    const closing = match[1] === '/'
    const name = match[2]
    const selfClosing = match[4] === '/'
    const start = match.index
    const end = start + match[0].length

    if (name === 'w:tbl') {
      if (!closing && !selfClosing) {
        tableDepth += 1
        if (tableDepth === 1) {
          currentTable = { id: `t${tableCount}`, start, end: -1, rows: [] }
          tableCount += 1
        }
      } else if (closing) {
        if (tableDepth === 1 && currentTable !== null) {
          currentTable.end = end
          tables.push(currentTable)
          currentTable = null
        }
        if (tableDepth > 0) tableDepth -= 1
      }
      continue
    }

    if (tableDepth === 0) {
      if (name === 'w:p' && !closing) {
        const paragraph = { id: `p${paragraphCount}`, start, end: selfClosing ? end : -1 }
        paragraphCount += 1
        if (selfClosing) paragraphs.push(paragraph)
        else paragraphs.push(paragraph)
      }
      continue
    }

    if (tableDepth === 1 && currentTable !== null) {
      if (name === 'w:tr' && !closing && !selfClosing) {
        currentRow = { start, end: -1, cells: [] }
        currentTable.rows.push(currentRow)
        continue
      }
      if (name === 'w:tr' && closing && currentRow !== null) {
        currentRow.end = end
        currentRow = null
        continue
      }
      if (name === 'w:tc' && !closing && !selfClosing && currentRow !== null) {
        const rowIndex = currentTable.rows.indexOf(currentRow)
        currentCell = {
          id: `${currentTable.id}-r${rowIndex}-c${currentRow.cells.length}`,
          start,
          end: -1,
        }
        currentRow.cells.push(currentCell)
        continue
      }
      if (name === 'w:tc' && closing && currentCell !== null) {
        currentCell.end = end
        currentCell = null
        continue
      }
    }
  }

  // Close the spans of body paragraphs that were not self-closing.
  for (const paragraph of paragraphs) {
    if (paragraph.end >= 0) continue
    const close = xml.indexOf('</w:p>', paragraph.start)
    paragraph.end = close < 0 ? xml.length : close + '</w:p>'.length
  }
  return { paragraphs, tables }
}

function setParagraphText(xml, span, text) {
  const openTag = xml.slice(span.start, xml.indexOf('>', span.start) + 1)
  const inner = xml.slice(span.start + openTag.length, span.end - '</w:p>'.length)
  const pPr = paragraphProperties(inner)
  const rPr = firstRunProperties(inner)
  const replacement = `${openTag}${pPr}${runsXml(text, rPr)}</w:p>`
  return { xml: `${xml.slice(0, span.start)}${replacement}${xml.slice(span.end)}`, ok: true }
}

function appendParagraphText(xml, span, text) {
  const openTag = xml.slice(span.start, xml.indexOf('>', span.start) + 1)
  const inner = xml.slice(span.start + openTag.length, span.end - '</w:p>'.length)
  const rPr = firstRunProperties(inner)
  const insertion = runsXml(text, rPr)
  if (insertion === '') return { xml, ok: true }
  // Keep existing runs intact and append after the last one.
  const lastRunEnd = inner.lastIndexOf('</w:r>')
  const nextInner = lastRunEnd < 0
    ? `${inner}${insertion}`
    : `${inner.slice(0, lastRunEnd + '</w:r>'.length)}${insertion}${inner.slice(lastRunEnd + '</w:r>'.length)}`
  const replacement = `${openTag}${nextInner}</w:p>`
  return { xml: `${xml.slice(0, span.start)}${replacement}${xml.slice(span.end)}`, ok: true }
}

/**
 * Insert a paragraph after a target one. A heading hands down no paragraph
 * properties, so the inserted line reads as body text rather than as another
 * heading.
 */
function insertParagraphAfter(xml, span, text, at) {
  const openTag = xml.slice(span.start, xml.indexOf('>', span.start) + 1)
  const inner = xml.slice(span.start + openTag.length, span.end - '</w:p>'.length)
  const styleMatch = /<w:pStyle[^>]*w:val="([^"]*)"/.exec(inner)
  const isHeading = styleMatch !== null && /^(Heading|Title|标题|Subtitle)/i.test(styleMatch[1])
  const pPr = isHeading ? '' : paragraphProperties(inner)
  const rPr = firstRunProperties(inner)
  const paragraph = `<w:p>${pPr}${runsXml(text, rPr)}</w:p>`
  const offset = typeof at === 'number' && at >= span.start && at <= span.end + xml.length ? at : span.end
  return {
    xml: `${xml.slice(0, offset)}${paragraph}${xml.slice(offset)}`,
    ok: true,
    insertedAt: offset,
  }
}

function setCellText(xml, span, text) {
  const openTag = xml.slice(span.start, xml.indexOf('>', span.start) + 1)
  const inner = xml.slice(span.start + openTag.length, span.end - '</w:tc>'.length)
  const tcPr = innerOf(inner, 'w:tcPr')
  const firstParagraph = innerOf(inner, 'w:p')
  const pPr = firstParagraph === null ? '' : paragraphProperties(firstParagraph.inner)
  const rPr = firstParagraph === null ? '' : firstRunProperties(firstParagraph.inner)
  const paragraph = `<w:p>${pPr}${runsXml(text, rPr)}</w:p>`
  const replacement = `${openTag}${tcPr === null ? '' : `<w:tcPr>${tcPr.inner}</w:tcPr>`}${paragraph}</w:tc>`
  return { xml: `${xml.slice(0, span.start)}${replacement}${xml.slice(span.end)}`, ok: true }
}

/** Duplicate the last row of a table and fill the copy's cells. */
function addTableRow(xml, table, cells) {
  const lastRow = table.rows[table.rows.length - 1]
  if (lastRow === undefined) return { xml, ok: false }
  let rowXml = xml.slice(lastRow.start, lastRow.end)
  // Fill the duplicated row's cells from the outside in, so offsets stay valid.
  const cellSpans = scanRowCells(rowXml)
  for (let index = Math.min(cells.length, cellSpans.length) - 1; index >= 0; index -= 1) {
    const span = cellSpans[index]
    const value = cells[index]
    if (value === undefined || value === null) continue
    const filled = setCellText(rowXml, span, value)
    rowXml = filled.xml
  }
  return { xml: `${xml.slice(0, lastRow.end)}${rowXml}${xml.slice(lastRow.end)}`, ok: true }
}

/** Cell spans inside one `<w:tr>` string, using the same indexing as the scanner. */
function scanRowCells(rowXml) {
  const spans = []
  // Match any tag and compare the whole name: "<w:tcPr>" must not be read as a cell.
  const tagPattern = /<(\/?)([A-Za-z][\w:.-]*)((?:"[^"]*"|'[^']*'|[^>"'])*?)(\/?)>/g
  let match
  while ((match = tagPattern.exec(rowXml)) !== null) {
    const closing = match[1] === '/'
    const selfClosing = match[4] === '/'
    if (match[2] !== 'w:tc' || closing) continue
    const start = match.index
    const end = selfClosing
      ? start + match[0].length
      : (() => {
        const close = rowXml.indexOf('</w:tc>', start)
        return close < 0 ? rowXml.length : close + '</w:tc>'.length
      })()
    spans.push({ id: `c${spans.length}`, start, end })
  }
  return spans
}

/**
 * Apply structural edits to a DOCX, preserving everything not edited.
 * @param {Buffer} buffer
 * @param {Array<{ target: string, action: 'set'|'append'|'addRow', text?: string, cells?: string[] }>} edits
 */
export function applyDocxEdits(buffer, edits) {
  const list = (Array.isArray(edits) ? edits : []).slice(0, MAX_EDITS)
  const applied = []
  const missed = []
  // target paragraph id -> id of the paragraph inserted after it last time
  const anchors = new Map()
  let files
  try {
    files = unzip(buffer)
  } catch (error) {
    return {
      buffer,
      applied: [],
      missed: list.map(edit => String(edit?.target ?? '')),
      warning: `不是可编辑的 DOCX：${String(error?.message ?? error)}`,
    }
  }
  const part = files.get('word/document.xml')
  if (!part) return { buffer, applied: [], missed: list.map(edit => edit.target ?? ''), warning: 'DOCX 缺少 word/document.xml' }

  let xml = part.toString('utf8')
  const touched = new Set(['word/document.xml'])

  for (const edit of list) {
    const target = String(edit?.target ?? '').trim()
    const action = String(edit?.action ?? 'set').trim()
    if (target === '') { missed.push('(空目标)'); continue }
    const scan = scanDocumentXml(xml)

    if (action === 'addRow') {
      const table = scan.tables.find(item => item.id === target)
      if (table === undefined) { missed.push(target); continue }
      const result = addTableRow(xml, table, Array.isArray(edit.cells) ? edit.cells.map(String) : [])
      if (!result.ok) { missed.push(target); continue }
      xml = result.xml
      applied.push({ target, action })
      continue
    }

    if (action === 'insertAfter' && /^p\d+$/.test(target)) {
      const span = scan.paragraphs.find(item => item.id === target)
      if (span === undefined) { missed.push(target); continue }
      // Insert after the paragraph this target inserted last, so several
      // paragraphs keep the order the model wrote them in.
      const anchorId = anchors.get(target)
      const anchorSpan = anchorId === undefined ? null : scan.paragraphs.find(item => item.id === anchorId)
      const result = insertParagraphAfter(xml, span, edit.text ?? '', anchorSpan === null ? span.end : anchorSpan.end)
      xml = result.xml
      const after = scanDocumentXml(xml)
      const inserted = after.paragraphs.find(item => item.start === result.insertedAt)
      if (inserted !== undefined) anchors.set(target, inserted.id)
      applied.push({ target, action })
      continue
    }

    if (/^p\d+$/.test(target)) {
      const span = scan.paragraphs.find(item => item.id === target)
      if (span === undefined) { missed.push(target); continue }
      const result = action === 'append'
        ? appendParagraphText(xml, span, edit.text ?? '')
        : setParagraphText(xml, span, edit.text ?? '')
      xml = result.xml
      applied.push({ target, action })
      continue
    }

    const cellMatch = /^t(\d+)-r(\d+)-c(\d+)$/.exec(target)
    if (cellMatch !== null) {
      const table = scan.tables[Number(cellMatch[1])]
      const row = table?.rows[Number(cellMatch[2])]
      const cell = row?.cells[Number(cellMatch[3])]
      if (cell === undefined) { missed.push(target); continue }
      const result = setCellText(xml, cell, edit.text ?? '')
      xml = result.xml
      applied.push({ target, action })
      continue
    }

    // A table id with a text value means "add one row with those cells" is not
    // implied; treat unknown targets as missed rather than guessing.
    missed.push(target)
  }

  files.set('word/document.xml', Buffer.from(xml, 'utf8'))
  const entries = [...files.entries()].map(([name, data]) => ({ name, data }))
  void touched
  return { buffer: zip(entries), applied, missed }
}
