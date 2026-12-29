/**
 * Formula evaluation and number formatting for the preview.
 *
 * Excel shows a formula cell as its computed value; a preview that shows the
 * formula text looks wrong next to the same file opened in Excel. Workbooks written
 * by openpyxl or by this plugin's own filler carry no cached results, so the reader
 * has to compute them, and then format them the way the cell's number format asks
 * (a 执行率 of 70.0377 should read 70.0, not 70.0377358490566).
 */
import { evaluateFormula } from './xlsx-formula.js'

/** Built-in number formats by id, for the ids office files actually use. */
export const BUILTIN_FORMATS = {
  0: 'General',
  1: '0',
  2: '0.00',
  3: '#,##0',
  4: '#,##0.00',
  9: '0%',
  10: '0.00%',
  11: '0.00E+00',
  12: '# ?/?',
  13: '# ??/??',
  14: 'yyyy-mm-dd',
  15: 'd-mmm-yy',
  16: 'd-mmm',
  17: 'mmm-yy',
  18: 'h:mm AM/PM',
  19: 'h:mm:ss AM/PM',
  20: 'h:mm',
  21: 'h:mm:ss',
  22: 'yyyy-mm-dd h:mm',
  37: '#,##0 ;(#,##0)',
  38: '#,##0 ;[Red](#,##0)',
  39: '#,##0.00;(#,##0.00)',
  40: '#,##0.00;[Red](#,##0.00)',
  49: '@',
}

const MAX_PASSES = 6

/**
 * Format one computed value the way its cell format asks.
 * Only the shapes that appear in reports are handled; anything else falls back to
 * the plain value, which is still better than the formula text.
 */
export function formatNumber(value, formatCode) {
  if (value === null || value === undefined) return ''
  if (typeof value === 'boolean') return value ? 'TRUE' : 'FALSE'
  if (typeof value !== 'number' || !Number.isFinite(value)) return String(value)

  const format = String(formatCode ?? 'General')
  if (format === '' || format === 'General' || format === '@') {
    return trimNumber(value)
  }
  // Dates and times are stored as serial numbers; showing a serial would be worse
  // than showing nothing useful, so leave them to the raw-value path.
  if (/[ymdhs]/i.test(format.replace(/"[^"]*"/g, ''))) return trimNumber(value)

  const percent = format.includes('%')
  const scaled = percent ? value * 100 : value

  // Decimal places come from the digits after the decimal point in the code.
  const decimalsMatch = /\.([0#]+)/.exec(format)
  const decimals = decimalsMatch === null ? 0 : decimalsMatch[1].length
  const grouped = format.includes(',')
  const negativeParen = /\(/.test(format) && /\)/.test(format)
  const isNegative = scaled < 0
  const magnitude = Math.abs(scaled)

  let text = magnitude.toFixed(decimals)
  if (grouped) {
    const [whole, fraction] = text.split('.')
    const withSeparators = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',')
    text = fraction === undefined ? withSeparators : `${withSeparators}.${fraction}`
  }
  if (percent) text += '%'
  if (isNegative) text = negativeParen ? `(${text})` : `-${text}`
  return text
}

/** Drop the trailing zeros a bare calculation would otherwise show. */
function trimNumber(value) {
  if (Number.isInteger(value)) return String(value)
  const text = String(Number(value.toFixed(10)))
  return text
}

/**
 * Compute every formula cell that has no cached value, and give it a display string.
 *
 * The matrix is indexed from its own top-left corner, which is not necessarily A1,
 * so the offset is recovered from the first cell's own reference rather than trusted
 * from the caller. Getting this wrong shifts every lookup by a row or a column, and
 * a SUM over a range then reads the total's own cell and reports a circular
 * reference.
 *
 * @param {Array} rows        the sheet matrix (cells or null)
 * @param {object} stats      collects counts so callers can report what happened
 */
export function computeFormulas(rows, stats = { computed: 0, failed: 0, errors: [] }) {
  // Recover the matrix offset from the first cell that declares its reference.
  let offsetRow = 1
  let offsetCol = 1
  outer: for (let r = 0; r < rows.length; r += 1) {
    const line = rows[r]
    if (!Array.isArray(line)) continue
    for (let c = 0; c < line.length; c += 1) {
      const cell = line[c]
      if (cell === null || cell === undefined || typeof cell.ref !== 'string') continue
      const match = /^([A-Z]+)(\d+)$/.exec(cell.ref)
      if (match === null) continue
      let column = 0
      for (const char of match[1]) column = column * 26 + (char.charCodeAt(0) - 64)
      offsetRow = Number(match[2]) - r
      offsetCol = column - c
      break outer
    }
  }

  const at = (row, col) => {
    const r = row - offsetRow
    const c = col - offsetCol
    if (r < 0 || c < 0) return null
    const line = rows[r]
    if (!Array.isArray(line)) return null
    return line[c] ?? null
  }

  // Cells currently being evaluated, so a self-referencing formula fails instead of
  // recursing forever. Every cell on the stack when a cycle is found is poisoned:
  // otherwise a cycle would settle into a stable but wrong pair of numbers.
  const evaluating = new Set()
  const poisoned = new Set()

  const valueOf = (cell) => {
    if (cell === null) return null
    if (cell.value !== '' && cell.value !== null && cell.value !== undefined) return cell.value
    if (typeof cell.formula !== 'string' || cell.formula === '') return cell.value ?? ''
    return evaluateCell(cell)
  }

  function evaluateCell(cell) {
    const key = `${cell.row}:${cell.col}`
    if (evaluating.has(key)) {
      for (const member of evaluating) poisoned.add(member)
      throw new Error('循环引用')
    }
    evaluating.add(key)
    try {
      const result = evaluateFormula(cell.formula, (row, col) => {
        const target = at(row, col)
        return target === null ? null : valueOf(target)
      })
      if (result.ok !== true) {
        stats.failed += 1
        if (stats.errors.length < 5) stats.errors.push(`${cell.ref}: ${result.error}`)
        return null
      }
      stats.computed += 1
      return result.value
    } finally {
      evaluating.delete(key)
    }
  }

  // Walk in a few passes: a formula may reference a formula that appears later in
  // the matrix, and one pass would leave those referencing a still-empty cell.
  for (let pass = 0; pass < MAX_PASSES; pass += 1) {
    let progressed = false
    for (const line of rows) {
      if (!Array.isArray(line)) continue
      for (const cell of line) {
        if (cell === null || cell === undefined) continue
        if (typeof cell.formula !== 'string' || cell.formula === '') continue
        if (cell.computed === true) continue
        const key = `${cell.row}:${cell.col}`
        if (poisoned.has(key)) {
          // Part of a circular reference: show the formula rather than a number that
          // a spreadsheet would not agree with.
          cell.value = ''
          cell.computed = true
          cell.display = `=${cell.formula}`
          progressed = true
          continue
        }
        if (cell.value !== '' && cell.value !== null && cell.value !== undefined) {
          // Excel already cached the result; use it and only add the display form.
          cell.computed = true
          cell.display = formatNumber(cell.value, cell.numberFormat)
          progressed = true
          continue
        }
        let value
        try {
          value = evaluateCell(cell)
        } catch (error) {
          stats.failed += 1
          if (stats.errors.length < 5) stats.errors.push(`${cell.ref}: ${error?.message ?? error}`)
          cell.computed = true
          cell.display = `=${cell.formula}`
          progressed = true
          continue
        }
        if (value === null) {
          // Unsupported syntax: show the formula, which is at least truthful.
          cell.computed = true
          cell.display = `=${cell.formula}`
          progressed = true
          continue
        }
        if (poisoned.has(key)) {
          cell.value = ''
          cell.computed = true
          cell.display = `=${cell.formula}`
          progressed = true
          continue
        }
        cell.value = value
        cell.computed = true
        cell.display = formatNumber(value, cell.numberFormat)
        progressed = true
      }
    }
    if (!progressed) break
  }

  // Plain numbers deserve the same treatment as computed ones: a cell formatted
  // 0.0% holding 0.875 reads 87.5% in Excel, so it should read 87.5% here. The
  // reader keeps numeric cells as their raw string ("0.875") with type 'number',
  // so the value has to be coerced before it can be formatted.
  for (const line of rows) {
    if (!Array.isArray(line)) continue
    for (const cell of line) {
      if (cell === null || cell === undefined) continue
      if (cell.display !== undefined) continue
      const numeric = typeof cell.value === 'number'
        ? cell.value
        : (cell.type === 'number' ? Number(cell.value) : Number.NaN)
      if (!Number.isFinite(numeric)) continue
      const format = cell.numberFormat
      if (format === undefined || format === '' || format === 'General' || format === '@') continue
      cell.display = formatNumber(numeric, format)
    }
  }

  return stats
}
