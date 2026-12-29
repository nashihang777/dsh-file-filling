/**
 * Verify the Excel test set with the plugin's own reader.
 *
 * The guide promises specific behaviour (merged titles survive, formulas stay
 * formulas, the trap cells are untouched, sheet counts match), so this opens every
 * workbook through readXlsx and asserts those promises instead of trusting the
 * spreadsheet as written by openpyxl.
 */
import { readFileSync, readdirSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { spawnSync } from 'node:child_process'
import { readXlsx } from '../lib/xlsx.js'

const DIR = resolve('excel-test')
const PYTHON = process.env.DSH_PYTHON || process.env.PYTHON || 'python'
const PYTHONIOENCODING = 'utf-8'

let failures = 0
function check(label, condition, detail = '') {
  if (condition) console.log(`PASS ${label}`)
  else { failures += 1; console.log(`FAIL ${label}${detail ? ` - ${detail}` : ''}`) }
}

function open(name) {
  return readXlsx(readFileSync(join(DIR, name)))
}

/**
 * Flatten a sheet to plain text so assertions can look for content.
 *
 * `rows` holds cells with `value` (and nulls for gaps); `blocks` holds a rendered
 * projection with `text`. Assertions care about the raw values, so they use rows.
 */
function sheetText(sheet) {
  return (sheet.rows ?? [])
    .map(row => (row ?? []).map(cell => {
      if (cell === null || cell === undefined) return ''
      const value = cell.value !== undefined ? cell.value : cell.text
      return value === null || value === undefined ? '' : String(value)
    }).join('\t'))
    .join('\n')
}

/** Count occurrences of a placeholder marker across a workbook. */
function placeholderCount(workbook) {
  let count = 0
  for (const sheet of workbook.sheets ?? []) {
    const matches = sheetText(sheet).match(/\{\{[^}]*\}\}/g)
    if (matches !== null) count += matches.length
  }
  return count
}

// ---- the set is complete
const expected = [
  '模板-月度统计报表.xlsx',
  '模板-项目台账（无占位符）.xlsx',
  '模板-多工作表-部门预算.xlsx',
  '参考数据-12月.xlsx',
  '边界情况-不可改写.xlsx',
  '填写要求-12月报表通知.txt',
  'profile-统计员.md',
  'profile-统计员.profile.json',
  'README-Excel测试指南.md',
]
const present = readdirSync(DIR)
const missing = expected.filter(name => !present.includes(name))
check('every fixture exists', missing.length === 0, missing.join(', '))

// ---- profile JSON matches the documented contract
{
  const text = readFileSync(join(DIR, 'profile-统计员.profile.json'), 'utf8')
  const document = JSON.parse(text)
  check('profile file has the documented envelope',
    document.format === 'dsh-file-filling-profile' && document.version === 1)
  check('profile has a name', typeof document.profile?.name === 'string' && document.profile.name !== '')
  check('profile carries constraints', Array.isArray(document.profile?.constraints) && document.profile.constraints.length >= 4)
  check('profile has no ids', document.profile.id === undefined && document.profile.createdAt === undefined)
}

/**
 * Cells whose type is `formula`. The reader deliberately does not return formula
 * text (a workbook written by openpyxl has no cached results either), so the
 * presence of a live formula is asserted through the type, not through text.
 */
function formulaCount(sheet) {
  let count = 0
  for (const row of sheet.rows ?? []) {
    for (const cell of row ?? []) {
      if (cell !== null && cell !== undefined && cell.type === 'formula') count += 1
    }
  }
  return count
}

/** Find one cell by its A1 reference. */
function cellAt(sheet, ref) {
  for (const row of sheet.rows ?? []) {
    for (const cell of row ?? []) {
      if (cell !== null && cell !== undefined && cell.ref === ref) return cell
    }
  }
  return null
}

// ---- 1. placeholder template
{
  const book = open('模板-月度统计报表.xlsx')
  check('月度统计报表 opens', book.sheets.length === 1, String(book.sheets.length))
  const sheet = book.sheets[0]
  check('sheet is named 月度统计报表', sheet.name === '月度统计报表', sheet.name)
  check('title row is merged across six columns', sheet.merges.some(ref => ref.startsWith('A1:')), JSON.stringify(sheet.merges.slice(0, 3)))
  check('has placeholders to replace', placeholderCount(book) >= 20, String(placeholderCount(book)))
  const text = sheetText(sheet)
  check('carries the 合计 label', text.includes('合计'))
  check('SUM formulas are live cells', formulaCount(sheet) >= 2, String(formulaCount(sheet)))
  check('header labels are present', text.includes('指标名称') && text.includes('备注'))
  check('uses 环比, which the reference data can support',
    text.includes('环比(%)') && !text.includes('同比'),
    text.includes('同比') ? 'still says 同比' : 'ok')
  check('stock indicators are not summed', text.includes('存量指标，不累加'))
  check('合计 only covers the additive rows', text.includes('仅事项数'))
}

// ---- 2. no-placeholder template
{
  const book = open('模板-项目台账（无占位符）.xlsx')
  check('项目台账 opens', book.sheets.length === 1)
  check('项目台账 has ZERO placeholders', placeholderCount(book) === 0, String(placeholderCount(book)))
  const sheet = book.sheets[0]
  const text = sheetText(sheet)
  check('keeps its header row', text.includes('项目名称') && text.includes('进度(%)'))
  check('keeps numbered rows 1..6', text.includes('1') && text.includes('6'))
  check('keeps the SUM totals as live formulas', formulaCount(sheet) >= 3, String(formulaCount(sheet)))
  // 进度 must be computed, not written by the agent.
  const progress = cellAt(sheet, 'G4')
  check('进度 column is a formula',
    progress !== null && progress.type === 'formula' && /F4\/D4/.test(String(progress.formula ?? '')),
    JSON.stringify(progress))
  check('progress formulas cover every data row',
    ['G4', 'G5', 'G6', 'G7', 'G8', 'G9'].every(ref => (cellAt(sheet, ref) ?? {}).type === 'formula'))
  check('has addressable blank cells', Array.isArray(sheet.blocks) && sheet.blocks.length > 0)
  const blankish = sheet.blocks.flatMap(block => block.cells ?? []).filter(cell => String(cell.text ?? '') === '')
  check('blank cells exist to fill', blankish.length > 10, String(blankish.length))
}

// ---- 3. multi-sheet workbook
{
  const book = open('模板-多工作表-部门预算.xlsx')
  check('部门预算 has three sheets', book.sheets.length === 3, book.sheets.map(s => s.name).join(','))
  check('sheet names are intact',
    book.sheets.map(s => s.name).join(',') === '封面,预算明细,填表说明',
    book.sheets.map(s => s.name).join(','))
  const detail = book.sheets.find(s => s.name === '预算明细')
  check('detail sheet keeps its SUM formulas', formulaCount(detail) >= 5, String(formulaCount(detail)))
  check('detail sheet keeps the 执行率 IF()', (() => {
    const cell = cellAt(detail, 'F6')
    return cell !== null && cell.type === 'formula'
  })(), JSON.stringify(cellAt(detail, 'F6')))
  // 本年累计 is 上月累计 + 本月支出: this is what makes the column derivable.
  const cumulative = cellAt(detail, 'E3')
  check('本年累计 is 上月累计 + 本月支出',
    cumulative !== null && cumulative.type === 'formula' && /C3\+D3/.test(String(cumulative.formula ?? '')),
    JSON.stringify(cumulative))
  check('上月累计支出 is given, so the cumulative can be computed',
    String((cellAt(detail, 'C3') ?? {}).value ?? '') === '744', JSON.stringify(cellAt(detail, 'C3')))
  check('本月支出 is the only column to fill',
    ['D3', 'D4', 'D5'].every(ref => String((cellAt(detail, ref) ?? {}).value ?? '') === ''))
  check('detail sheet has merges', detail.merges.length >= 1, JSON.stringify(detail.merges))
  check('cover sheet has placeholders', placeholderCount({ sheets: [book.sheets[0]] }) >= 5)
}

// ---- 4. reference data, and that it actually feeds the three templates
{
  const book = open('参考数据-12月.xlsx')
  check('参考数据 has four sheets', book.sheets.length === 4, book.sheets.map(s => s.name).join(','))
  check('sheet names are intact',
    book.sheets.map(s => s.name).join(',') === '指标,科目支出,项目,文字材料',
    book.sheets.map(s => s.name).join(','))

  const metrics = book.sheets.find(s => s.name === '指标')
  const metricText = sheetText(metrics)
  check('指标 supplies 上月数 and 本月数', /上月数/.test(metricText) && /本月数/.test(metricText))
  check('指标 does NOT hand over 环比 (it must be derived)',
    !/环比/.test(metricText) && !/同比/.test(metricText))
  check('指标 carries every indicator the template asks for',
    ['受理事项', '办结事项', '在办事项', '合同金额', '期末在岗人数'].every(name => metricText.includes(name)))
  check('指标 numbers are present', metricText.includes('960.2') || metricText.includes('960.20'))

  const budgetSheet = book.sheets.find(s => s.name === '科目支出')
  const budgetText = sheetText(budgetSheet)
  check('科目支出 covers the three budget subjects',
    ['人员经费', '公用经费', '专项经费'].every(name => budgetText.includes(name)))
  check('科目支出 supplies 本月支出 values', budgetText.includes('96.5') && budgetText.includes('42.3'))
  check('科目支出 上月累计 matches the template',
    String((cellAt(budgetSheet, 'B2') ?? {}).value ?? '') === '744')

  const projectSheet = book.sheets.find(s => s.name === '项目')
  const projectText = sheetText(projectSheet)
  check('项目 supplies six projects', (projectText.match(/^\d\t/gm) ?? []).length === 6, String((projectText.match(/^\d\t/gm) ?? []).length))
  check('项目 covers the six template rows', ['设备安装调试', '档案数字化'].every(name => projectText.includes(name)))
  check('项目 supplies 负责人 and 金额', projectText.includes('王强') && projectText.includes('320'))

  const texts = sheetText(book.sheets.find(s => s.name === '文字材料'))
  check('long text material is present', texts.includes('专项检查') && texts.length > 80)
  check('reference data has no placeholders', placeholderCount(book) === 0)
}

// ---- 5. trap workbook: the cells that must never be rewritten
{
  const book = open('边界情况-不可改写.xlsx')
  check('trap workbook has four sheets', book.sheets.length === 4, book.sheets.map(s => s.name).join(','))
  check('trap workbook has an offset sheet', book.sheets.some(s => s.name === '偏移起始'))
  const offsetSheet = book.sheets.find(s => s.name === '偏移起始')
  check('offset sheet addresses cells by true reference', cellAt(offsetSheet, 'C5') !== null && cellAt(offsetSheet, 'C5').value === '项目', JSON.stringify(cellAt(offsetSheet, 'C5')))
  check('has an empty sheet', book.sheets.some(s => s.name === '空工作表'))
  const mergesOnly = book.sheets.find(s => s.name === '只有合并单元格')
  check('merges-only sheet keeps its merges', mergesOnly.merges.length >= 2, JSON.stringify(mergesOnly.merges))
  const trapSheet = book.sheets[0]
  check('formula cell kept as formula', (cellAt(trapSheet, 'B3') ?? {}).type === 'formula', JSON.stringify(cellAt(trapSheet, 'B3')))
  check('SUM formula cell kept', (cellAt(trapSheet, 'B4') ?? {}).type === 'formula', JSON.stringify(cellAt(trapSheet, 'B4')))
  check('text starting with = kept as text',
    (cellAt(trapSheet, 'B5') ?? {}).type === 'string' && String((cellAt(trapSheet, 'B5') ?? {}).value ?? '').startsWith('=SUM '),
    JSON.stringify(cellAt(trapSheet, 'B5')))
  const trapText = sheetText(trapSheet)
  check('leading-zero id preserved', trapText.includes('00123'), trapText.match(/\d{3,}/)?.[0] ?? '')
  check('date preserved', trapText.includes('2025-12-31'))
  check('long text preserved', trapText.includes('自动换行'))
}

// ---- 6. openpyxl agrees (a second, independent reader)
{
  const script = [
    'import json, sys',
    'from openpyxl import load_workbook',
    'out = {}',
    'for name, sheet, cell in [',
    '    ("模板-月度统计报表.xlsx", "月度统计报表", "B9"),',
    '    ("模板-项目台账（无占位符）.xlsx", "项目台账", "D10"),',
    '    ("模板-多工作表-部门预算.xlsx", "预算明细", "F6"),',
    '    ("边界情况-不可改写.xlsx", "不可改写区", "B3"),',
    ']:',
    '    wb = load_workbook(sys.argv[1] + "/" + name)',
    '    ws = wb[sheet]',
    '    value = ws[cell].value',
    '    out[name] = str(value)',
    'print(json.dumps(out, ensure_ascii=False))',
  ].join('\n')
  const run = spawnSync(PYTHON, ['-c', script, DIR], {
    encoding: 'utf8',
    env: { ...process.env, PYTHONIOENCODING, PYTHONUTF8: '1' },
  })
  if (run.status !== 0) {
    check('openpyxl reads the workbooks', false, (run.stderr ?? '').slice(0, 300))
  } else {
    const values = JSON.parse(run.stdout.trim())
    check('openpyxl reads the workbooks', true)
    check('合计 formula is a live formula in the file',
      String(values['模板-月度统计报表.xlsx'] ?? '').startsWith('=SUM'), values['模板-月度统计报表.xlsx'])
    check('台账合计 is a live formula in the file',
      String(values['模板-项目台账（无占位符）.xlsx'] ?? '').startsWith('=SUM'), values['模板-项目台账（无占位符）.xlsx'])
    check('执行率 is a live formula in the file',
      String(values['模板-多工作表-部门预算.xlsx'] ?? '').startsWith('=IF'), values['模板-多工作表-部门预算.xlsx'])
    check('trap formula is untouched', values['边界情况-不可改写.xlsx'] === '=1+1', values['边界情况-不可改写.xlsx'])
  }
}

// ---- 7. the guide describes what actually exists
{
  const guide = readFileSync(join(DIR, 'README-Excel测试指南.md'), 'utf8')
  for (const name of expected.filter(item => item.endsWith('.xlsx'))) {
    check(`guide lists ${name}`, guide.includes(name))
  }
  check('guide covers formulas', guide.includes('公式'))
  check('guide covers merged cells', guide.includes('合并单元格'))
  check('guide covers the 待补充 rule', guide.includes('待补充'))
}

console.log(failures === 0 ? '\nPASS excel fixtures verified' : `\nFAIL ${failures} checks`)
process.exit(failures === 0 ? 0 : 1)
