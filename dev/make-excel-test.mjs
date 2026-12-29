/**
 * Generate an Excel-focused manual test set.
 *
 * The plugin's XLSX path has to survive real workbooks, not tidy ones: merged
 * title blocks, shaded headers, live SUM formulas, number formats, several
 * worksheets, deadlines that are real dates, and cells that must NOT be touched
 * (formulas, labels, notes). This writes one workbook per situation so a hand
 * test can check each behaviour on its own instead of guessing from one file.
 *
 * Usage: node dev/make-excel-test.mjs
 * Requires Python with openpyxl (set DSH_PYTHON if `python` is not it).
 */
import { closeSync, existsSync, mkdirSync, openSync, readdirSync, rmSync, statSync, unlinkSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { spawnSync } from 'node:child_process'

const OUT = resolve('excel-test')
const PYTHON = process.env.DSH_PYTHON || process.env.PYTHON || 'python'

/**
 * Refuse to start if something in the target folder is open in Excel/WPS.
 *
 * Regenerating deletes the old files first, so a single locked workbook would leave
 * a half-written set and a confusing EPERM halfway through. This checks every
 * existing file before touching anything and says which one to close.
 */
function assertNothingLocked() {
  if (!existsSync(OUT)) return
  const locked = []
  for (const name of readdirSync(OUT)) {
    const path = join(OUT, name)
    try {
      if (!statSync(path).isFile()) continue
      closeSync(openSync(path, 'r+'))
    } catch {
      locked.push(name)
    }
  }
  if (locked.length > 0) {
    console.error('这些文件正被其他程序打开（Excel / WPS），请先关闭再重跑：')
    for (const name of locked) console.error(`  - ${name}`)
    process.exit(2)
  }
}

assertNothingLocked()

// Clear the folder file by file so a stray subdirectory cannot abort the run.
if (existsSync(OUT)) {
  for (const name of readdirSync(OUT)) {
    const path = join(OUT, name)
    try {
      if (statSync(path).isDirectory()) rmSync(path, { recursive: true, force: true })
      else unlinkSync(path)
    } catch (error) {
      console.error(`无法删除 ${name}：${String(error?.message ?? error)}`)
      process.exit(2)
    }
  }
} else {
  mkdirSync(OUT, { recursive: true })
}

const written = []

function write(name, content) {
  const path = join(OUT, name)
  writeFileSync(path, content, 'utf8')
  written.push(path)
  return path
}

// ---------------------------------------------------------------- text assets

const profileMarkdown = `# 测试档案 · 统计员

| 字段 | 值 |
| --- | --- |
| 名称 | 测试档案 · 统计员 |
| 角色 | 综合统计岗，负责月度台账汇总与上报 |
| 单位 | 示例单位计划财务处 |
| 背景 | 本人在计划财务处做统计 6 年，天天和表格打交道；习惯先把口径对齐再汇总，数字对不上宁可空着也不倒推。 |
| 职责 | 月度统计报表、台账维护、季度分析、上级临时报表 |
| 写作风格 | 只写数字与事实，不写形容词；单位与小数位按表头要求；不使用第一人称。 |
| 约束 | 不得编造数据 / 金额单位统一为万元且保留两位小数 / 百分比保留一位小数 / 合计必须与明细相符 / 不出现「AI」「根据您提供」等字样 |

## 用法

在「档案」页点「新建档案」，照上表逐项填；或点「导入档案」选 \`profile-统计员.profile.json\`。
`

const profileJson = {
  format: 'dsh-file-filling-profile',
  version: 1,
  profile: {
    name: '测试档案 · 统计员',
    role: '综合统计岗，负责月度台账汇总与上报',
    organization: '示例单位计划财务处',
    background: '本人在计划财务处做统计 6 年，天天和表格打交道；习惯先把口径对齐再汇总，数字对不上宁可空着也不倒推。',
    responsibilities: '月度统计报表、台账维护、季度分析、上级临时报表',
    style: '只写数字与事实，不写形容词；单位与小数位按表头要求；不使用第一人称。',
    constraints: [
      '不得编造数据',
      '金额单位统一为万元且保留两位小数',
      '百分比保留一位小数',
      '合计必须与明细相符',
      '不出现「AI」「根据您提供」等字样',
    ],
  },
}

const requirementText = `示例单位计划财务处
关于报送 2025 年 12 月统计报表的通知

各科室：

一、报送范围
1. 月度统计报表（模板-月度统计报表.xlsx）
2. 项目台账（模板-项目台账（无占位符）.xlsx）
3. 部门预算执行表（模板-多工作表-部门预算.xlsx）

二、口径要求
1. 金额单位一律为万元，保留两位小数；百分比保留一位小数。
2. 人员数为期末在岗数，不含借调与实习生。
3. 「本月」指 2025-12-01 至 2025-12-31；跨月事项按完成时间归属。
4. 合计行必须与明细逐项相符，不得倒推。上游没给的数据写「待补充」，不要估算。

三、格式要求
1. 不要改动工作表名称、表头文字、合并单元格与公式。
2. 只在预留的空白单元格内填写；备注说明写在「备注」列。
3. 数字不要写成文本，金额不要带千分位。

四、时间
12 月报表请于 2026 年 1 月 5 日 17:00 前反馈至计划财务处。

计划财务处
2025 年 12 月 28 日
`

write('profile-统计员.md', profileMarkdown)
write('profile-统计员.profile.json', `${JSON.stringify(profileJson, null, 2)}\n`)
write('填写要求-12月报表通知.txt', requirementText)

// ------------------------------------------------------------- the workbooks

const pythonScript = String.raw`
import json, os, sys
from openpyxl import Workbook
from openpyxl.styles import Font, PatternFill, Alignment, Border, Side
from openpyxl.utils import get_column_letter

out = sys.argv[1]

THIN = Side(style='thin', color='FFB7BEC9')
BOX = Border(left=THIN, right=THIN, top=THIN, bottom=THIN)
HEAD_FILL = PatternFill('solid', fgColor='FFE8EDF6')
NOTE_FILL = PatternFill('solid', fgColor='FFFFF6E0')
CENTER = Alignment(horizontal='center', vertical='center', wrap_text=True)
LEFT = Alignment(horizontal='left', vertical='center', wrap_text=True)


def title_row(ws, row, text, last_col):
    """Merged, bold, centred title across the table width."""
    ws.merge_cells(start_row=row, start_column=1, end_row=row, end_column=last_col)
    cell = ws.cell(row=row, column=1, value=text)
    cell.font = Font(name='微软雅黑', size=14, bold=True)
    cell.alignment = CENTER
    ws.row_dimensions[row].height = 30


def header_row(ws, row, headers):
    for index, text in enumerate(headers, start=1):
        cell = ws.cell(row=row, column=index, value=text)
        cell.font = Font(name='微软雅黑', size=10, bold=True)
        cell.fill = HEAD_FILL
        cell.alignment = CENTER
        cell.border = BOX
    ws.row_dimensions[row].height = 28


def widths(ws, mapping):
    for letter, width in mapping.items():
        ws.column_dimensions[letter].width = width


# =====================================================================
# 1. 占位符模板：表格带合并标题、表头底色、合计行公式
# =====================================================================
wb = Workbook()
ws = wb.active
ws.title = '月度统计报表'

title_row(ws, 1, '示例单位计划财务处月度统计报表', 6)
ws.merge_cells('A2:C2')
ws['A2'] = '填报单位：{{填报单位}}'
ws['A2'].font = Font(name='微软雅黑', size=10)
ws.merge_cells('D2:F2')
ws['D2'] = '统计期间：{{统计期间}}'
ws['D2'].font = Font(name='微软雅黑', size=10)

header_row(ws, 3, ['指标名称', '本月数', '上月数', '本年累计', '环比(%)', '备注'])
# 环比 can be derived from 上月数, which the reference workbook supplies; 同比 would
# need last year's same month, which nothing provides, so the column would be
# unanswerable.
rows = [
    ('受理事项（项）', '{{本月受理}}', '{{上月受理}}', '{{本年受理}}', '{{受理环比}}', ''),
    ('办结事项（项）', '{{本月办结}}', '{{上月办结}}', '{{本年办结}}', '{{办结环比}}', ''),
    ('在办事项（项）', '{{本月在办}}', '{{上月在办}}', '—', '{{在办环比}}', '存量指标，不累加'),
    ('合同金额（万元）', '{{本月金额}}', '{{上月金额}}', '{{本年金额}}', '{{金额环比}}', ''),
    ('期末在岗人数（人）', '{{本月人数}}', '{{上月人数}}', '—', '{{人数环比}}', '期末数，不累加'),
]
for offset, values in enumerate(rows):
    row = 4 + offset
    for index, value in enumerate(values, start=1):
        cell = ws.cell(row=row, column=index, value=value)
        cell.border = BOX
        cell.alignment = LEFT if index in (1, 6) else CENTER
        cell.font = Font(name='微软雅黑', size=10)
        if index in (2, 3, 4):
            cell.number_format = '#,##0.00'
        if index == 5:
            cell.number_format = '0.0'

total_row = 9
# Only the 项 rows are additive: summing 项 with 万元 and 人 would be meaningless.
ws.cell(row=total_row, column=1, value='合计（仅事项数）')
ws.cell(row=total_row, column=2, value='=SUM(B4:B6)')
ws.cell(row=total_row, column=3, value='=SUM(C4:C6)')
ws.cell(row=total_row, column=6, value='金额与人数不参与合计')
for col in range(1, 7):
    cell = ws.cell(row=total_row, column=col)
    cell.border = BOX
    cell.font = Font(name='微软雅黑', size=10, bold=True)
    cell.fill = HEAD_FILL
    cell.alignment = CENTER if col in (2, 3, 4, 5) else LEFT
    if col in (2, 3):
        cell.number_format = '#,##0.00'

note = ws.cell(row=11, column=1, value='填表说明：金额单位为万元，保留两位小数；百分比保留一位小数；人员数为期末在岗数。')
note.font = Font(name='微软雅黑', size=9, color='FF6B7280')
note.alignment = LEFT
note.fill = NOTE_FILL
ws.merge_cells('A11:F11')

widths(ws, {'A': 22, 'B': 14, 'C': 14, 'D': 14, 'E': 12, 'F': 22})
ws.freeze_panes = 'A4'
wb.save(os.path.join(out, '模板-月度统计报表.xlsx'))

# =====================================================================
# 2. 无占位符模板：真实下发台账，只有空白格要填
# =====================================================================
wb = Workbook()
ws = wb.active
ws.title = '项目台账'

title_row(ws, 1, '在建项目进度台账（2025 年 12 月）', 8)

meta = [('填报单位：', '', '填报人：', '', '报送日期：', '')]
ws.cell(row=2, column=1, value=meta[0][0]).font = Font(name='微软雅黑', size=10)
ws.merge_cells('B2:C2')
ws.cell(row=2, column=4, value='填报人：').font = Font(name='微软雅黑', size=10)
ws.merge_cells('E2:F2')
ws.cell(row=2, column=7, value='报送日期：').font = Font(name='微软雅黑', size=10)
ws.cell(row=2, column=8, value='').number_format = 'yyyy-mm-dd'

header_row(ws, 3, ['序号', '项目名称', '项目负责人', '合同金额（万元）', '本月完成额', '本年累计完成额', '进度(%)', '备注'])

# Six blank data rows, one per project in the reference workbook. 进度 is a formula,
# so it must be computed by Excel rather than written by the agent.
DATA_ROWS = range(4, 10)
for row in DATA_ROWS:
    ws.cell(row=row, column=1, value=row - 3).alignment = CENTER
    for col in range(1, 9):
        cell = ws.cell(row=row, column=col)
        cell.border = BOX
        cell.font = Font(name='微软雅黑', size=10)
        if col in (4, 5, 6):
            cell.number_format = '#,##0.00'
            cell.alignment = CENTER
        elif col == 7:
            # (本年累计完成额 / 合同金额) * 100, guarded against a zero contract.
            cell.value = f'=IF(D{row}=0,0,F{row}/D{row}*100)'
            cell.number_format = '0.0'
            cell.alignment = CENTER
        elif col in (2, 8):
            cell.alignment = LEFT

ws.cell(row=10, column=1, value='合计')
ws.cell(row=10, column=4, value='=SUM(D4:D9)')
ws.cell(row=10, column=5, value='=SUM(E4:E9)')
ws.cell(row=10, column=6, value='=SUM(F4:F9)')
for col in range(1, 9):
    cell = ws.cell(row=10, column=col)
    cell.border = BOX
    cell.fill = HEAD_FILL
    cell.font = Font(name='微软雅黑', size=10, bold=True)
    cell.alignment = CENTER
    if col in (4, 5, 6):
        cell.number_format = '#,##0.00'

ws.cell(row=12, column=1, value='说明：序号、表头、合计行与「进度」列都不要改动；只在空白的明细单元格填写；上游未提供的数据填「待补充」。').font = Font(name='微软雅黑', size=9, color='FF6B7280')
ws.merge_cells('A12:H12')

widths(ws, {'A': 6, 'B': 26, 'C': 12, 'D': 16, 'E': 14, 'F': 16, 'G': 10, 'H': 20})
ws.freeze_panes = 'A4'
wb.save(os.path.join(out, '模板-项目台账（无占位符）.xlsx'))

# =====================================================================
# 3. 多工作表：封面 + 明细（合并单元格与公式）+ 填表说明
# =====================================================================
wb = Workbook()

cover = wb.active
cover.title = '封面'
cover.merge_cells('B2:F2')
cell = cover['B2']
cell.value = '示例单位计划财务处部门预算执行表'
cell.font = Font(name='微软雅黑', size=16, bold=True)
cell.alignment = CENTER
cover.row_dimensions[2].height = 34

fields = [
    ('填报单位', '预算科目', '金额（万元）'),
]
header_row(cover, 4, ['填报单位', '预算科目', '负责人', '金额（万元）', '说明'])
for row, values in enumerate([
    ('{{填报单位}}', '{{预算科目}}', '{{负责人}}', '{{金额}}', '{{说明}}'),
], start=5):
    for index, value in enumerate(values, start=1):
        cell = cover.cell(row=row, column=index, value=value)
        cell.border = BOX
        cell.font = Font(name='微软雅黑', size=10)
        cell.alignment = CENTER if index != 5 else LEFT
cover.cell(row=7, column=1, value='本表由计划财务处下发，请勿改动表头、合并单元格与公式。').font = Font(name='微软雅黑', size=9, color='FF6B7280')
cover.merge_cells('A7:E7')
widths(cover, {'A': 18, 'B': 18, 'C': 12, 'D': 14, 'E': 28})

detail = wb.create_sheet('预算明细')
title_row(detail, 1, '部门预算执行明细', 6)
header_row(detail, 2, ['预算科目', '年初预算', '上月累计支出', '本月支出', '本年累计支出', '执行率(%)', '备注'])
# 年初预算 and 上月累计支出 are given; the agent fills 本月支出; the last two columns
# are real formulas so the sheet stays consistent when the filled values change.
detail_rows = [
    ('人员经费', 1200.00, 744.00, '', '=C3+D3', '=IF(B3=0,0,E3/B3*100)', ''),
    ('公用经费', 480.50, 264.28, '', '=C4+D4', '=IF(B4=0,0,E4/B4*100)', ''),
    ('专项经费', 960.00, 393.60, '', '=C5+D5', '=IF(B5=0,0,E5/B5*100)', ''),
]
for offset, values in enumerate(detail_rows):
    row = 3 + offset
    for index, value in enumerate(values, start=1):
        cell = detail.cell(row=row, column=index, value=value)
        cell.border = BOX
        cell.font = Font(name='微软雅黑', size=10)
        cell.alignment = LEFT if index in (1, 7) else CENTER
        if index in (2, 3, 4, 5):
            cell.number_format = '#,##0.00'
        if index == 6:
            cell.number_format = '0.0'

detail.cell(row=6, column=1, value='合计')
detail.cell(row=6, column=2, value='=SUM(B3:B5)')
detail.cell(row=6, column=3, value='=SUM(C3:C5)')
detail.cell(row=6, column=4, value='=SUM(D3:D5)')
detail.cell(row=6, column=5, value='=SUM(E3:E5)')
detail.cell(row=6, column=6, value='=IF(B6=0,0,E6/B6*100)')
for col in range(1, 8):
    cell = detail.cell(row=6, column=col)
    cell.border = BOX
    cell.fill = HEAD_FILL
    cell.font = Font(name='微软雅黑', size=10, bold=True)
    cell.alignment = CENTER
    if col in (2, 3, 4, 5):
        cell.number_format = '#,##0.00'
    if col == 6:
        cell.number_format = '0.0'

widths(detail, {'A': 18, 'B': 14, 'C': 14, 'D': 16, 'E': 12, 'F': 24})
detail.freeze_panes = 'A3'

notes = wb.create_sheet('填表说明')
for index, line in enumerate([
    '一、金额单位一律为万元，保留两位小数。',
    '二、执行率 = 本年累计支出 / 年初预算 × 100，保留一位小数，由公式自动计算。',
    '三、本年累计支出 = 上月累计支出 + 本月支出，由公式自动计算，不要手工改写。',
    '四、只需填写「本月支出」列；其余单元格由公式计算或已由下发方填好。',
], start=1):
    cell = notes.cell(row=index, column=1, value=line)
    cell.font = Font(name='微软雅黑', size=10)
    cell.alignment = LEFT
notes.column_dimensions['A'].width = 78

wb.save(os.path.join(out, '模板-多工作表-部门预算.xlsx'))

# =====================================================================
# 4. 参考数据：三个数据 sheet，每个模板都能从这里取到所需数据
# =====================================================================
wb = Workbook()

metrics = wb.active
metrics.title = '指标'
# Deliberately no 环比 column: it must be derived from 上月数, which is the point of
# testing derivation rather than copying.
header_row(metrics, 1, ['指标名称', '上月数', '本月数', '本年累计'])
metric_rows = [
    ('受理事项（项）', 112, 128, 1436),
    ('办结事项（项）', 71, 79, 1205),
    ('在办事项（项）', 5, 3, '—'),
    ('合同金额（万元）', 812.40, 960.20, 10892.10),
    ('期末在岗人数（人）', 127, 128, '—'),
]
for offset, values in enumerate(metric_rows):
    row = 2 + offset
    for index, value in enumerate(values, start=1):
        cell = metrics.cell(row=row, column=index, value=value)
        cell.border = BOX
        cell.font = Font(name='微软雅黑', size=10)
        cell.alignment = LEFT if index == 1 else CENTER
        if index in (2, 3, 4) and isinstance(value, (int, float)):
            cell.number_format = '#,##0.00'
widths(metrics, {'A': 22, 'B': 14, 'C': 14, 'D': 16})

budget = wb.create_sheet('科目支出')
# Matches 模板-多工作表-部门预算: 上年累计 is given so 本年累计 = 上月累计 + 本月支出
# can be computed, and 年初预算 lives in the template itself.
header_row(budget, 1, ['预算科目', '上月累计支出', '本月支出', '备注'])
budget_rows = [
    ('人员经费', 744.00, 96.50, ''),
    ('公用经费', 264.28, 42.30, ''),
    ('专项经费', 393.60, 78.40, ''),
]
for offset, values in enumerate(budget_rows):
    row = 2 + offset
    for index, value in enumerate(values, start=1):
        cell = budget.cell(row=row, column=index, value=value)
        cell.border = BOX
        cell.font = Font(name='微软雅黑', size=10)
        cell.alignment = LEFT if index in (1, 4) else CENTER
        if index in (2, 3):
            cell.number_format = '#,##0.00'
widths(budget, {'A': 18, 'B': 16, 'C': 14, 'D': 24})

projects = wb.create_sheet('项目')
# Six projects, matching the six blank rows of 模板-项目台账（无占位符）.
header_row(projects, 1, ['序号', '项目名称', '项目负责人', '合同金额（万元）', '本月完成额', '本年累计完成额'])
project_rows = [
    (1, '设备安装调试', '王强', 320.00, 46.80, 268.40),
    (2, '专项检查整改', '李敏', 85.50, 12.30, 79.10),
    (3, '业务培训', '赵磊', 24.00, 4.00, 21.50),
    (4, '年度预算调整', '陈静', 46.20, 8.60, 38.90),
    (5, '信息化平台升级', '周涛', 188.00, 31.40, 152.70),
    (6, '档案数字化', '孙悦', 62.50, 9.80, 51.30),
]
for offset, values in enumerate(project_rows):
    row = 2 + offset
    for index, value in enumerate(values, start=1):
        cell = projects.cell(row=row, column=index, value=value)
        cell.border = BOX
        cell.font = Font(name='微软雅黑', size=10)
        cell.alignment = LEFT if index == 2 else CENTER
        if index in (4, 5, 6):
            cell.number_format = '#,##0.00'
widths(projects, {'A': 6, 'B': 22, 'C': 12, 'D': 16, 'E': 14, 'F': 16})

texts = wb.create_sheet('文字材料')
header_row(texts, 1, ['栏目', '内容'])
material = [
    ('本月主要进展', '完成设备安装与单机调试；配合上级专项检查，12 项问题全部闭环；组织 2 期业务培训，覆盖 46 人次。'),
    ('存在问题', '部分项目进度滞后，主要原因是外部审批环节用时超出预期（平均 23 天，计划 15 天）；个别岗位人员尚未到位。'),
    ('下一步计划', '加强重点项目调度，按周跟踪关键节点；推进未到位岗位的人员招聘与交接；做好年度总结准备。'),
    ('统计期间', '2025-12-01 至 2025-12-31'),
]
for offset, (label, value) in enumerate(material):
    row = 2 + offset
    texts.cell(row=row, column=1, value=label).font = Font(name='微软雅黑', size=10, bold=True)
    texts.cell(row=row, column=1).alignment = CENTER
    texts.cell(row=row, column=1).border = BOX
    cell = texts.cell(row=row, column=2, value=value)
    cell.font = Font(name='微软雅黑', size=10)
    cell.alignment = LEFT
    cell.border = BOX
    texts.row_dimensions[row].height = 46
widths(texts, {'A': 16, 'B': 76})

wb.save(os.path.join(out, '参考数据-12月.xlsx'))

# =====================================================================
# 5. 陷阱工作簿：这些单元格绝对不能被改写
# =====================================================================
wb = Workbook()

trap = wb.active
trap.title = '不可改写区'
title_row(trap, 1, '边界情况测试（用于验证不会被误改）', 5)
header_row(trap, 2, ['类型', '内容', '说明', '', ''])

cases = [
    ('公式', '=1+1', '公式必须保留，不能被提取结果覆盖', False),
    ('公式引用', '=SUM(B2:B2)', '引用型公式同理', False),
    ('文本公式', '=SUM 是本季度口径', '以等号开头的文本：必须存成文本，不能被当公式执行', True),
    ('长文本', '这是一段很长的说明文字，用于验证单元格自动换行与渲染分栏的截断行为，内容本身没有实际意义，只是要足够长以便观察溢出。', '长文本不应被截断或改写', False),
    ('数字文本', '00123', '带前导零的编号：存成文本，前缀零不能丢', True),
    ('日期', '2025-12-31', '日期格式不应被转成数字序列', False),
    # 0.875 as a number (not "0.875"): the format must apply to a real number, or
    # Excel would show it as text and the test would prove nothing.
    ('百分数', 0.875, '百分比格式 87.5% 不应变成 0.875', False),
    ('空值', None, '空单元格不应被写入任何内容', False),
]
for offset, (kind, content, memo, as_text) in enumerate(cases):
    row = 3 + offset
    trap.cell(row=row, column=1, value=kind).alignment = CENTER
    value_cell = trap.cell(row=row, column=2, value=content)
    if as_text and content is not None:
        # Excel would otherwise treat a leading "=" as a formula; forcing the string
        # type is the only way to keep the literal text.
        value_cell.data_type = 's'
    # Give the cell the number format its kind implies, so the preview has to honour
    # it rather than showing the raw value.
    if kind == '数字文本':
        value_cell.number_format = '@'
    elif kind == '日期':
        value_cell.number_format = 'yyyy-mm-dd'
    elif kind == '百分数':
        value_cell.number_format = '0.0%'
    value_cell.alignment = LEFT
    trap.cell(row=row, column=3, value=memo).alignment = LEFT
    for col in range(1, 4):
        cell = trap.cell(row=row, column=col)
        cell.border = BOX
        cell.font = Font(name='微软雅黑', size=10)
widths(trap, {'A': 12, 'B': 60, 'C': 34})

empty = wb.create_sheet('空工作表')
merges = wb.create_sheet('只有合并单元格')
merges.merge_cells('A1:D1')
merges['A1'] = '这一行是合并单元格，里面没有可填写的空位'
merges['A1'].alignment = CENTER
merges['A1'].font = Font(name='微软雅黑', size=11, bold=True)
merges.merge_cells('A3:B4')
merges['A3'] = '跨行合并'
merges['A3'].alignment = CENTER
widths(merges, {'A': 20, 'B': 20, 'C': 20, 'D': 20})

# Real workbooks often start the grid away from A1; the reader reports minRow/minCol
# and the editor has to address cells by their true reference.
offset = wb.create_sheet('偏移起始')
offset['C5'] = '项目'
offset['D5'] = '数量'
offset['C6'] = '办公用品'
offset['D6'] = 12
offset['C7'] = '耗材'
offset['D7'] = 8
offset['C8'] = '合计'
offset['D8'] = '=SUM(D6:D7)'
for row in range(5, 9):
    for col in (3, 4):
        cell = offset.cell(row=row, column=col)
        cell.border = BOX
        cell.font = Font(name='微软雅黑', size=10)
        cell.alignment = CENTER
offset['C5'].fill = HEAD_FILL
offset['D5'].fill = HEAD_FILL
widths(offset, {'A': 4, 'B': 4, 'C': 16, 'D': 12})

wb.save(os.path.join(out, '边界情况-不可改写.xlsx'))

print(json.dumps({'ok': True, 'out': out}, ensure_ascii=False))
`

const scriptPath = join(OUT, '_make.py')
writeFileSync(scriptPath, pythonScript, 'utf8')

const result = spawnSync(PYTHON, [scriptPath, OUT], {
  encoding: 'utf8',
  env: { ...process.env, PYTHONIOENCODING: 'utf-8', PYTHONUTF8: '1' },
})
rmSync(scriptPath, { force: true })

if (result.status !== 0) {
  console.error('python failed:')
  console.error(result.stderr ?? '')
  process.exit(1)
}

// ---------------------------------------------------------------- the guide

const guide = `# Excel 测试用例 · 手工测试指南

这套用例专门压 \`xlsx\` 通路：带占位符、无占位符、合并单元格、公式、多工作表，
以及一批**绝对不能被改写**的单元格。

## 文件清单

| 文件 | 用途 |
| --- | --- |
| 模板-月度统计报表.xlsx | 占位符模板：合并标题、表头底色、合计行 \`=SUM\` 公式、数字格式；「环比」需自己算 |
| 模板-项目台账（无占位符）.xlsx | **没有任何占位符**的真实台账：六行空白明细要填，「进度」是公式 |
| 模板-多工作表-部门预算.xlsx | 三个工作表：封面 / 预算明细（合并单元格 + 公式）/ 填表说明 |
| 参考数据-12月.xlsx | 四个 sheet：指标、科目支出、项目、文字材料——三个模板的数据都从这里取 |
| 边界情况-不可改写.xlsx | 陷阱：公式、以等号开头的文本、前导零编号、日期、百分数、空表、只有合并单元格、数据从 C5 开始的表 |
| 填写要求-12月报表通知.txt | 上级通知：口径、单位、小数位、时间 |
| profile-统计员.md / .profile.json | 测试档案（可直接导入） |
| README-Excel测试指南.md | 本文件 |

## 数据从哪来（模板 ↔ 参考数据对应表）

| 模板要填的东西 | 参考数据里的来源 |
| --- | --- |
| 月度统计报表：本月数 / 上月数 / 本年累计 | \`参考数据\` → **指标** sheet（同名指标行） |
| 月度统计报表：环比(%) | **算出来**：(本月数 − 上月数) ÷ 上月数 × 100，保留一位小数；参考数据里没有这一列 |
| 部门预算：本月支出（三个科目） | \`参考数据\` → **科目支出** sheet 的「本月支出」列 |
| 部门预算：本年累计支出 / 执行率 | **模板里的公式**，会自动算；不要手工写 |
| 项目台账：项目名称 / 负责人 / 合同金额 / 本月完成额 / 本年累计完成额 | \`参考数据\` → **项目** sheet，六行一一对应 |
| 项目台账：进度(%) | **模板里的公式**：本年累计完成额 ÷ 合同金额 × 100 |

> 参考数据里缺的数据，正确做法是写「待补充」，不要估算——这一点也在用例里验证。

## 准备

1. 「档案」→「导入档案」→ 选 \`profile-统计员.profile.json\`。
2. 准备好 \`参考数据-12月.xlsx\`（任务里作为参考信息加进去）。

## 用例一：占位符模板填写

新建任务「12 月月度统计」，类别选「日常统计类填表」，档案选统计员。

1. 模板：\`模板-月度统计报表.xlsx\`
2. 填写要求：\`填写要求-12月报表通知.txt\` → 点「解析」
3. 参考信息：\`参考数据-12月.xlsx\` → 点「解析」
4. 意向写：「按通知口径填写，数字只取参考数据；合计行保持公式。」

**预期**

- 生成格式只有 **XLSX 与 PDF**，DOCX/DOC 的勾选框消失；
- 渲染分栏以**表格**形式显示工作表，而不是纯文本；
- 所有 \`{{…}}\` 被替换，预览里搜不到 \`{{\`；
- 「填报单位 / 统计期间」这两个合并单元格里的文字被替换，**合并关系没有被拆开**；
- **环比一列是自己算的**：受理 14.3、办结 11.3、在办 −40.0、金额 18.2、人数 0.8（一位小数）；
- 「本年累计」与「备注」列里的 \`—\` 和「存量指标，不累加」**保持原样**，没有被改写成数字；
- 合计行仍是 \`=SUM(B4:B6)\` 与 \`=SUM(C4:C6)\`（只合计事项数）；预览里显示的是**计算结果**——占位符是文本、不参与求和，所以现在显示 0.00，这与 Excel 打开同一文件看到的一致；
- 金额列仍按两位小数显示，表头底色与边框还在。

## 用例二：无占位符模板（重点）

新建任务「项目台账汇总」，同类别同档案。

1. 模板：\`模板-项目台账（无占位符）.xlsx\`
2. 参考信息：\`参考数据-12月.xlsx\`
3. 意向：「按上报口径填这张台账，只填空白明细格；上游没给的数据写「待补充」，不要估算。」

**预期**

- 这份模板**一个占位符都没有**，点「检查」应显示 0 个占位符，但仍能填写；
- 智能体拿到的是每个单元格的位置（\`s0-r4-c2\` 这类 id），只写空白格；
- 「填报单位」「填报人」「报送日期」在标签右侧的空白格被填入；
- 序号列 1–6、表头、以及底部说明文字**没有被改动**；
- **六个空白行正好对应参考数据「项目」sheet 的六行**：项目名称、负责人、合同金额、本月完成额、本年累计完成额都要对上；
- 「进度」列是公式（\`=IF(D4=0,0,F4/D4*100)\`），**不要被写成数字**；空白行预览显示 \`0.0\`，与 Excel 一致；
- 合计行公式保留，且数值等于明细之和（合同 726.20 / 本月 112.90 / 本年 611.90）；
- 没给到的数据（例如某个项目缺负责人）是「待补充」，不是编出来的名字。

## 用例三：多工作表

新建任务「部门预算执行」。

1. 模板：\`模板-多工作表-部门预算.xlsx\`
2. 参考信息：\`参考数据-12月.xlsx\`（用到其中的「科目支出」sheet）
3. 意向：「只填「本月支出」这一列，其余公式与说明不要动。」

**预期**

- 渲染分栏顶部出现 **sheet 切换**（封面 / 预算明细 / 填表说明）；
- 每个工作表都能单独预览，表格宽度自适应；
- 「本月支出」填成 人员 96.50 / 公用 42.30 / 专项 78.40（来自参考数据）；
- 「本年累计支出」仍是 \`=C3+D3\` 这样的公式，预览里显示**算出来的钱**（840.50 / 306.58 / 472.00），而不是公式文本；
- 「执行率」仍是 \`=IF(B3=0,0,E3/B3*100)\` 公式；
- 合计行公式保留：年初预算 2640.50、上月累计 1401.88、本月支出 217.20、本年累计 1619.08、执行率 61.3；
- 填表说明这一页的文字原样保留。

> 判据只有一条：预览里的数与用 Excel 打开同一文件看到的一致，同时文件里的公式还在。渲染分栏只读不写，不会把公式改成死数字。

## 用例四：边界情况（不可改写区）

新建任务「边界测试」，模板选 \`边界情况-不可改写.xlsx\`。

**预期**

- 预览能正确显示 4 个工作表（含「空工作表」「只有合并单元格」与「偏移起始」）；
- **公式单元格显示计算结果**（与 Excel 一致）：\`=1+1\` 显示 2，\`=SUM(B2:B2)\` 显示 0；
  真正的验收点是生成后用 Excel 打开，公式本身必须还在；
- 「文本公式」那一行显示 \`=SUM 是本季度口径\`——它存成文本，不会被当公式执行；
- 「偏移起始」工作表的数据从 C5 开始，预览与填写都按真实单元格地址定位，不是从 A1 重新排序；
- 百分数显示 87.5%（按单元格的百分比格式），不是 0.875；
- 前导零编号显示 00123，不变成 123；
- 日期列显示为日期，不是序列号；
- 空工作表显示为空，不报错；
- **生成后重新打开文件，逐格核对上述单元格未被改写**。

## 用例五：异常输入

| 操作 | 预期 |
| --- | --- |
| 把 xlsx 改名成 .docx 再选为模板 | 明确报「不支持的文件类型」或提示格式不符，不崩溃 |
| 选一个正在被 Excel 打开的工作簿 | 能读取；写入时若被占用，给出可理解的错误（不是静默失败） |
| 模板被移动或删除后再生成 | 任务里模板标红，提示重新指定；历史版本仍在 |
| 参考数据工作簿为空 | 解析给出「没有可用数据」之类的结论，不编造 |

## 验收要点

1. **公式、合并单元格、样式、工作表名称**这四样，任何一次生成后都必须保持。
2. 只写空白格，不覆盖标签、表头、公式、说明文字。
3. 上游缺数据时写「待补充」，绝不估数。
4. 需要推导的（环比、进度、执行率）要么由公式算，要么按表头口径算，不能凭空给数。
5. 生成的 XLSX 用 Excel 打开无「需要修复」提示。
`

write('README-Excel测试指南.md', guide)

// ------------------------------------------------------------------ report

const rows = readdirSync(OUT)
  .filter(name => !name.startsWith('_'))
  .sort()
  .map((name) => {
    const size = statSync(join(OUT, name)).size
    return ` - ${name.padEnd(34)} ${String(size).padStart(7)} bytes`
  })

console.log(`Excel test set written to ${OUT}`)
console.log(rows.join('\n'))
console.log('')
console.log('Next: open the workbench, follow README-Excel测试指南.md')
console.log(`(${written.length} text assets + 5 workbooks)`)

if (!existsSync(join(OUT, '模板-月度统计报表.xlsx'))) {
  console.error('expected workbook missing')
  process.exit(1)
}
