/**
 * Smoke test for lib/docx.js.
 *
 * Run from the workspace root:
 *   C:\Users\19134\.dsh\dsh-runtimes\dsh-primary-runtime\dependencies\node\bin\node.exe dev\docx-smoke.mjs
 *
 * It builds a document, reads it back, validates it with python-docx, and
 * exercises the template filler (including a placeholder split across runs).
 * Exits non-zero on the first failed assertion.
 */
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { buildDocx, readDocx, fillDocxTemplate } from '../lib/docx.js'
import { unzip, zip } from '../lib/zip.js'

const HERE = dirname(fileURLToPath(import.meta.url))
const OUT_DIR = join(HERE, 'out')
const DOCX_PATH = join(OUT_DIR, 'docx-smoke.docx')
const PYTHON =
  'C:\\Users\\19134\\.dsh\\dsh-runtimes\\dsh-primary-runtime\\dependencies\\python\\python.exe'

const checks = []
function check(label, fn) {
  fn()
  checks.push(label)
  console.log(`[ok] ${label}`)
}

function findParagraph(blocks, needle) {
  return blocks.find(
    (block) =>
      (block.type === 'p' || block.type === 'heading' || block.type === 'title') &&
      block.text.includes(needle),
  )
}

function buildSmokeDocument() {
  return {
    title: '测试公文标题',
    blocks: [
      { type: 'heading', level: 1, text: '一、总体要求' },
      { type: 'heading', level: 2, text: '（一）工作目标' },
      { type: 'heading', level: 3, text: '1. 具体目标' },
      { type: 'p', text: '这是正文段落，包含加粗与居中。', bold: true, align: 'center' },
      { type: 'p', text: '第二段正文用于验证缺省格式。' },
      { type: 'p', text: '特殊字符：A&B <C> "D" 与 \'E\'。' },
      { type: 'bullet', items: ['要点一', '要点二', '要点三'] },
      { type: 'number', items: ['步骤一', '步骤二', '步骤三'] },
      {
        type: 'table',
        header: ['序号', '项目', '数量', '备注'],
        rows: [
          ['1', '甲', '10', '无'],
          ['2', '乙', '20', '无'],
          ['3', '丙', '30', '无'],
        ],
        widths: [10, 30, 20, 40],
      },
      { type: 'quote', text: '引用内容示例。' },
      { type: 'note', text: '注释内容示例。' },
      { type: 'pageBreak' },
    ],
    meta: { creator: 'DSH smoke test', subject: 'docx builder', description: 'smoke test' },
  }
}

function main() {
  mkdirSync(OUT_DIR, { recursive: true })
  const model = buildSmokeDocument()
  const buffer = buildDocx(model)
  writeFileSync(DOCX_PATH, buffer)
  console.log(`[info] wrote ${DOCX_PATH} (${buffer.length} bytes)`)

  check('buildDocx returns a non-empty Buffer', () => {
    assert.ok(Buffer.isBuffer(buffer))
    assert.ok(buffer.length > 1000)
  })

  check('package contains every required part', () => {
    const files = unzip(buffer)
    const required = [
      '[Content_Types].xml',
      '_rels/.rels',
      'word/document.xml',
      'word/styles.xml',
      'word/numbering.xml',
      'word/_rels/document.xml.rels',
      'word/settings.xml',
      'docProps/core.xml',
      'docProps/app.xml',
    ]
    for (const name of required) assert.ok(files.has(name), `missing part: ${name}`)
  })

  const read = readDocx(buffer)

  check('readDocx reports the title and stats', () => {
    assert.equal(read.title, '测试公文标题')
    assert.equal(read.blocks[0].type, 'title')
    assert.equal(read.blocks[0].text, '测试公文标题')
    assert.equal(read.blocks[0].id, 'p0')
    assert.equal(read.stats.tables, 1)
    assert.ok(read.stats.paragraphs >= 12)
    assert.equal(read.stats.characters, read.text.length)
  })

  check('heading levels 1/2/3 round-trip', () => {
    const headings = read.blocks.filter((block) => block.type === 'heading')
    assert.deepEqual(
      headings.map((block) => block.level),
      [1, 2, 3],
    )
    assert.deepEqual(
      headings.map((block) => block.text),
      ['一、总体要求', '（一）工作目标', '1. 具体目标'],
    )
  })

  check('bold/center paragraph round-trips', () => {
    const paragraph = findParagraph(read.blocks, '包含加粗与居中')
    assert.ok(paragraph, 'paragraph not found')
    assert.equal(paragraph.bold, true)
    assert.equal(paragraph.align, 'center')
  })

  check('plain paragraph and XML-escaped text round-trip', () => {
    const plain = findParagraph(read.blocks, '第二段正文')
    assert.ok(plain)
    const special = findParagraph(read.blocks, '特殊字符')
    assert.ok(special)
    assert.equal(special.text, '特殊字符：A&B <C> "D" 与 \'E\'。')
  })

  check('bullet and decimal lists survive as real numbering', () => {
    const files = unzip(buffer)
    const documentXml = files.get('word/document.xml').toString('utf8')
    const numberingXml = files.get('word/numbering.xml').toString('utf8')
    assert.match(documentXml, /<w:numId w:val="1"\/>/)
    assert.match(documentXml, /<w:numId w:val="2"\/>/)
    assert.match(numberingXml, /<w:numFmt w:val="bullet"\/>/)
    assert.match(numberingXml, /<w:numFmt w:val="decimal"\/>/)
    assert.match(numberingXml, /<w:abstractNum w:abstractNumId="0">/)
    assert.match(numberingXml, /<w:abstractNum w:abstractNumId="1">/)
    for (const item of ['要点一', '要点二', '要点三', '步骤一', '步骤二', '步骤三']) {
      assert.ok(findParagraph(read.blocks, item), `missing list item ${item}`)
    }
  })

  check('table round-trips with header row and cell ids', () => {
    const table = read.blocks.find((block) => block.type === 'table')
    assert.ok(table, 'table not found')
    assert.equal(table.id, 't0')
    assert.equal(table.header, true)
    assert.equal(table.rows.length, 4)
    assert.deepEqual(
      table.rows[0].map((cell) => cell.text),
      ['序号', '项目', '数量', '备注'],
    )
    assert.deepEqual(
      table.rows[1].map((cell) => cell.text),
      ['1', '甲', '10', '无'],
    )
    assert.equal(table.rows[0][0].id, 't0-r0-c0')
    assert.equal(table.rows[0][1].id, 't0-r0-c1')
    assert.equal(table.rows[3][3].id, 't0-r3-c3')
    assert.equal(table.rows[0][1].bold, true)
  })

  check('quote, note and page break are present', () => {
    assert.ok(findParagraph(read.blocks, '引用内容示例。'))
    assert.ok(findParagraph(read.blocks, '注释内容示例。'))
    const pageBreak = read.blocks.find((block) => block.type === 'pageBreak')
    assert.ok(pageBreak, 'page break block not found')
    assert.match(pageBreak.id, /^p\d+$/)
  })

  check('full text joins paragraphs and table cells', () => {
    assert.match(read.text, /测试公文标题\n一、总体要求\n（一）工作目标/)
    assert.match(read.text, /序号\t项目\t数量\t备注\n1\t甲\t10\t无/)
    assert.match(read.text, /注释内容示例。/)
  })

  check('empty model still yields a valid document', () => {
    const empty = readDocx(buildDocx({}))
    assert.equal(empty.blocks.length, 1)
    assert.equal(empty.blocks[0].type, 'p')
    assert.equal(empty.blocks[0].text, '')
    assert.equal(empty.text, '')
    assert.equal(empty.stats.paragraphs, 1)
    assert.equal(empty.stats.tables, 0)
  })

  check('invalid input is handled without throwing', () => {
    assert.doesNotThrow(() => buildDocx(null))
    assert.doesNotThrow(() => buildDocx({ blocks: [{ type: 'nope' }, null, 42] }))
    const garbage = readDocx(Buffer.from('this is not a zip file'))
    assert.deepEqual(garbage.blocks, [])
    assert.equal(garbage.text, '')
    assert.equal(typeof garbage.warning, 'string')
  })

  // ---------------------------------------------------------------- python
  const pythonCode = [
    'import docx',
    `d = docx.Document(r'${DOCX_PATH.replace(/\\/g, '/')}')`,
    'print(len(d.paragraphs), len(d.tables))',
    'print(d.paragraphs[0].text)',
    'print(d.tables[0].rows[0].cells[1].text)',
  ].join('\n')
  // Windows Python defaults to the console code page for stdout; force UTF-8 so
  // the Chinese title can be compared here.
  const pythonResult = spawnSync(PYTHON, ['-c', pythonCode], {
    encoding: 'utf8',
    env: { ...process.env, PYTHONIOENCODING: 'utf-8', PYTHONUTF8: '1' },
  })

  check('python-docx opens the generated file', () => {
    assert.equal(
      pythonResult.status,
      0,
      `python-docx failed:\n${pythonResult.stderr || pythonResult.error}`,
    )
    const lines = pythonResult.stdout
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean)
    assert.ok(lines.length >= 3, `unexpected python output: ${pythonResult.stdout}`)
    const [paragraphCount, tableCount] = lines[0].split(/\s+/).map(Number)
    assert.ok(paragraphCount > 0, 'python-docx saw no paragraphs')
    assert.equal(tableCount, 1, 'python-docx saw the wrong number of tables')
    assert.equal(lines[1], '测试公文标题', 'python-docx title mismatch')
    assert.equal(lines[2], '项目', 'python-docx table cell mismatch')
    console.log(`[info] python-docx: ${lines[0]} paragraphs/tables, title="${lines[1]}", cell="${lines[2]}"`)
  })

  // ------------------------------------------------------------- filler
  const templateBuffer = buildDocx({
    blocks: [
      { type: 'p', text: '姓名：{{name}}，单位：{{org}}' },
      { type: 'p', text: '保留原文：这是不应被修改的内容。' },
      { type: 'table', rows: [['{{value}}']] },
    ],
  })
  const filled = fillDocxTemplate(templateBuffer, [
    { find: '{{name}}', replace: '张三' },
    { find: '{{org}}', replace: '测试单位' },
    { find: '{{value}}', replace: 'A&B <C> 42' },
    { find: '{{absent}}', replace: '不会出现' },
  ])
  const filledRead = readDocx(filled.buffer)

  check('fillDocxTemplate replaces placeholders and reports counts', () => {
    assert.equal(filled.total, 3)
    assert.deepEqual(filled.applied, [
      { find: '{{name}}', count: 1 },
      { find: '{{org}}', count: 1 },
      { find: '{{value}}', count: 1 },
    ])
    assert.deepEqual(filled.missed, ['{{absent}}'])
    assert.match(filledRead.text, /姓名：张三，单位：测试单位/)
    assert.match(filledRead.text, /保留原文：这是不应被修改的内容。/)
    const table = filledRead.blocks.find((block) => block.type === 'table')
    assert.equal(table.rows[0][0].text, 'A&B <C> 42')
  })

  check('fillDocxTemplate only rewrites the parts it must', () => {
    const before = unzip(templateBuffer)
    const after = unzip(filled.buffer)
    assert.deepEqual([...after.keys()].sort(), [...before.keys()].sort())
    const changed = []
    for (const [name, data] of before) {
      if (!after.get(name).equals(data)) changed.push(name)
    }
    assert.deepEqual(changed, ['word/document.xml'])
  })

  check('fillDocxTemplate handles a placeholder split across runs', () => {
    const files = unzip(templateBuffer)
    const documentXml = files.get('word/document.xml').toString('utf8')
    // Split `{{name}}` into two runs the way Word often does.
    const split = documentXml.replace(
      '{{name}}',
      '{{na</w:t></w:r><w:r><w:t xml:space="preserve">me}}',
    )
    assert.notEqual(split, documentXml, 'split-run fixture was not applied')
    files.set('word/document.xml', Buffer.from(split, 'utf8'))
    const splitTemplate = zip([...files].map(([name, data]) => ({ name, data })))

    const splitFilled = fillDocxTemplate(splitTemplate, [
      { find: '{{name}}', replace: '李四' },
      { find: '{{org}}', replace: '另一单位' },
    ])
    const splitRead = readDocx(splitFilled.buffer)
    assert.equal(splitFilled.total, 2)
    assert.match(splitRead.text, /姓名：李四，单位：另一单位/)
    assert.doesNotMatch(splitRead.text, /\{\{(?:name|org)\}\}/)
  })

  check('fillDocxTemplate does not rescan inserted text', () => {
    const source = buildDocx({ blocks: [{ type: 'p', text: '之前{{x}}之后' }] })
    const result = fillDocxTemplate(source, [{ find: '{{x}}', replace: '[[{{x}}]]' }])
    const resultRead = readDocx(result.buffer)
    assert.equal(result.total, 1)
    assert.equal(result.applied[0].count, 1)
    assert.equal(resultRead.text, '之前[[{{x}}]]之后')
  })

  console.log('')
  console.log(`PASS: ${checks.length} checks passed`)
  console.log(`  - docx written: ${DOCX_PATH}`)
  console.log(`  - exports verified: buildDocx, readDocx, fillDocxTemplate`)
}

try {
  main()
} catch (error) {
  console.error('')
  console.error('FAIL:', error && error.stack ? error.stack : String(error))
  process.exitCode = 1
}
