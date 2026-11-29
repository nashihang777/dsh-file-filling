/**
 * Host smoke test: profiles, path-only template/input references, agent-submitted
 * version, review mark, persistence — and that nothing is copied into the data
 * directory except generated outputs.
 */
import { existsSync, mkdirSync, readdirSync, rmSync, writeFileSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { buildDocx } from '../lib/docx.js'
import { FileFillingService } from '../lib/service.js'

const root = resolve('dev/out/service-smoke')
const userDir = resolve('dev/out/user-files')
rmSync(root, { recursive: true, force: true })
rmSync(userDir, { recursive: true, force: true })
mkdirSync(root, { recursive: true })
mkdirSync(userDir, { recursive: true })

let failures = 0
function check(label, condition, detail = '') {
  if (condition) console.log(`PASS ${label}`)
  else { failures += 1; console.log(`FAIL ${label}${detail ? ` - ${detail}` : ''}`) }
}

const service = new FileFillingService({ dataDir: root, config: { autoRegisterSkills: false } })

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

// Template lives in the user's own folder, outside the plugin data directory.
const templateDocx = buildDocx({
  title: '月度统计表',
  blocks: [
    { type: 'p', text: '填报单位：{{unit}}' },
    { type: 'p', text: '填报人：{{name}}' },
    { type: 'table', header: ['项目', '数量', '金额（万元）'], rows: [['人员', '{{people}}', '{{amount}}'], ['合计', '', '{{total}}']] },
  ],
})
const templatePath = join(userDir, '月度统计表.docx')
writeFileSync(templatePath, templateDocx)

const inspected = service.inspectTemplatePath(templatePath)
check('template inspected by path', inspected.ok === true && inspected.kind === 'docx')
check('placeholders detected live', inspected.placeholders.length >= 4, JSON.stringify(inspected.placeholders))

const task = service.createTask({ name: '2026 年 11 月月报', categoryId: 'daily-stats', profileId: profile.profileId })
check('task created without templates', Array.isArray(service.getTask(task.taskId).templates) && service.getTask(task.taskId).templates.length === 0)

const added = service.addTaskTemplate(task.taskId, { path: templatePath })
check('template reference added', added.ok === true && added.template.path === templatePath)
check('template stored as path only', JSON.stringify(service.getTask(task.taskId).templates).includes('{{unit}}') === false)

const requirementPath = join(userDir, '要求.txt')
writeFileSync(requirementPath, '按月度口径填写，人员数为期末数，金额单位万元，保留一位小数。')
const input = service.addTaskInput(task.taskId, { path: requirementPath, kind: 'requirement' })
check('input reference added', typeof input.inputId === 'string')
const storedInput = service.getTask(task.taskId).inputs[0]
check('input keeps its own path', storedInput.path === requirementPath)
check('input has no copied text', storedInput.text === undefined)
check('no file copies under tasks dir', existsSync(join(root, 'tasks', task.taskId, 'inputs')) === false)
check('no templates dir', existsSync(join(root, 'templates')) === false)

const agentDocx = buildDocx({
  title: '2026 年 11 月月报',
  blocks: [
    { type: 'p', text: '一、总体情况' },
    { type: 'p', text: '截至 2026 年 11 月末，本单位人员 128 人，本期金额合计 356.8 万元。' },
    { type: 'table', header: ['项目', '数量', '金额（万元）'], rows: [['人员', '128', '—'], ['合计', '128', '356.8']] },
  ],
})
const agentPath = join(userDir, 'agent-v1.docx')
writeFileSync(agentPath, agentDocx)

const submitted = service.submitAgentVersion(task.taskId, {
  files: [agentPath],
  summary: '按参考数据生成首版',
  changes: ['填写人员与金额', '增加合计行'],
})
check('version submitted', submitted.ok === true && submitted.versionNumber === 1)
const versionId = submitted.versionId
const detail = service.versionDetail(task.taskId, versionId)
check('preview has blocks', detail.version.preview.blocks.length > 0)
check('preview text contains 128', detail.version.preview.text.includes('128'))

const mark = service.addMark(task.taskId, {
  versionId,
  blockId: detail.version.preview.blocks.find(block => block.type === 'p')?.id ?? detail.version.preview.blocks[0].id,
  quote: '128',
  category: 'info-error',
  note: '应为 129 人',
})
check('mark added', mark.ok === true && mark.mark.note.includes('129'))

const snapshot = service.snapshot(task.taskId)
check('snapshot has task detail', snapshot.task?.id === task.taskId)
check('snapshot exposes template path', snapshot.task.templates[0]?.path === templatePath)
check('snapshot has no template library', snapshot.templates === undefined)
check('snapshot input is not missing', snapshot.task.inputs[0]?.missing === false)

// Only generated output files may live under the data directory.
const dataEntries = readdirSync(root).sort()
check('data dir holds only db.json and tasks', JSON.stringify(dataEntries) === JSON.stringify(['db.json', 'tasks']), dataEntries.join(','))

const reopened = new FileFillingService({ dataDir: root, config: { autoRegisterSkills: false } })
const reopenedTask = reopened.snapshot(task.taskId).task
check('task persisted', reopenedTask?.id === task.taskId)
check('version persisted', reopenedTask?.versions.length === 1)
check('mark persisted', reopenedTask?.marks.length === 1)
check('template reference persisted', reopenedTask?.templates[0]?.path === templatePath)

console.log(failures === 0 ? '\nPASS service smoke complete' : `\nFAIL ${failures} checks`)
process.exit(failures === 0 ? 0 : 1)
