/**
 * Verify the manual-test fixtures: every file must open with the real reader and
 * contain the placeholders the guide tells the user to expect.
 */
import { mkdirSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { spawnSync } from 'node:child_process'
import { readDocx } from '../lib/docx.js'
import { readXlsx } from '../lib/xlsx.js'
import { extractPdfText } from '../lib/pdf-text.js'
import { FileFillingService } from '../lib/service.js'

const DIR = resolve('manual-test')
const PYTHON = process.env.DSH_PYTHON || process.env.PYTHON || 'python'

let failures = 0
function check(label, condition, detail = '') {
  if (condition) console.log(`PASS ${label}`)
  else { failures += 1; console.log(`FAIL ${label}${detail ? ` - ${detail}` : ''}`) }
}

const files = readdirSync(DIR).sort()
check('14 fixture files', files.length === 14, files.join(', '))
check('guide present', files.includes('README-手动测试指南.md'))
check('profile sheet present', files.includes('profile-综合处副主任.md'))

// ---- Word templates
const monthly = readDocx(readFileSync(join(DIR, '模板-部门工作月报.docx')))
check('monthly template opens', monthly.blocks.length > 5)
check('monthly has placeholders', monthly.text.includes('{{报告期}}') && monthly.text.includes('{{完成事项数}}'))
check('monthly has a table', monthly.stats.tables >= 1)
const monthlyPlaceholders = new Set((monthly.text.match(/\{\{[^}]+\}\}/g) ?? []))
check('monthly placeholder count 11+', monthlyPlaceholders.size >= 11, String(monthlyPlaceholders.size))

const book = readDocx(readFileSync(join(DIR, '模板-项目任务书.docx')))
check('task book opens', book.blocks.length > 8)
check('task book has sections', book.text.includes('一、任务背景与依据') && book.text.includes('七、预期成果'))
check('task book has indicator table', book.text.includes('考核指标') && book.text.includes('验证方式'))
check('task book placeholders', book.text.includes('{{项目名称}}') && book.text.includes('{{指标1}}'))

// A real down-stream form: zero placeholders, blank cells and empty lines.
const unmarked = readDocx(readFileSync(join(DIR, '模板-无标记月报（下发版）.docx')))
check('unmarked form opens', unmarked.blocks.length > 6)
check('unmarked form has NO placeholders', (unmarked.text.match(/\{\{/g) ?? []).length === 0)
check('unmarked form keeps label paragraphs', unmarked.text.includes('填报单位：') && unmarked.text.includes('填报人：'))
check('unmarked form keeps section headings', unmarked.text.includes('一、本月工作总体情况') && unmarked.text.includes('四、下一步工作计划'))
const unmarkedTable = unmarked.blocks.find(block => block.type === 'table')
check('unmarked form has a blank data table', unmarkedTable !== undefined
  && unmarkedTable.header === true
  && unmarkedTable.rows.length >= 3
  && unmarkedTable.rows.slice(1).every(row => row.every(cell => cell.text === '')))
check('unmarked form has empty paragraphs to fill', unmarked.blocks.some(block => block.type === 'p' && String(block.text).trim() === ''))

const previous = readDocx(readFileSync(join(DIR, '参考-上期月报.docx')))
check('previous report opens', previous.text.includes('2026年10月'))
check('previous report has data', previous.text.includes('812.4') && previous.text.includes('10587') === false)

const garbled = readDocx(readFileSync(join(DIR, '乱码-申请表.docx')))
check('garbled doc opens', garbled.text.includes('申请表'))
check('garbled doc has NO placeholders', (garbled.text.match(/\{\{/g) ?? []).length === 0)
check('garbled doc has an unheaded table', garbled.stats.tables >= 1)

// ---- Excel
const purchase = readXlsx(readFileSync(join(DIR, '模板-采购清单.xlsx')))
check('purchase template opens', purchase.sheets.length === 2)
const sheet = purchase.sheets[0]
check('purchase has merged title', (sheet.merges ?? []).length >= 1, JSON.stringify(sheet.merges))
check('purchase header row detected', sheet.blocks?.[0]?.header === true || sheet.blocks?.[1]?.header === true)
check('purchase placeholders', purchase.text.includes('{{物品1}}') && purchase.text.includes('{{部门}}'))
check('purchase keeps formula', JSON.stringify(sheet.rows).includes('=D3*E3') || JSON.stringify(sheet.rows).includes('D3*E3'))
check('purchase has 填表说明 sheet', purchase.sheets[1].name === '填表说明')

const data = readXlsx(readFileSync(join(DIR, '参考数据-11月.xlsx')))
check('data workbook opens', data.sheets.length === 2)
check('data has numbers', data.text.includes('128') && data.text.includes('960.2') && data.text.includes('10892.1'))
check('data has prose sheet', data.text.includes('外部审批环节用时超出预期'))

// ---- Recognition inputs
const png = readFileSync(join(DIR, '扫描件-周报模板.png'))
check('png has PNG signature', png.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])))
check('png is a real page', statSync(join(DIR, '扫描件-周报模板.png')).size > 20000)

const pdf = readFileSync(join(DIR, '扫描件-周报模板.pdf'))
check('pdf has PDF header', pdf.subarray(0, 5).toString() === '%PDF-')
const pdfText = extractPdfText(pdf)
check('pdf has no text layer (OCR path)', String(pdfText.text ?? '').trim().length < 40, `extracted ${pdfText.text.length} chars`)

// ---- Text fixtures
const requirement = readFileSync(join(DIR, '填写要求-11月月报.txt'), 'utf8')
check('requirement has 8 rules', (requirement.match(/^\d+\. /gm) ?? []).length >= 8)
check('requirement names units', requirement.includes('万元') && requirement.includes('保留一位小数'))

const profile = readFileSync(join(DIR, 'profile-综合处副主任.md'), 'utf8')
check('profile sheet has fields', ['档案名称', '角色定位', '单位/部门', '背景', '职责范围', '写作风格', '约束与禁忌'].every(field => profile.includes(field)))
check('profile sheet has a second profile', profile.includes('测试档案 · 项目负责人'))

// ---- portable profile files (importable)
const singleProfile = JSON.parse(readFileSync(join(DIR, 'profile-综合处副主任.profile.json'), 'utf8'))
check('single profile JSON parses', singleProfile.format === 'dsh-file-filling-profile' && singleProfile.version === 1)
check('single profile has every field', ['name', 'role', 'organization', 'background', 'responsibilities', 'style', 'constraints'].every(key => singleProfile.profile[key] !== undefined))
check('single profile has no ids', singleProfile.profile.id === undefined && singleProfile.profile.createdAt === undefined)

const bundleProfiles = JSON.parse(readFileSync(join(DIR, 'profiles-两个测试档案.profile.json'), 'utf8'))
check('bundle holds two profiles', Array.isArray(bundleProfiles.profiles) && bundleProfiles.profiles.length === 2)
check('bundle profiles are named', bundleProfiles.profiles.every(item => typeof item.name === 'string' && item.name !== ''))
check('bundle profiles have constraints', bundleProfiles.profiles.every(item => Array.isArray(item.constraints) && item.constraints.length > 0))

// Both files must import through the real service.
const importRoot = resolve('dev/out/fixture-import')
rmSync(importRoot, { recursive: true, force: true })
mkdirSync(importRoot, { recursive: true })
const importService = new FileFillingService({ dataDir: importRoot, config: { autoRegisterSkills: false } })
const fromSingle = importService.importProfiles({ path: join(DIR, 'profile-综合处副主任.profile.json') })
check('single file imports', fromSingle.count === 1 && fromSingle.imported[0].name === '测试档案 · 综合处副主任')
const fromBundle = importService.importProfiles({ path: join(DIR, 'profiles-两个测试档案.profile.json') })
check('bundle file imports both', fromBundle.count === 2)
check('bundle collision suffixed', fromBundle.imported[0].name === '测试档案 · 综合处副主任 (2)', fromBundle.imported[0].name)
check('imported constraints kept', Object.values(importService.db.profiles)[0].constraints.length === 4)
rmSync(importRoot, { recursive: true, force: true })

const guide = readFileSync(join(DIR, 'README-手动测试指南.md'), 'utf8')
check('guide lists every fixture', files.every(name => name.startsWith('README') || guide.includes(name.replace(/\.\w+$/, '').slice(0, 4))))
check('guide covers the fork test', guide.includes('分叉'))
check('guide covers recognition', guide.includes('模板识别'))
check('guide covers profile import', guide.includes('导入档案'))
check('guide covers duplicate', guide.includes('复制档案'))

// ---- Python can open the Office files it produced
const script = `
import sys, json, docx, openpyxl
out = {}
d = docx.Document(sys.argv[1])
out['docx_paras'] = len(d.paragraphs)
out['docx_tables'] = len(d.tables)
wb = openpyxl.load_workbook(sys.argv[2])
out['xlsx_sheets'] = wb.sheetnames
out['xlsx_merged'] = len(wb[wb.sheetnames[0]].merged_cells.ranges)
wb2 = openpyxl.load_workbook(sys.argv[3])
out['data_sheets'] = wb2.sheetnames
print(json.dumps(out, ensure_ascii=False))
`
const result = spawnSync(PYTHON, ['-c', script,
  join(DIR, '模板-部门工作月报.docx'),
  join(DIR, '模板-采购清单.xlsx'),
  join(DIR, '参考数据-11月.xlsx'),
], { encoding: 'utf8', env: { ...process.env, PYTHONIOENCODING: 'utf-8', PYTHONUTF8: '1' } })
if (result.status !== 0) {
  check('python opens the fixtures', false, result.stderr ?? '')
} else {
  const parsed = JSON.parse(String(result.stdout).trim())
  check('python opens the monthly docx', parsed.docx_paras > 5 && parsed.docx_tables >= 1, JSON.stringify(parsed))
  check('python opens the purchase xlsx', parsed.xlsx_sheets.length === 2 && parsed.xlsx_merged >= 2, JSON.stringify(parsed.xlsx_sheets))
  check('python opens the data xlsx', parsed.data_sheets.length === 2, JSON.stringify(parsed.data_sheets))
}

console.log(failures === 0 ? '\nPASS fixtures verified' : `\nFAIL ${failures} checks`)
process.exit(failures === 0 ? 0 : 1)
