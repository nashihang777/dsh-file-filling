/**
 * Smoke test for lib/docx-edit.js: the edit engine that lets the agent fill a
 * template that has no placeholders (blank cells, "label：" paragraphs, empty
 * paragraphs) without replacing the document.
 */
import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { spawnSync } from 'node:child_process'
import { buildDocx, readDocx } from '../lib/docx.js'
import { applyDocxEdits, scanDocumentXml } from '../lib/docx-edit.js'
import { unzip } from '../lib/zip.js'

const OUT = resolve('dev/out/docx-edit')
rmSync(OUT, { recursive: true, force: true })
mkdirSync(OUT, { recursive: true })
const PYTHON = process.env.DSH_PYTHON || process.env.PYTHON || 'python'

let failures = 0
function check(label, condition, detail = '') {
  if (condition) console.log(`PASS ${label}`)
  else { failures += 1; console.log(`FAIL ${label}${detail ? ` - ${detail}` : ''}`) }
}

// An unmarked form: labels with nothing after them, an empty paragraph and a
// table whose data rows are blank — exactly what an office actually sends.
const form = buildDocx({
  title: '部门工作月报',
  blocks: [
    { type: 'p', text: '填报单位：' },
    { type: 'p', text: '填报人：' },
    { type: 'p', text: '' },
    { type: 'p', text: '一、本月工作总体情况' },
    { type: 'p', text: '' },
    { type: 'p', text: '二、主要工作进展' },
    {
      type: 'table',
      header: ['序号', '重点工作', '本月进展'],
      rows: [['', '', ''], ['', '', '']],
    },
    { type: 'p', text: '三、存在问题' },
    { type: 'p', text: '' },
  ],
})
const formPath = join(OUT, 'unmarked-form.docx')
writeFileSync(formPath, form)

const parsed = readDocx(form)
check('form has no placeholders', (parsed.text.match(/\{\{/g) ?? []).length === 0)
check('form keeps its labels', parsed.text.includes('填报单位：') && parsed.text.includes('一、本月工作总体情况'))
const tableBlock = parsed.blocks.find(block => block.type === 'table')
check('form has a table with a header', tableBlock !== undefined && tableBlock.header === true)
check('data rows are blank', tableBlock.rows[1].every(cell => cell.text === ''))

// ---- the scanner must agree with readDocx's ids
const xml = unzip(form).get('word/document.xml').toString('utf8')
const scan = scanDocumentXml(xml)
check('scan found body paragraphs', scan.paragraphs.length === parsed.blocks.filter(block => block.type !== 'table').length, `${scan.paragraphs.length}`)
check('paragraph ids are pN in order', scan.paragraphs.every((paragraph, index) => paragraph.id === `p${index}`))
check('scan found the table', scan.tables.length === 1 && scan.tables[0].id === 't0')
check('table has three rows', scan.tables[0].rows.length === 3)
check('first row has three cells', scan.tables[0].rows[0].cells.length === 3)
check('cell ids match readDocx', scan.tables[0].rows[2].cells[1].id === tableBlock.rows[2][1].id, `${scan.tables[0].rows[2].cells[1].id} vs ${tableBlock.rows[2][1].id}`)

// ---- apply edits
// Use the ids the reader exposes (the title is p0), exactly as the model sees them.
const paragraphIds = parsed.blocks.filter(block => block.type !== 'table').map(block => block.id)
const idOf = (fragment) => {
  const block = parsed.blocks.find(item => item.type !== 'table' && String(item.text ?? '').includes(fragment))
  return block === undefined ? null : block.id
}
const emptyIds = parsed.blocks
  .filter(block => block.type === 'p' && String(block.text ?? '').trim() === '')
  .map(block => block.id)
check('empty paragraphs are addressable', emptyIds.length === 3, emptyIds.join(','))
const unitId = idOf('填报单位：')
const nameId = idOf('填报人：')
const overviewHeading = idOf('一、本月工作总体情况')
const progressHeading = idOf('二、主要工作进展')
const problemHeading = idOf('三、存在问题')
check('labels found by text', unitId !== null && nameId !== null)
check('section headings found by text', overviewHeading !== null && progressHeading !== null && problemHeading !== null)

const edits = [
  { target: unitId, action: 'append', text: '示例单位综合处' },
  { target: nameId, action: 'append', text: '张三' },
  { target: emptyIds[0], action: 'set', text: '本月共完成事项 128 项，办结 79 项。' },
  { target: emptyIds[1], action: 'set', text: '完成设备安装调试；配合专项检查，12 项问题全部闭环。' },
  { target: tableBlock.rows[1][0].id, action: 'set', text: '1' },
  { target: tableBlock.rows[1][1].id, action: 'set', text: '设备安装调试' },
  { target: tableBlock.rows[1][2].id, action: 'set', text: '已完成' },
  { target: tableBlock.rows[2][0].id, action: 'set', text: '2' },
  { target: tableBlock.rows[2][1].id, action: 'set', text: '专项检查整改' },
  { target: tableBlock.rows[2][2].id, action: 'set', text: '已完成' },
  { target: emptyIds[2], action: 'set', text: '部分项目进度滞后，主要原因是外部审批用时超出预期。' },
  { target: 't0', action: 'addRow', cells: ['3', '业务培训', '开展 2 期'] },
  { target: 'p99', action: 'set', text: '不存在的位置' },
]

// A form like this often has one blank line where three paragraphs are needed.
edits.push({ target: problemHeading, action: 'insertAfter', text: '第一条问题：审批用时超出预期。' })
edits.push({ target: problemHeading, action: 'insertAfter', text: '第二条问题：个别岗位人员未到位。' })

const result = applyDocxEdits(form, edits)
check('applied every real edit', result.applied.length === edits.length - 1, String(result.applied.length))
check('missed the bogus target', result.missed.length === 1 && result.missed[0] === 'p99')

const filled = readDocx(result.buffer)
check('filled unit appended to its label', filled.text.includes('填报单位：示例单位综合处'))
check('filled name appended to its label', filled.text.includes('填报人：张三'))
check('body paragraph replaced', filled.text.includes('本月共完成事项 128 项'))
check('second body paragraph replaced', filled.text.includes('12 项问题全部闭环'))
check('problem paragraph replaced', filled.text.includes('外部审批用时超出预期'))

const filledTable = filled.blocks.find(block => block.type === 'table')
check('table kept its header', filledTable.header === true && filledTable.rows[0].map(cell => cell.text).join('|') === '序号|重点工作|本月进展')
check('first data row filled', filledTable.rows[1].map(cell => cell.text).join('|') === '1|设备安装调试|已完成')
check('second data row filled', filledTable.rows[2].map(cell => cell.text).join('|') === '2|专项检查整改|已完成')
check('third row added', filledTable.rows.length === 4, String(filledTable.rows.length))
check('added row carries its cells', filledTable.rows[3].map(cell => cell.text).join('|') === '3|业务培训|开展 2 期')

// ---- the untouched parts of the document must be byte-identical
// Every original block must survive in order; insertAfter only adds between them.
const filledIds = filled.blocks.map(block => block.id)
const originalIds = parsed.blocks.map(block => block.id)
let cursor = 0
let preserved = true
for (const id of originalIds) {
  const found = filledIds.indexOf(id, cursor)
  if (found < 0) { preserved = false; break }
  cursor = found + 1
}
check('原blocks都按顺序保留'.replace('原blocks', 'original blocks'), preserved, `${originalIds.join(',')} vs ${filledIds.join(',')}`)
check('headings untouched', filled.text.includes('一、本月工作总体情况') && filled.text.includes('二、主要工作进展') && filled.text.includes('三、存在问题'))

// ---- Word compatibility of the edited file
const filledPath = join(OUT, 'unmarked-form-filled.docx')
writeFileSync(filledPath, result.buffer)
const python = spawnSync(PYTHON, ['-c', `
import sys, json, docx
d = docx.Document(sys.argv[1])
print(json.dumps({
  'paragraphs': [p.text for p in d.paragraphs if p.text.strip()],
  'rows': [[c.text for c in r.cells] for r in d.tables[0].rows],
}, ensure_ascii=False))
`, filledPath], { encoding: 'utf8', env: { ...process.env, PYTHONIOENCODING: 'utf-8', PYTHONUTF8: '1' } })
if (python.status !== 0) {
  check('python-docx opens the edited file', false, python.stderr ?? '')
} else {
  const info = JSON.parse(python.stdout.trim())
  const insertedLines = filled.blocks.filter(block => block.type === 'p' && String(block.text).includes('第一条问题'))
check('insertAfter adds a paragraph', insertedLines.length === 1)
{
  // Both insertions went after the same heading; they must keep the model's order.
  const a = filled.text.indexOf('第一条问题')
  const b = filled.text.indexOf('第二条问题')
  const heading = filled.text.indexOf('三、存在问题')
  check('inserted paragraphs keep the section order', heading < a && a < b, JSON.stringify({ heading, a, b }))
}
check('inserted paragraph after a heading is not a heading',
  filled.blocks.find(block => String(block.text).includes('第一条问题'))?.type === 'p')
check('python-docx opens the edited file', info.paragraphs.length > 0)
  check('python-docx sees the appended label text', info.paragraphs.some(text => text === '填报单位：示例单位综合处'))
  check('python-docx sees four table rows', info.rows.length === 4, JSON.stringify(info.rows))
  check('python-docx sees the added row', info.rows[3].join('|') === '3|业务培训|开展 2 期')
}

// ---- edge cases
const emptyEdits = applyDocxEdits(form, [])
check('no edits is a no-op', emptyEdits.applied.length === 0 && emptyEdits.missed.length === 0)
const cleared = applyDocxEdits(form, [{ target: overviewHeading, action: 'set', text: '' }])
check('clearing a paragraph works', readDocx(cleared.buffer).text.includes('一、本月工作总体情况') === false)
const newline = applyDocxEdits(form, [{ target: emptyIds[0], action: 'set', text: '第一行\n第二行' }])
check('newline becomes a line break', readDocx(newline.buffer).text.includes('第一行\n第二行'))
const special = applyDocxEdits(form, [{ target: emptyIds[0], action: 'set', text: 'A & B <tag> "q" 中文' }])
check('xml special characters are escaped', readDocx(special.buffer).text.includes('A & B <tag> "q" 中文'))
check('damaged input does not throw', (() => {
  try {
    const bad = applyDocxEdits(Buffer.from('not a docx'), [{ target: 'p0', action: 'set', text: 'x' }])
    return typeof bad.warning === 'string' || bad.applied.length === 0
  } catch {
    return false
  }
})())

console.log(failures === 0 ? '\nPASS docx edit smoke complete' : `\nFAIL ${failures} checks`)
process.exit(failures === 0 ? 0 : 1)
