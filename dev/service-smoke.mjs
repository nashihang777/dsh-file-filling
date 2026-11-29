/**
 * Host smoke test: profiles, path-only template/input references, the working
 * copy, timeline commits, marks and persistence — and that nothing is copied
 * into the data directory except generated outputs and version snapshots.
 */
import { existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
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
    { type: 'table', header: ['项目', '数量'], rows: [['人员', '{{people}}']] },
  ],
})
const templatePath = join(userDir, '月度统计表.docx')
writeFileSync(templatePath, templateDocx)

const inspected = service.inspectTemplatePath(templatePath)
check('template inspected by path', inspected.ok === true && inspected.kind === 'docx')
check('placeholders detected live', inspected.placeholders.length >= 3, JSON.stringify(inspected.placeholders))

const task = service.createTask({ name: '2026 年 11 月月报', categoryId: 'daily-stats', profileId: profile.profileId })
check('task starts empty', service.getTask(task.taskId).tree.rootId === null)

const added = service.addTaskTemplate(task.taskId, { path: templatePath })
check('template reference added', added.ok === true && added.template.path === templatePath)
check('template becomes the root node', added.snapshot.task.node.kind === 'template')
check('working copy created', existsSync(added.snapshot.task.workPath))
check('original template untouched', existsSync(templatePath))

const requirementPath = join(userDir, '要求.txt')
writeFileSync(requirementPath, '按月度口径填写，人员数为期末数。')
const input = service.addTaskInput(task.taskId, { path: requirementPath, kind: 'requirement' })
check('input reference added', typeof input.inputId === 'string')
const storedInput = service.getTask(task.taskId).inputs[0]
check('input keeps its own path', storedInput.path === requirementPath)
check('input has no copied text', storedInput.text === undefined)
check('no file copies under tasks dir', existsSync(join(root, 'tasks', task.taskId, 'inputs')) === false)
check('no templates dir', existsSync(join(root, 'templates')) === false)

const edited = join(userDir, 'edited.docx')
writeFileSync(edited, buildDocx({ title: '月报', blocks: [{ type: 'p', text: '期末在岗 128 人。' }] }))
const committed = service.submitEdit(task.taskId, { files: [edited], summary: '首版', changes: ['填写人数'] })
check('edit committed as a node', committed.ok === true && committed.sequence === 2)
const detail = service.taskDetail(service.getTask(task.taskId))
check('timeline has a single line', detail.tree.path.length === 2)
check('preview has blocks', detail.node.preview.blocks.length > 0)
check('preview text contains 128', detail.node.preview.text.includes('128'))
check('snapshot on disk', readdirSync(join(root, 'tasks', task.taskId, 'history')).some(name => name.endsWith('.docx')))

const mark = service.addMark(task.taskId, {
  nodeId: detail.node.id,
  blockId: detail.node.preview.blocks.find(block => block.type === 'p')?.id ?? 'p0',
  quote: '128',
  category: 'info-error',
  note: '应为 129 人',
})
check('mark added to the node', mark.ok === true && mark.mark.nodeId === detail.node.id)

const snapshot = service.snapshot(task.taskId)
check('snapshot has task detail', snapshot.task?.id === task.taskId)
check('snapshot exposes template path', snapshot.task.templates[0]?.path === templatePath)
check('snapshot has no template library', snapshot.templates === undefined)
check('snapshot input is not missing', snapshot.task.inputs[0]?.missing === false)
check('snapshot lists recognitions', Array.isArray(snapshot.recognitions))

// Data directory: db.json, task snapshots and the work copy — nothing of the user's.
const dataEntries = readdirSync(root).sort()
check('data dir holds only db.json and tasks', JSON.stringify(dataEntries) === JSON.stringify(['db.json', 'tasks']), dataEntries.join(','))
const taskEntries = readdirSync(join(root, 'tasks', task.taskId)).sort()
check('task dir holds history, outputs and work only', JSON.stringify(taskEntries) === JSON.stringify(['history', 'work']), taskEntries.join(','))

const reopened = new FileFillingService({ dataDir: root, config: { autoRegisterSkills: false } })
const reopenedTask = reopened.taskDetail(reopened.getTask(task.taskId))
check('node persisted', reopenedTask.tree.nodes.length === 2)
check('mark persisted', reopenedTask.marks.length === 1)
check('template reference persisted', reopenedTask.templates[0]?.path === templatePath)

console.log(failures === 0 ? '\nPASS service smoke complete' : `\nFAIL ${failures} checks`)
process.exit(failures === 0 ? 0 : 1)
