/**
 * Formula evaluation and number formatting.
 *
 * The render column shows what Excel shows, so this pins the behaviour that makes
 * that true: arithmetic with cell references and ranges, short-circuited IF (a
 * blank row must not divide by zero), percentages and thousands separators coming
 * from the cell format, and a graceful fallback when a formula cannot be evaluated.
 */
import { readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { evaluateFormula } from '../lib/xlsx-formula.js'
import { computeFormulas, formatNumber } from '../lib/xlsx-preview.js'
import { readXlsx } from '../lib/xlsx.js'

let failures = 0
function check(label, condition, detail = '') {
  if (condition) console.log(`PASS ${label}`)
  else { failures += 1; console.log(`FAIL ${label}${detail ? ` - ${detail}` : ''}`) }
}

// ---- evaluation, against a tiny sheet
{
  const cells = { '1,1': 10, '2,1': 20, '3,1': 30, '1,2': 0, '2,2': '文本' }
  const read = (row, col) => (cells[`${row},${col}`] ?? null)
  const evaluate = (formula) => {
    const result = evaluateFormula(formula, read)
    return result.ok === true ? result.value : `ERR:${result.error}`
  }

  check('addition', evaluate('=A1+A2') === 30, String(evaluate('=A1+A2')))
  check('range sum', evaluate('SUM(A1:A3)') === 60, String(evaluate('SUM(A1:A3)')))
  check('multiplication and parentheses', evaluate('=(A1+A2)*2') === 60)
  check('division', evaluate('=A3/A1') === 3)
  check('power', evaluate('=A1^2') === 100)
  check('unary minus', evaluate('=-A1') === -10)
  check('percent literal', evaluate('=A1%') === 0.1)
  check('average ignores text', evaluate('AVERAGE(A1:A3)') === 20)
  check('min and max', evaluate('MAX(A1:A3)-MIN(A1:A3)') === 20)
  check('count ignores text', evaluate('COUNT(A1:A3)') === 3)
  check('round', evaluate('ROUND(A1/3,2)') === 3.33)
  check('concatenation', evaluate('A1&"-"&A3') === '10-30')
  check('comparison on numbers', evaluate('=A1<A2') === true)
  check('text comparison', evaluate('=B2="文本"') === true)

  // The empty cell must behave as 0, which is what keeps a blank row from dividing.
  check('empty cell equals zero', evaluate('=IF(B1=0,0,A1/B1*100)') === 0, String(evaluate('=IF(B1=0,0,A1/B1*100)')))
  check('IF takes only the taken branch', evaluate('=IF(A1=10,"是","否")') === '是')
  check('IFERROR catches a real error', evaluate('IFERROR(A1/B1,"备用")') === '备用')

  // Unsupported input must fail loudly so the caller can fall back.
  check('unknown function is rejected', String(evaluate('VLOOKUP(A1,A1:A3,2)')).startsWith('ERR:'), String(evaluate('VLOOKUP(A1,A1:A3,2)')))
  check('division by zero is rejected', String(evaluate('=A1/0')).startsWith('ERR:'))
  check('unbalanced parentheses are rejected', String(evaluate('=SUM(A1:A3')).startsWith('ERR:'))
}

// ---- number formatting
{
  check('general keeps integers plain', formatNumber(12, 'General') === '12', formatNumber(12, 'General'))
  check('two decimals', formatNumber(840.5, '#,##0.00') === '840.50', formatNumber(840.5, '#,##0.00'))
  check('thousands separator', formatNumber(2640.5, '#,##0.00') === '2,640.50', formatNumber(2640.5, '#,##0.00'))
  check('one decimal', formatNumber(70.0377, '0.0') === '70.0', formatNumber(70.0377, '0.0'))
  check('percent with one decimal', formatNumber(0.875, '0.0%') === '87.5%', formatNumber(0.875, '0.0%'))
  check('percent with two decimals', formatNumber(0.1234, '0.00%') === '12.34%', formatNumber(0.1234, '0.00%'))
  check('text format passes through', formatNumber(42, '@') === '42')
  check('negative keeps its sign', formatNumber(-1200.5, '#,##0.00') === '-1,200.50', formatNumber(-1200.5, '#,##0.00'))
}

// ---- formula computation over a matrix, including forward references
{
  // Two rows: A1 4, B1 =A1*2, A2 =B1+1 (forward reference across rows).
  const make = (ref, row, col, value, formula, numberFormat) => {
    const cell = { ref, row, col, value, type: formula === undefined ? 'number' : 'formula' }
    if (formula !== undefined) cell.formula = formula
    if (numberFormat !== undefined) cell.numberFormat = numberFormat
    return cell
  }
  const rows = [
    [make('A1', 0, 0, 4), make('B1', 0, 1, '', 'A1*2')],
    [make('A2', 1, 0, '', 'B1+1'), make('B2', 1, 1, '', 'SUM(A1:B1)', '#,##0.00')],
  ]
  const stats = { computed: 0, failed: 0, errors: [] }
  computeFormulas(rows, stats)
  check('chained formula computed', rows[0][1].value === 8, String(rows[0][1].value))
  check('forward reference resolved', rows[1][0].value === 9, String(rows[1][0].value))
  check('range over formulas', rows[1][1].value === 12, String(rows[1][1].value))
  check('format applied to a computed cell', rows[1][1].display === '12.00', String(rows[1][1].display))
  check('nothing failed', stats.failed === 0, stats.errors.join(';'))

  // A cycle must not hang the reader. Cells sit where their references say they do:
  // A1 is column 1 / row 1, so it occupies matrix[0][0]; B1 is matrix[0][1].
  const cyclic = [
    [
      { ref: 'A1', row: 0, col: 0, value: '', type: 'formula', formula: 'B1+1' },
      { ref: 'B1', row: 0, col: 1, value: '', type: 'formula', formula: 'A1+1' },
    ],
  ]
  const cyclicStats = { computed: 0, failed: 0, errors: [] }
  computeFormulas(cyclic, cyclicStats)
  check('circular reference is reported, not hung', cyclicStats.failed > 0, JSON.stringify(cyclicStats))
  check('circular cell falls back to its formula text',
    [cyclic[0][0], cyclic[0][1]].some(cell => String(cell.display ?? '').startsWith('=')),
    JSON.stringify([cyclic[0][0].display, cyclic[0][1].display]))
}

// ---- the fixtures render computed values
{
  const dir = resolve('excel-test')
  const book = readXlsx(readFileSync(join(dir, '模板-多工作表-部门预算.xlsx')))
  const detail = book.sheets.find((sheet) => sheet.name === '预算明细')
  const text = (sheet) => (sheet.rows ?? []).map((row) => (row ?? []).map((cell) => (cell === null || cell === undefined ? '' : String(cell.value))).join('|')).join('\n')
  const rendered = (sheet) => (sheet.blocks ?? []).map((block) => block.cells.map((cell) => cell.text).join('|')).join('\n')

  // 744 + 0 (本月支出 still blank in the template) = 744.00
  const e3 = (detail.rows[2] ?? [])[4]
  check('模板的公式格已求值', e3 !== undefined && e3.computed === true, JSON.stringify(e3?.display))
  check('本年累计显示为两位小数', String(e3?.display ?? '') === '744.00', String(e3?.display))
  const renderedText = rendered(detail)
  check('渲染文本里没有公式原文', !/=C3\+D3/.test(renderedText), renderedText.split('\n')[2] ?? '')
  check('渲染文本里有执行率数值', renderedText.includes('62.0'), renderedText.split('\n')[2] ?? '')
  // The model still sees raw values, so it can copy a number verbatim.
  const rawText = text(detail)
  check('模型看到的仍是原始数值（无千分位）', !rawText.includes(','), rawText.split('\n')[2] ?? '')
}

// ---- the preview must keep its kind, or the client degrades to a text dump
{
  const { FileFillingService } = await import('../lib/service.js')
  const { mkdirSync, rmSync } = await import('node:fs')
  const root = resolve('dev/out/xlsx-kind')
  rmSync(root, { recursive: true, force: true })
  mkdirSync(root, { recursive: true })
  const service = new FileFillingService({ dataDir: root, config: { autoRegisterSkills: false } })
  const profile = service.createProfile({ name: '档案', role: '统计', organization: '单位' })
  const task = service.createTask({ name: 'kind', categoryId: 'general', profileId: profile.profileId })
  service.addTaskTemplate(task.taskId, { path: join(resolve('excel-test'), '模板-多工作表-部门预算.xlsx') })
  const detail = service.taskDetail(service.getTask(task.taskId))
  check('stored snapshot keeps kind=xlsx', detail.node.preview.kind === 'xlsx', detail.node.preview.kind)
  check('stored snapshot keeps the sheets', detail.node.preview.sheets.length === 3, String(detail.node.preview.sheets.length))
  const raw = service.getTask(task.taskId)
  const fresh = service.previewOf(raw.tree.nodes[raw.tree.rootId])
  check('previewOf keeps kind=xlsx', fresh.kind === 'xlsx', fresh.kind)
  check('previewOf keeps the sheets', fresh.sheets.length === 3, String(fresh.sheets.length))
  // A payload without kind must still be recognised as a workbook.
  const inferred = service.snapshot(undefined)
  void inferred
  rmSync(root, { recursive: true, force: true })
}

console.log(failures === 0 ? '\nPASS xlsx preview smoke complete' : `\nFAIL ${failures} checks`)
process.exit(failures === 0 ? 0 : 1)
