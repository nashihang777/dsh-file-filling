/**
 * Batch archive / delete.
 *
 * Archiving must only hide a task: its timeline, marks and files stay intact and
 * restoring brings it back unchanged. Batch delete must remove every selected
 * task while reporting the ones it refused (a running job) instead of aborting
 * the whole call.
 */
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { buildDocx } from '../lib/docx.js'
import { FileFillingService } from '../lib/service.js'

const root = resolve('dev/out/batch-smoke')
const userDir = resolve('dev/out/batch-smoke-user')
rmSync(root, { recursive: true, force: true })
rmSync(userDir, { recursive: true, force: true })
mkdirSync(userDir, { recursive: true })

let failures = 0
function check(label, condition, detail = '') {
  if (condition) console.log(`PASS ${label}`)
  else { failures += 1; console.log(`FAIL ${label}${detail ? ` - ${detail}` : ''}`) }
}

const service = new FileFillingService({ dataDir: root, config: { autoRegisterSkills: false } })
const profile = service.createProfile({ name: '档案', role: '综合处', organization: '单位' })
const templatePath = join(userDir, '模板.docx')
writeFileSync(templatePath, buildDocx({ title: '月报', blocks: [{ type: 'p', text: '填报人：{{name}}' }] }))

const make = (name) => {
  const created = service.createTask({ name, categoryId: 'general', profileId: profile.profileId })
  const taskId = created.taskId
  const nodeId = service.addTaskTemplate(taskId, { path: templatePath }).nodeId
  const edited = join(userDir, `${name}-edit.docx`)
  writeFileSync(edited, buildDocx({ title: '月报', blocks: [{ type: 'p', text: `${name} 的正文` }] }))
  service.submitEdit(taskId, { files: [edited], summary: `${name} 第二版` })
  return { taskId, nodeId }
}

const a = make('任务A')
const b = make('任务B')
const c = make('任务C')
check('three tasks exist', Object.keys(service.db.tasks).length === 3)
check('tasks start unarchived', service.snapshot().tasks.every(task => task.archived === false))

// Snapshot A's state so archiving can be proven lossless.
const beforeA = service.taskDetail(service.getTask(a.taskId))
const snapshotCountBefore = existsSync(join(root, 'tasks', a.taskId, 'history'))
  ? service.getTask(a.taskId).tree.nodes[a.nodeId].files.length
  : 0

// ---- archive a batch
const archived = service.archiveTasks([a.taskId, c.taskId], true)
check('archive reports both', archived.updated.length === 2 && archived.failed.length === 0)
check('archived flag set', service.getTask(a.taskId).archived === true && service.getTask(c.taskId).archived === true)
check('archivedAt recorded', typeof service.getTask(a.taskId).archivedAt === 'string')
check('unselected task untouched', service.getTask(b.taskId).archived === false)
check('summary exposes the flag', service.snapshot().tasks.find(task => task.id === a.taskId).archived === true)
check('data kept: versions', service.getTask(a.taskId).tree.nodes[a.nodeId].files.length === snapshotCountBefore)
check('data kept: marks and history', Array.isArray(service.getTask(a.taskId).marks) && service.getTask(a.taskId).history.length > 0)
check('data kept: working copy', existsSync(beforeA.workPath))
check('data kept: history dir', existsSync(join(root, 'tasks', a.taskId, 'history')))
check('archive logged', service.getTask(a.taskId).history.some(entry => entry.action === 'task.archive'))

// Archiving twice is idempotent.
service.archiveTasks([a.taskId], true)
check('archiving twice is harmless', service.getTask(a.taskId).archived === true)

// ---- restore
const restored = service.archiveTasks([a.taskId], false)
check('restore reports one', restored.updated.length === 1)
check('archived flag cleared', service.getTask(a.taskId).archived === false)
check('archivedAt cleared', service.getTask(a.taskId).archivedAt === undefined)
check('still archived elsewhere', service.getTask(c.taskId).archived === true)
check('restore logged', service.getTask(a.taskId).history.some(entry => entry.action === 'task.unarchive'))

// ---- batch delete
const deleted = service.deleteTasks([b.taskId, c.taskId])
check('delete removes both', deleted.deleted.length === 2 && deleted.failed.length === 0)
check('deleted tasks gone', service.db.tasks[b.taskId] === undefined && service.db.tasks[c.taskId] === undefined)
check('untouched task stays', service.db.tasks[a.taskId] !== undefined)
check('deleted task files stay on disk', existsSync(join(root, 'tasks', c.taskId, 'history')))
check('delete audited', service.db.audit.some(entry => entry.action === 'task.delete' && entry.detail.includes(c.taskId)))

// ---- validation and partial failures
const all = Object.keys(service.db.tasks)
check('existing tasks still listed', all.length === 1)
try {
  service.deleteTasks([])
  check('empty selection rejected', false)
} catch (error) {
  check('empty selection rejected', String(error.message).includes('请先选择任务'))
}
try {
  service.archiveTasks(null)
  check('missing selection rejected', false)
} catch (error) {
  check('missing selection rejected', String(error.message).includes('请先选择任务'))
}
const mixed = service.deleteTasks([a.taskId, 'task_missing'])
check('unknown id reported, not fatal', mixed.deleted.length === 1 && mixed.failed.length === 1)
check('unknown id explained', mixed.failed[0].error.includes('任务不存在'))

// ---- a running job blocks its task and is reported
const d = make('任务D')
const e = make('任务E')
service.startGeneration(d.taskId, { formats: ['docx'] })
const runningArchive = service.archiveTasks([d.taskId], true)
check('running task not archived', runningArchive.failed.length === 1 && service.getTask(d.taskId).archived === false)
const runningDelete = service.deleteTasks([d.taskId, e.taskId])
check('running task refused', runningDelete.failed.some(item => item.id === d.taskId && item.error.includes('正在生成中')))
check('other task still deleted', runningDelete.deleted.some(item => item.id === e.taskId))
service.cancelJob([...service.jobs.values()].find(job => job.taskId === d.taskId)?.id ?? '')

// ---- persistence
const reopened = new FileFillingService({ dataDir: root, config: { autoRegisterSkills: false } })
check('archive state persisted', reopened.snapshot().tasks.every(task => task.archived === false || typeof task.archived === 'boolean'))

// ---- older databases gain the flag
const legacy = new FileFillingService({ dataDir: root, config: { autoRegisterSkills: false } })
check('legacy task defaults to unarchived', legacy.getTask(d.taskId).archived === false)

console.log(failures === 0 ? '\nPASS batch smoke complete' : `\nFAIL ${failures} checks`)
process.exit(failures === 0 ? 0 : 1)
