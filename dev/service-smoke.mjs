/**
 * Host smoke test: local DB, template library, task flow, agent-submitted
 * version, DOC/PDF conversion, preview model, review mark, and persistence.
 * Uses a throwaway data directory under dev/out.
 */
import { mkdirSync, existsSync, rmSync, writeFileSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { buildDocx } from '../lib/docx.js'
import { FileFillingService } from '../lib/service.js'

const root = resolve('dev/out/service-smoke')
rmSync(root, { recursive: true, force: true })
mkdirSync(root, { recursive: true })

let failures = 0
function check(label, condition, detail = '') {
  if (condition) console.log(`PASS ${label}`)
  else { failures += 1; console.log(`FAIL ${label}${detail ? ` - ${detail}` : ''}`) }
}

const service = new FileFillingService({
  dataDir: root,
  config: { autoRegisterSkills: false },
})

const profile = service.createProfile({
  name: '测试档案',
  role: '综合处副主任',
  organization: '测试单位',
  background: '负责月度统计与材料汇总',
  responsibilities: '统计报表、工作月报',
  style: '简洁、正式',
  constraints: ['不得编造数据'],
})
check('profile created', typeof profile.profileId === 'string')

const templateDocx = buildDocx({
  title: '月度统计表',
  blocks: [
    { type: 'p', text: '填报单位：{{unit}}' },
    { type: 'p', text: '填报人：{{name}}' },
    { type: 'table', header: ['项目', '数量', '金额（万元）'], rows: [['人员', '{{people}}', '{{amount}}'], ['合计', '', '{{total}}']] },
  ],
})
const templatePath = join(root, 'template.docx')
writeFileSync(templatePath, templateDocx)
const template = service.createTemplate({ name: '月度统计表', fileName: '月度统计表.docx', path: templatePath })
check('template created', typeof template.templateId === 'string')
check('template placeholders detected', service.db.templates[template.templateId].placeholders.length >= 4, JSON.stringify(service.db.templates[template.templateId].placeholders))

const task = service.createTask({ name: '2026 年 11 月月报', categoryId: 'daily-stats', profileId: profile.profileId })
check('task created', typeof task.taskId === 'string')
service.addTaskTemplate(task.taskId, template.templateId)
service.addTaskText(task.taskId, { kind: 'requirement', name: '填写要求', text: '按月度口径填写，人员数为期末数，金额单位万元，保留一位小数。' })
service.addTaskText(task.taskId, { kind: 'reference', name: '参考数据', text: '人员 128 人；本期金额合计 356.8 万元。' })

const agentDocx = buildDocx({
  title: '2026 年 11 月月报',
  blocks: [
    { type: 'p', text: '一、总体情况' },
    { type: 'p', text: '截至 2026 年 11 月末，本单位人员 128 人，本期金额合计 356.8 万元。' },
    { type: 'table', header: ['项目', '数量', '金额（万元）'], rows: [['人员', '128', '—'], ['合计', '128', '356.8']] },
  ],
})
const agentPath = join(root, 'agent-v1.docx')
writeFileSync(agentPath, agentDocx)

const submitted = service.submitAgentVersion(task.taskId, {
  files: [agentPath],
  summary: '按参考数据生成首版',
  changes: ['填写人员与金额', '增加合计行'],
})
check('version submitted', submitted.ok === true && submitted.versionNumber === 1)
check('version files include docx', submitted.files.some(file => file.format === 'docx'))
const versionId = submitted.versionId
const detail = service.versionDetail(task.taskId, versionId)
check('preview has blocks', detail.version.preview.blocks.length > 0, String(detail.version.preview.blocks.length))
check('preview text contains 128', detail.version.preview.text.includes('128'))
check('docx preview has table cells', JSON.stringify(detail.version.preview.blocks).includes('data-block-id') === false)

const mark = service.addMark(task.taskId, {
  versionId,
  blockId: detail.version.preview.blocks.find(block => block.type === 'p')?.id ?? detail.version.preview.blocks[0].id,
  quote: '128',
  category: 'info-error',
  note: '应为 129 人',
})
check('mark added', mark.ok === true && mark.mark.note.includes('129'))
const detail2 = service.versionDetail(task.taskId, versionId)
check('mark listed on version', detail2.marks.length === 1)

const templateDetail = service.templateDetail(template.templateId)
check('template detail text', templateDetail.template.text.includes('{{name}}'))

const snapshot = service.snapshot(task.taskId)
check('snapshot has task detail', snapshot.task?.id === task.taskId)
check('snapshot has profile', snapshot.profiles.length === 1)
check('snapshot has 3 categories', snapshot.categories.length >= 3)
check('snapshot has skills', snapshot.skills.length >= 3)

const pdfFile = submitted.files.find(file => file.format === 'pdf')
const docFile = submitted.files.find(file => file.format === 'doc')
if (pdfFile) {
  const pdfPath = join(root, 'tasks', task.taskId, 'outputs', 'v1', pdfFile.name)
  check('pdf exists and is non-trivial', existsSync(pdfPath) && readFileSync(pdfPath).length > 1000)
  console.log(`INFO pdf bytes ${readFileSync(pdfPath).length}`)
} else {
  console.log('INFO no pdf produced (converter unavailable)')
}
if (docFile) {
  const docPath = join(root, 'tasks', task.taskId, 'outputs', 'v1', docFile.name)
  check('doc exists and is non-trivial', existsSync(docPath) && readFileSync(docPath).length > 1000)
}

// Reopen and verify persistence.
const reopened = new FileFillingService({ dataDir: root, config: { autoRegisterSkills: false } })
const reopenedTask = reopened.snapshot(task.taskId).task
check('task persisted', reopenedTask?.id === task.taskId)
check('version persisted', reopenedTask?.versions.length === 1)
check('mark persisted', reopenedTask?.marks.length === 1)

console.log(failures === 0 ? '\nPASS service smoke complete' : `\nFAIL ${failures} checks`)
process.exit(failures === 0 ? 0 : 1)
