/**
 * Smoke test for lib/xlsx.js.
 *
 * The "real world" part of the test is important: the template workbook is
 * produced by openpyxl (not by our own writer), so the reader is exercised
 * against a third party generator. The filled workbook is then reopened by
 * openpyxl, which is also our "does Excel need to repair this?" check.
 *
 * Run from the plugin root:
 *   node dev/xlsx-smoke.mjs
 *
 * Environment overrides: DSH_PYTHON / PYTHON point at an interpreter with
 * openpyxl installed.
 */
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import { fillXlsxTemplate, readXlsx } from '../lib/xlsx.js'
import { unzip, zip } from '../lib/zip.js'

const HERE = dirname(fileURLToPath(import.meta.url))
const ROOT = resolve(HERE, '..')
const OUT = join(HERE, 'out')
const TEMPLATE_PATH = join(OUT, 'xlsx-template.xlsx')
const FILLED_PATH = join(OUT, 'xlsx-filled.xlsx')

const DEFAULT_PYTHON = process.env.DSH_PYTHON || process.env.PYTHON || 'python'

// ---------------------------------------------------------------------------
// Tiny test harness
// ---------------------------------------------------------------------------

let passed = 0
const failures = []

function check (name, fn) {
  try {
    fn()
    passed += 1
    console.log(`  ok   ${name}`)
  } catch (error) {
    failures.push({ name, error })
    console.log(`  FAIL ${name}\n       ${String(error && error.message ? error.message : error).split('\n').join('\n       ')}`)
  }
}

function section (title) {
  console.log(`\n${title}`)
}

// ---------------------------------------------------------------------------
// Python helpers
// ---------------------------------------------------------------------------

function findPython () {
  const candidates = [process.env.DSH_PYTHON, process.env.PYTHON, DEFAULT_PYTHON, 'python', 'python3']
    .filter((candidate) => Boolean(candidate))
  for (const candidate of candidates) {
    const probe = spawnSync(candidate, ['-c', 'import openpyxl; print(openpyxl.__version__)'], { encoding: 'utf8' })
    if (!probe.error && probe.status === 0) return candidate
  }
  throw new Error('未找到带 openpyxl 的 Python，请通过 DSH_PYTHON 指定解释器路径')
}

function runPython (python, code, args = []) {
  mkdirSync(OUT, { recursive: true })
  const script = join(OUT, `_tmp-${process.pid}-${Date.now()}.py`)
  writeFileSync(script, code, 'utf8')
  try {
    const result = spawnSync(python, [script, ...args], {
      encoding: 'utf8',
      cwd: ROOT,
      // Force UTF-8 on the pipe: Windows otherwise uses the ANSI code page.
      env: { ...process.env, PYTHONUTF8: '1', PYTHONIOENCODING: 'utf-8' }
    })
    if (result.error) throw result.error
    if (result.status !== 0) {
      throw new Error(`Python 退出码 ${result.status}\n${result.stderr || ''}${result.stdout || ''}`)
    }
    return result.stdout
  } finally {
    rmSync(script, { force: true })
  }
}

// ---------------------------------------------------------------------------
// 1. Create the template with openpyxl
// ---------------------------------------------------------------------------

const TEMPLATE_PY = String.raw`
import sys
from openpyxl import Workbook
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side

out_path = sys.argv[1]
wb = Workbook()

# A hidden sheet first, so reader/filler indexes must skip it.
hidden = wb.active
hidden.title = "隐藏页"
hidden["A1"] = "这个工作表应当被隐藏"
hidden.sheet_state = "hidden"

sheet = wb.create_sheet("采购单")
title = sheet["A1"]
title.value = "采购清单模板"
title.font = Font(name="Microsoft YaHei", size=16, bold=True)
title.alignment = Alignment(horizontal="center", vertical="center")
sheet.merge_cells("A1:D1")

headers = ["名称", "数量", "备注", "金额"]
header_fill = PatternFill("solid", fgColor="D9E1F2")
for column, text in enumerate(headers, start=1):
    cell = sheet.cell(row=2, column=column, value=text)
    cell.font = Font(bold=True)
    cell.fill = header_fill
    cell.alignment = Alignment(horizontal="center")
    cell.border = Border(bottom=Side(style="thin"))

sheet["A3"] = "{{name}}"
sheet["B3"] = 12
sheet["C3"] = "{{note}}"
sheet["D3"] = "=B3*2"
sheet["A4"] = "合计"
sheet["B4"] = "{{total}}"
sheet["D4"] = "=SUM(B3:B3)"
sheet.column_dimensions["A"].width = 20
sheet.freeze_panes = "A3"

notes = wb.create_sheet("说明")
notes["A1"] = "本文件由 xlsx-smoke.mjs 通过 openpyxl 生成"
notes["A2"] = "占位符：{{name}} {{total}} {{note}}"

wb.save(out_path)
print("saved")
`

const VERIFY_PY = String.raw`
import json, sys
from openpyxl import load_workbook

path = sys.argv[1]
# load_workbook is the repair check: a broken package raises here.
wb = load_workbook(path)
sheet = wb["采购单"]
data = {
    "sheetnames": wb.sheetnames,
    "hidden_state": wb["隐藏页"].sheet_state,
    "a1": sheet["A1"].value,
    "a1_bold": bool(sheet["A1"].font.bold),
    "a1_size": sheet["A1"].font.size,
    "a1_align": str(sheet["A1"].alignment.horizontal),
    "a2": sheet["A2"].value,
    "a2_bold": bool(sheet["A2"].font.bold),
    "a2_fill": str(sheet["A2"].fill.patternType),
    "a2_fg": str(sheet["A2"].fill.fgColor.rgb),
    "a3": sheet["A3"].value,
    "b3": sheet["B3"].value,
    "c3": sheet["C3"].value,
    "d3": sheet["D3"].value,
    "a4": sheet["A4"].value,
    "b4": sheet["B4"].value,
    "d4": sheet["D4"].value,
    "e6": sheet["E6"].value,
    "merged": [str(item) for item in sheet.merged_cells.ranges],
    "max_row": sheet.max_row,
    "max_column": sheet.max_column,
    "col_width_a": sheet.column_dimensions["A"].width,
    "freeze": str(sheet.freeze_panes),
    "note_a2": wb["说明"]["A2"].value,
}
print(json.dumps(data, ensure_ascii=False))
`

// ---------------------------------------------------------------------------
// Synthetic workbooks (edge cases openpyxl never produces)
// ---------------------------------------------------------------------------

const CONTENT_TYPES = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
<Default Extension="xml" ContentType="application/xml"/>
<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
<Override PartName="/xl/worksheets/sheet2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
<Override PartName="/xl/sharedStrings.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml"/>
</Types>`

const ROOT_RELS = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`

const SYNTHETIC_WORKBOOK = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
<sheets>
<sheet name="Data" sheetId="1" r:id="rId1"/>
<sheet name="Secret" sheetId="2" state="hidden" r:id="rId2"/>
</sheets>
</workbook>`

const SYNTHETIC_WORKBOOK_RELS = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="/xl/worksheets/sheet2.xml"/>
<Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
<Relationship Id="rId4" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/sharedStrings" Target="sharedStrings.xml"/>
</Relationships>`

const SYNTHETIC_SHARED_STRINGS = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" count="4" uniqueCount="4">
<si><t>Plain</t></si>
<si><r><t>Hello </t></r><r><rPr><b/></rPr><t>World</t></r></si>
<si><t>Styled</t></si>
<si><t>Header</t></si>
</sst>`

const SYNTHETIC_STYLES = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/></font></fonts>
<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFD9E1F2"/></patternFill></fill></fills>
<borders count="1"><border/></borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="3">
<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/>
<xf numFmtId="0" fontId="1" fillId="1" borderId="0" xfId="0" applyFont="1"><alignment horizontal="center"/></xf>
</cellXfs>
</styleSheet>`

const SYNTHETIC_SHEET1 = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<dimension ref="A2:I3"/>
<sheetData>
<row r="2" spans="1:9">
<c r="A2" t="s" s="2"><v>1</v></c>
<c r="B2" t="inlineStr"><is><t>内联</t></is></c>
<c r="C2" t="str"><f>CONCAT("a","b")</f><v>ab</v></c>
<c r="D2" t="b"><v>1</v></c>
<c r="E2" t="e"><v>#DIV/0!</v></c>
<c r="F2"><v>3.5</v></c>
<c r="G2"><f>SUM(F2,1)</f><v>4.5</v></c>
<c r="H2" s="7"/>
</row>
<row r="3"><c r="A3" t="s"><v>3</v></c><c r="B3" s="2"/></row>
</sheetData>
<mergeCells count="1"><mergeCell ref="A2:C2"/></mergeCells>
</worksheet>`

const SYNTHETIC_SHEET2 = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>hidden</t></is></c></row></sheetData>
</worksheet>`

function buildSyntheticWorkbook () {
  return zip([
    { name: '[Content_Types].xml', data: CONTENT_TYPES },
    { name: '_rels/.rels', data: ROOT_RELS },
    { name: 'xl/workbook.xml', data: SYNTHETIC_WORKBOOK },
    { name: 'xl/_rels/workbook.xml.rels', data: SYNTHETIC_WORKBOOK_RELS },
    { name: 'xl/sharedStrings.xml', data: SYNTHETIC_SHARED_STRINGS },
    { name: 'xl/styles.xml', data: SYNTHETIC_STYLES },
    { name: 'xl/worksheets/sheet1.xml', data: SYNTHETIC_SHEET1 },
    { name: 'xl/worksheets/sheet2.xml', data: SYNTHETIC_SHEET2 }
  ])
}

/** A workbook whose rows and cells omit the optional r attributes. */
function buildSparseRefWorkbook () {  const workbook = SYNTHETIC_WORKBOOK
    .replace('<sheet name="Secret" sheetId="2" state="hidden" r:id="rId2"/>', '')
  const rels = SYNTHETIC_WORKBOOK_RELS
    .replace('<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="/xl/worksheets/sheet2.xml"/>', '')
  const sheet = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<sheetData>
<row><c t="inlineStr"><is><t>x</t></is></c><c t="inlineStr"><is><t>y</t></is></c></row>
<row><c><v>5</v></c></row>
</sheetData>
</worksheet>`
  return zip([
    { name: '[Content_Types].xml', data: CONTENT_TYPES },
    { name: '_rels/.rels', data: ROOT_RELS },
    { name: 'xl/workbook.xml', data: workbook },
    { name: 'xl/_rels/workbook.xml.rels', data: rels },
    { name: 'xl/sharedStrings.xml', data: SYNTHETIC_SHARED_STRINGS },
    { name: 'xl/styles.xml', data: SYNTHETIC_STYLES },
    { name: 'xl/worksheets/sheet1.xml', data: sheet }
  ])
}

/** One-visible-sheet workbook with arbitrary <row> content. */
function buildSingleSheetWorkbook (rowsXml) {
  return buildCustomSheetWorkbook(`<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${rowsXml}</sheetData></worksheet>`)
}

/** One-visible-sheet workbook with a fully custom worksheet part. */
function buildCustomSheetWorkbook (sheetXml) {
  const workbook = SYNTHETIC_WORKBOOK
    .replace('<sheet name="Secret" sheetId="2" state="hidden" r:id="rId2"/>', '')
  const rels = SYNTHETIC_WORKBOOK_RELS
    .replace('<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="/xl/worksheets/sheet2.xml"/>', '')
  return zip([
    { name: '[Content_Types].xml', data: CONTENT_TYPES },
    { name: '_rels/.rels', data: ROOT_RELS },
    { name: 'xl/workbook.xml', data: workbook },
    { name: 'xl/_rels/workbook.xml.rels', data: rels },
    { name: 'xl/sharedStrings.xml', data: SYNTHETIC_SHARED_STRINGS },
    { name: 'xl/styles.xml', data: SYNTHETIC_STYLES },
    { name: 'xl/worksheets/sheet1.xml', data: sheetXml }
  ])
}

function columnName (index) {
  let value = index + 1
  let out = ''
  while (value > 0) {
    const remainder = (value - 1) % 26
    out = String.fromCharCode(65 + remainder) + out
    value = Math.floor((value - remainder) / 26)
  }
  return out
}

/** Locate a cell in a sheet matrix without assuming the used range origin. */
function findCell (sheet, row, col) {
  for (const rowCells of sheet.rows) {
    for (const cell of rowCells) {
      if (!cell) continue
      if (cell.row === row && cell.col === col) return cell
    }
  }
  return null
}

// ---------------------------------------------------------------------------
// Test run
// ---------------------------------------------------------------------------

function main () {
  const python = findPython()
  mkdirSync(OUT, { recursive: true })
  console.log(`xlsx smoke test`)
  console.log(`  node   ${process.version}`)
  console.log(`  python ${python}`)

  section('1. create template workbook with openpyxl')
  runPython(python, TEMPLATE_PY, [TEMPLATE_PATH])
  const templateBuffer = readFileSync(TEMPLATE_PATH)
  check('openpyxl wrote a non-empty .xlsx', () => assert.ok(templateBuffer.length > 1000))

  // ---- readXlsx against the openpyxl template -----------------------------
  section('2. readXlsx(template)')
  const template = readXlsx(templateBuffer)
  const sheet = template.sheets[0]

  check('hidden sheet is skipped and order is preserved', () => {
    assert.deepEqual(template.sheets.map((item) => item.name), ['采购单', '说明'])
    assert.equal(sheet.index, 0)
    assert.equal(template.sheets[1].index, 1)
    assert.equal(template.warning, undefined)
  })

  check('title cell, placeholders and numbers are read', () => {
    assert.equal(sheet.rows[0][0].value, '采购清单模板')
    assert.equal(sheet.rows[0][0].type, 'string')
    assert.equal(sheet.rows[0][0].ref, 'A1')
    assert.equal(sheet.rows[0][0].bold, true)
    assert.equal(findCell(sheet, 2, 0).value, '{{name}}')
    assert.equal(findCell(sheet, 2, 1).value, '12')
    assert.equal(findCell(sheet, 2, 1).type, 'number')
    assert.equal(findCell(sheet, 2, 2).value, '{{note}}')
    assert.equal(findCell(sheet, 3, 0).value, '合计')
    assert.equal(findCell(sheet, 3, 1).value, '{{total}}')
  })

  check('formula cell exposes the stored formula and its computed value', () => {
    const formulaCell = findCell(sheet, 2, 3)
    assert.equal(formulaCell.ref, 'D3')
    assert.equal(formulaCell.formula, 'B3*2')
    assert.equal(formulaCell.type, 'formula')
    // Excel shows the result, so the reader computes it: B3 is 12, so D3 is 24.
    assert.equal(formulaCell.value, 24)
    assert.equal(formulaCell.computed, true)
    assert.equal(formulaCell.display, '24')
    const totalCell = findCell(sheet, 3, 3)
    assert.equal(totalCell.formula, 'SUM(B3:B3)')
    assert.equal(totalCell.value, 12)
  })

  check('merged range A1:D1 is reported', () => {
    assert.deepEqual(sheet.merges, ['A1:D1'])
    assert.deepEqual(template.sheets[1].merges, [])
  })

  check('header row detection uses bold/fill and skips the title row', () => {
    const headerBlock = sheet.blocks.find((block) => block.header)
    assert.ok(headerBlock, 'expected one header block')
    assert.equal(headerBlock.id, 's0-r1')
    assert.equal(headerBlock.cells[0].ref, 'A2')
    assert.equal(headerBlock.cells[0].text, '名称')
    assert.equal(headerBlock.cells[0].bold, true)
    assert.equal(headerBlock.cells[0].align, 'center')
    assert.equal(headerBlock.cells[0].header, true)
    assert.equal(sheet.blocks[0].header, false)
    assert.equal(sheet.blocks[0].cells[0].text, '采购清单模板')
  })

  check('block and cell ids are stable and follow the documented scheme', () => {
    const ids = sheet.blocks.map((block) => block.id)
    assert.deepEqual(ids.slice(0, 3), ['s0-r0', 's0-r1', 's0-r2'])
    assert.equal(sheet.blocks[1].cells[1].id, 's0-r1-c1')
    assert.equal(sheet.blocks[1].cells[1].ref, 'B2')
    const again = readXlsx(templateBuffer)
    assert.deepEqual(again.sheets[0].blocks, sheet.blocks)
  })

  check('sheet dimensions and plain text export', () => {
    assert.equal(sheet.rowCount, 4)
    assert.equal(sheet.colCount, 4)
    assert.ok(template.text.startsWith('采购单\n采购清单模板\n'))
    assert.ok(template.text.includes('{{name}}\t12\t{{note}}'))
    assert.ok(template.text.includes('\n说明\n'))
    assert.ok(template.text.includes('占位符：{{name}} {{total}} {{note}}'))
  })

  // ---- fillXlsxTemplate ---------------------------------------------------
  section('3. fillXlsxTemplate(template)')
  const fillRequest = [
    { cell: 'A3', value: '张三' },
    { cell: 'B3', value: 20 },
    { cell: 'C3', value: '备注：中文 & 特殊字符 <测试>' },
    { cell: 'B4', value: 39.5 },
    { cell: 'E6', value: '新增单元格' }
  ]
  const filled = fillXlsxTemplate(templateBuffer, 0, fillRequest)

  check('all requested cells were applied', () => {
    assert.equal(filled.applied, 5)
    assert.deepEqual(filled.missed, [])
    assert.equal(filled.warning, undefined)
    assert.ok(Buffer.isBuffer(filled.buffer))
  })

  check('filled package keeps every original part', () => {
    const before = [...unzip(templateBuffer).keys()].sort()
    const after = [...unzip(filled.buffer).keys()].sort()
    assert.deepEqual(after, before)
  })

  const reread = readXlsx(filled.buffer).sheets[0]
  check('readXlsx reads the written values back', () => {
    assert.equal(findCell(reread, 2, 0).value, '张三')
    assert.equal(findCell(reread, 2, 1).value, '20')
    assert.equal(findCell(reread, 2, 1).type, 'number')
    assert.equal(findCell(reread, 2, 2).value, '备注：中文 & 特殊字符 <测试>')
    assert.equal(findCell(reread, 3, 1).value, '39.5')
    assert.equal(findCell(reread, 5, 4).value, '新增单元格')
  })

  check('formulas, styles and merges survive the fill', () => {
    assert.equal(findCell(reread, 2, 3).formula, 'B3*2')
    assert.equal(findCell(reread, 3, 3).formula, 'SUM(B3:B3)')
    // The header keeps its explicit style index; the bold title keeps bold.
    assert.notEqual(findCell(reread, 1, 0).style, undefined)
    assert.equal(findCell(reread, 0, 0).bold, true)
    assert.equal(findCell(reread, 1, 0).bold, true)
    assert.deepEqual(reread.merges, ['A1:D1'])
  })

  check('fills are idempotent', () => {
    const second = fillXlsxTemplate(filled.buffer, 0, fillRequest)
    assert.equal(second.applied, 5)
    const third = readXlsx(second.buffer).sheets[0]
    assert.equal(findCell(third, 2, 0).value, '张三')
    assert.equal(findCell(third, 5, 4).value, '新增单元格')
  })

  writeFileSync(FILLED_PATH, filled.buffer)

  // ---- openpyxl verification ---------------------------------------------
  section('4. openpyxl reopens the filled workbook')
  const verified = JSON.parse(runPython(python, VERIFY_PY, [FILLED_PATH]))

  check('values were replaced', () => {
    assert.equal(verified.a3, '张三')
    assert.equal(verified.b3, 20)
    assert.equal(verified.c3, '备注：中文 & 特殊字符 <测试>')
    assert.equal(verified.b4, 39.5)
    assert.equal(verified.e6, '新增单元格')
  })

  check('untouched cells are unchanged', () => {
    assert.equal(verified.a1, '采购清单模板')
    assert.equal(verified.a2, '名称')
    assert.equal(verified.a4, '合计')
    assert.equal(verified.note_a2, '占位符：{{name}} {{total}} {{note}}')
  })

  check('styles, merges, widths and hidden state survived', () => {
    assert.equal(verified.a1_bold, true)
    assert.equal(verified.a1_size, 16)
    assert.equal(verified.a1_align, 'center')
    assert.equal(verified.a2_bold, true)
    assert.equal(verified.a2_fill, 'solid')
    assert.ok(verified.a2_fg.endsWith('D9E1F2'), `unexpected fill ${verified.a2_fg}`)
    assert.deepEqual(verified.merged, ['A1:D1'])
    assert.equal(verified.col_width_a, 20)
    assert.equal(verified.freeze, 'A3')
    assert.deepEqual(verified.sheetnames, ['隐藏页', '采购单', '说明'])
    assert.equal(verified.hidden_state, 'hidden')
  })

  check('formulas are intact after reopen', () => {
    assert.equal(verified.d3, '=B3*2')
    assert.equal(verified.d4, '=SUM(B3:B3)')
  })

  check('workbook opens without repair (openpyxl load)', () => {
    assert.equal(verified.max_row, 6)
    assert.equal(verified.max_column, 5)
  })

  // ---- synthetic reader cases --------------------------------------------
  section('5. synthetic workbook: shared strings, rich text, types, hidden sheet')
  const synthetic = buildSyntheticWorkbook()
  const synthRead = readXlsx(synthetic)
  const synthSheet = synthRead.sheets[0]

  check('hidden sheet is skipped', () => {
    assert.deepEqual(synthRead.sheets.map((item) => item.name), ['Data'])
  })

  check('rich text runs are concatenated', () => {
    assert.equal(findCell(synthSheet, 1, 0).value, 'Hello World')
    assert.equal(findCell(synthSheet, 1, 0).type, 'string')
  })

  check('inline strings, booleans and errors are decoded', () => {
    assert.equal(findCell(synthSheet, 1, 1).value, '内联')
    assert.equal(findCell(synthSheet, 1, 3).value, 'TRUE')
    assert.equal(findCell(synthSheet, 1, 3).type, 'boolean')
    assert.equal(findCell(synthSheet, 1, 4).value, '#DIV/0!')
    assert.equal(findCell(synthSheet, 1, 4).type, 'error')
  })

  check('cached formula values are exposed next to the formula', () => {
    const formulaCell = findCell(synthSheet, 1, 2)
    assert.equal(formulaCell.value, 'ab')
    assert.equal(formulaCell.formula, 'CONCAT("a","b")')
    assert.equal(formulaCell.type, 'formula')
    assert.equal(findCell(synthSheet, 1, 6).value, '4.5')
    assert.equal(findCell(synthSheet, 1, 6).formula, 'SUM(F2,1)')
  })

  check('numbers keep their stored text and style index', () => {
    assert.equal(findCell(synthSheet, 1, 5).value, '3.5')
    assert.equal(findCell(synthSheet, 1, 5).type, 'number')
    assert.equal(findCell(synthSheet, 1, 0).style, 2)
    assert.equal(findCell(synthSheet, 1, 0).bold, true)
    assert.equal(findCell(synthSheet, 1, 0).filled, true)
    assert.equal(findCell(synthSheet, 1, 0).align, 'center')
  })

  check('out-of-range style index degrades to no style', () => {
    const styledEmpty = findCell(synthSheet, 1, 7)
    assert.equal(styledEmpty.value, '')
    assert.equal(styledEmpty.type, 'empty')
    assert.equal(styledEmpty.bold, false)
  })

  check('used range starts at the first real row and merges are read', () => {
    assert.equal(synthSheet.rowCount, 2)
    assert.equal(synthSheet.colCount, 8)
    assert.equal(synthSheet.rows[0][0].row, 1)
    assert.equal(synthSheet.rows[0][0].col, 0)
    assert.deepEqual(synthSheet.merges, ['A2:C2'])
    assert.ok(synthRead.text.startsWith('Data\nHello World\t内联\tab\tTRUE\t#DIV/0!\t3.5\t4.5'))
  })

  // ---- synthetic fill cases ----------------------------------------------
  section('6. synthetic workbook: fill replaces strings, keeps formulas, grows range')
  const synthFill = fillXlsxTemplate(synthetic, 0, [
    { cell: 'b2', value: '替换值' },
    { cell: 'A2', value: 42 },
    { cell: 'C2', value: null },
    { cell: 'J10', value: '新单元格' }
  ])

  check('fill reports applied and missed', () => {
    assert.equal(synthFill.applied, 4)
    assert.deepEqual(synthFill.missed, [])
  })

  check('written cells replaced the old content, formula kept', () => {
    const written = unzip(synthFill.buffer).get('xl/worksheets/sheet1.xml').toString('utf8')
    assert.ok(written.includes('<is><t xml:space="preserve">替换值</t></is>'), 'expected inline string')
    assert.ok(written.includes('<c r="A2" s="2"><v>42</v></c>'), 'expected numeric value with style kept')
    assert.ok(written.includes('<c r="C2"><f>CONCAT("a","b")</f></c>'), 'expected formula kept without stale value')
    assert.ok(!written.includes('t="s" s="2"'), 'shared string marker should be gone')
  })

  check('dimension grows to include the new cell', () => {
    const written = unzip(synthFill.buffer).get('xl/worksheets/sheet1.xml').toString('utf8')
    assert.ok(written.includes('<dimension ref="A2:J10"/>'), `unexpected dimension in ${written.slice(0, 400)}`)
  })

  check('unrelated package parts stay byte-identical', () => {
    const before = unzip(synthetic)
    const after = unzip(synthFill.buffer)
    assert.ok(after.get('xl/sharedStrings.xml').equals(before.get('xl/sharedStrings.xml')))
    assert.ok(after.get('xl/worksheets/sheet2.xml').equals(before.get('xl/worksheets/sheet2.xml')))
    assert.ok(after.get('xl/styles.xml').equals(before.get('xl/styles.xml')))
  })

  check('the written workbook can be read back', () => {
    const writtenSheet = readXlsx(synthFill.buffer).sheets[0]
    assert.equal(findCell(writtenSheet, 1, 0).value, '42')
    assert.equal(findCell(writtenSheet, 1, 0).type, 'number')
    assert.equal(findCell(writtenSheet, 1, 1).value, '替换值')
    assert.equal(findCell(writtenSheet, 1, 2).value, '')
    assert.equal(findCell(writtenSheet, 1, 2).formula, 'CONCAT("a","b")')
    assert.equal(findCell(writtenSheet, 9, 9).value, '新单元格')
  })

  // ---- sparse ref workbook ------------------------------------------------
  section('7. rows/cells without r attributes')
  const sparseBuffer = buildSparseRefWorkbook()
  const sparse = readXlsx(sparseBuffer)
  check('positions are inferred from document order', () => {
    assert.equal(sparse.sheets[0].rowCount, 2)
    assert.equal(sparse.sheets[0].colCount, 2)
    assert.equal(findCell(sparse.sheets[0], 0, 0).value, 'x')
    assert.equal(findCell(sparse.sheets[0], 0, 1).value, 'y')
    assert.equal(findCell(sparse.sheets[0], 1, 0).value, '5')
  })

  const sparseFill = fillXlsxTemplate(sparseBuffer, 0, [
    { cell: 'B2', value: 'z' },
    { cell: 'C3', value: 7 }
  ])
  check('missing cells and rows are inserted', () => {
    assert.equal(sparseFill.applied, 2)
    const written = readXlsx(sparseFill.buffer).sheets[0]
    assert.equal(findCell(written, 1, 1).value, 'z')
    assert.equal(findCell(written, 2, 2).value, '7')
    assert.equal(findCell(written, 2, 2).type, 'number')
    assert.equal(findCell(written, 1, 0).value, '5')
  })

  check('clearing a cell removes its content', () => {
    const cleared = fillXlsxTemplate(sparseFill.buffer, 0, [{ cell: 'B2', value: null }])
    assert.equal(cleared.applied, 1)
    const clearedSheet = readXlsx(cleared.buffer).sheets[0]
    assert.equal(findCell(clearedSheet, 1, 1), null)
  })

  check('a sheet without sheetData gets one in schema order', () => {
    const buffer = buildCustomSheetWorkbook(
      '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
      '<sheetPr/><dimension ref="A1"/><sheetViews><sheetView workbookViewId="0"/></sheetViews>' +
      '<sheetFormatPr defaultRowHeight="15"/></worksheet>'
    )
    const result = fillXlsxTemplate(buffer, 0, [{ cell: 'C3', value: '新' }])
    assert.equal(result.applied, 1)
    const written = unzip(result.buffer).get('xl/worksheets/sheet1.xml').toString('utf8')
    assert.ok(written.includes('<sheetData><row r="3"><c r="C3" t="inlineStr"><is><t xml:space="preserve">新</t></is></c></row></sheetData>'), written)
    assert.ok(written.indexOf('<sheetData>') > written.indexOf('</sheetFormatPr>'))
    assert.ok(written.includes('<dimension ref="A1:C3"/>'))
    assert.equal(findCell(readXlsx(result.buffer).sheets[0], 2, 2).value, '新')
  })

  check('an empty request is a no-op without a warning', () => {
    const source = buildSyntheticWorkbook()
    const result = fillXlsxTemplate(source, 0, [])
    assert.equal(result.applied, 0)
    assert.deepEqual(result.missed, [])
    assert.equal(result.warning, undefined)
    assert.ok(result.buffer.equals(source))
  })

  // ---- caps and damaged input --------------------------------------------
  section('8. caps and damaged input')
  const manyRows = Array.from({ length: 2105 }, (_, index) => `<row r="${index + 1}"><c r="A${index + 1}"><v>${index}</v></c></row>`).join('')
  const big = readXlsx(buildSingleSheetWorkbook(manyRows))
  check('row cap is enforced and reported', () => {
    assert.equal(big.sheets[0].rowCount, 2000)
    assert.equal(big.sheets[0].rows.length, 2000)
    assert.equal(big.sheets[0].truncated, true)
    assert.equal(big.truncated, true)
    assert.ok(big.warning && big.warning.includes('截断'))
  })

  check('column cap is enforced and reported', () => {
    const rows = []
    for (let r = 0; r < 10; r += 1) {
      let row = `<row r="${r + 1}">`
      for (let c = 0; c < 150; c += 1) row += `<c r="${columnName(c)}${r + 1}"><v>${c}</v></c>`
      rows.push(`${row}</row>`)
    }
    const result = readXlsx(buildSingleSheetWorkbook(rows.join('')))
    assert.equal(result.sheets[0].colCount, 100)
    assert.equal(result.sheets[0].truncated, true)
  })

  check('cell cap is enforced and reported', () => {
    const rows = []
    for (let r = 0; r < 300; r += 1) {
      let row = `<row r="${r + 1}">`
      for (let c = 0; c < 100; c += 1) row += `<c r="${columnName(c)}${r + 1}"><v>${r * 100 + c}</v></c>`
      rows.push(`${row}</row>`)
    }
    const result = readXlsx(buildSingleSheetWorkbook(rows.join('')))
    const cellTotal = result.sheets[0].rows.flat().filter(Boolean).length
    assert.equal(result.sheets[0].truncated, true)
    assert.equal(result.sheets[0].colCount, 100)
    assert.ok(cellTotal <= 20000, `expected at most 20000 cells, got ${cellTotal}`)
  })

  check('fill cap is enforced and reported', () => {
    const buffer = buildSingleSheetWorkbook('<row r="1"><c r="A1"><v>1</v></c></row>')
    const request = Array.from({ length: 2100 }, (_, index) => ({ cell: `A${index + 1}`, value: index }))
    const result = fillXlsxTemplate(buffer, 0, request)
    assert.equal(result.applied, 2000)
    assert.equal(result.missed.length, 100)
    assert.ok(result.warning && result.warning.includes('2000'))
  })

  check('emoji, newlines and quotes survive a round trip', () => {
    const buffer = buildSingleSheetWorkbook('<row r="1"><c r="A1"><v>1</v></c></row>')
    const text = 'emoji 😀\nline2 "quoted" & <tag>'
    const result = fillXlsxTemplate(buffer, 0, [{ cell: 'B2', value: text }])
    const cell = findCell(readXlsx(result.buffer).sheets[0], 1, 1)
    assert.equal(cell.value, text)
    assert.equal(cell.type, 'string')
  })

  check('not-a-zip input returns a warning instead of throwing', () => {
    const broken = readXlsx(Buffer.from('this is definitely not a zip archive'))
    assert.deepEqual(broken.sheets, [])
    assert.equal(broken.text, '')
    assert.ok(broken.warning)
  })

  check('fill on a broken package reports missed cells', () => {
    const result = fillXlsxTemplate(Buffer.from('nope'), 0, [{ cell: 'A1', value: 'x' }])
    assert.equal(result.applied, 0)
    assert.deepEqual(result.missed, ['A1'])
    assert.ok(result.warning)
    assert.ok(Buffer.isBuffer(result.buffer))
  })

  check('fill on an unknown sheet index leaves the package untouched', () => {
    const source = buildSyntheticWorkbook()
    const result = fillXlsxTemplate(source, 9, [{ cell: 'A1', value: 'x' }])
    assert.equal(result.applied, 0)
    assert.deepEqual(result.missed, ['A1'])
    assert.ok(result.warning)
    assert.ok(result.buffer.equals(source))
  })

  check('formula cell receives a cached value but keeps its formula', () => {
    const result = fillXlsxTemplate(synthetic, 0, [{ cell: 'G2', value: 99 }])
    const sheetXml = unzip(result.buffer).get('xl/worksheets/sheet1.xml').toString('utf8')
    assert.ok(sheetXml.includes('<c r="G2"><f>SUM(F2,1)</f><v>99</v></c>'), 'expected cached value next to formula')
    const formulaCell = findCell(readXlsx(result.buffer).sheets[0], 1, 6)
    assert.equal(formulaCell.formula, 'SUM(F2,1)')
    assert.equal(formulaCell.value, '99')
    assert.equal(formulaCell.type, 'formula')
  })

  // ---- report -------------------------------------------------------------
  section('summary')
  console.log(`  passed ${passed}, failed ${failures.length}`)
  console.log(`  template -> ${TEMPLATE_PATH}`)
  console.log(`  filled   -> ${FILLED_PATH}`)
  if (failures.length > 0) {
    console.log('\nfailures:')
    for (const failure of failures) console.log(`  - ${failure.name}`)
    process.exitCode = 1
    return
  }
  console.log('\nPASS: xlsx reader and filler behave as specified')
}

try {
  main()
} catch (error) {
  console.error('\nFATAL:', error)
  process.exitCode = 1
}
