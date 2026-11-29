/**
 * Branch information and the manager tab.
 *
 * A fork's two branches must each report the material set they were filled with
 * (requirements, references, intent), and the branch menu must render it. The
 * manager also lives on its own tab now.
 */
import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { buildDocx } from '../lib/docx.js'
import { FileFillingService } from '../lib/service.js'

const root = resolve('dev/out/branch-info')
const userDir = resolve('dev/out/branch-info-user')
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
const task = service.createTask({ name: '月报', categoryId: 'general', profileId: profile.profileId })
const v1 = service.addTaskTemplate(task.taskId, { path: templatePath }).nodeId

// Requirement and reference files for the first branch.
const reqA = join(userDir, '要求A.txt')
const refA = join(userDir, '参考A.txt')
writeFileSync(reqA, '要求 A：金额单位为万元。')
writeFileSync(refA, '参考 A：本期 128 人。')
service.addTaskInput(task.taskId, { kind: 'requirement', path: reqA })
service.addTaskInput(task.taskId, { kind: 'reference', path: refA })
service.updateTask(task.taskId, { intent: { text: '按 A 口径填写', principles: '数据先行', notes: '' } })

const doc = (text) => {
  const target = join(userDir, `d-${Math.random().toString(16).slice(2)}.docx`)
  writeFileSync(target, buildDocx({ title: '月报', blocks: [{ type: 'p', text }] }))
  return target
}
const v2 = service.submitEdit(task.taskId, { files: [doc('A 分支版本')], summary: 'A 分支' }).nodeId

// Change the materials, then branch from v1 so the two branches differ.
service.removeTaskInput(task.taskId, service.getTask(task.taskId).inputs[0].id)
const reqB = join(userDir, '要求B.txt')
writeFileSync(reqB, '要求 B：按项目口径。')
service.addTaskInput(task.taskId, { kind: 'requirement', path: reqB })
service.updateTask(task.taskId, { intent: { text: '按 B 口径填写', principles: '', notes: '备注 B' } })
service.checkoutNode(task.taskId, v1)
const v3 = service.submitEdit(task.taskId, { files: [doc('B 分支版本')], summary: 'B 分支' }).nodeId

const detail = service.taskDetail(service.getTask(task.taskId))
check('one fork point', detail.tree.forks.length === 1)
const fork = detail.tree.forks[0]
check('fork is v1', fork.id === v1 && fork.children.length === 2)

const branchOf = (nodeId) => fork.children.find(child => child.leafId === nodeId)
const branchA = branchOf(v2)
const branchB = branchOf(v3)
check('both branches listed', branchA !== undefined && branchB !== undefined)

// --- the three requested pieces of information
check('branch A has materials', branchA.materials !== null && branchA.materials !== undefined)
check('branch A requirements', branchA.materials.requirements.length === 1 && branchA.materials.requirements[0].name === '要求A.txt')
check('branch A references', branchA.materials.references.length === 1 && branchA.materials.references[0].name === '参考A.txt')
check('branch A intent', branchA.materials.intent.text === '按 A 口径填写' && branchA.materials.intent.principles === '数据先行')

check('branch B requirements', branchB.materials.requirements.length === 1 && branchB.materials.requirements[0].name === '要求B.txt')
check('branch B intent', branchB.materials.intent.text === '按 B 口径填写' && branchB.materials.intent.notes === '备注 B')
check('branches record different requirements', branchA.materials.requirements[0].name !== branchB.materials.requirements[0].name)

// --- node detail and node view carry the same snapshot
const nodeA = service.nodeDetail(task.taskId, v2).node
check('node view exposes materials', nodeA.materials?.intent?.text === '按 A 口径填写')
check('node view lists its requirement', nodeA.materials.requirements[0].name === '要求A.txt')
check('branch sequence reported', typeof branchA.sequence === 'number' && branchA.sequence === 2)

// --- original fields unchanged
check('summary kept', branchA.summary === 'A 分支' && branchB.summary === 'B 分支')
check('time kept', typeof branchA.at === 'string' && branchA.at.includes('T'))
check('node count kept', branchA.nodes === 1 && branchB.nodes === 1)
check('active marker kept', branchA.active !== branchB.active)

// --- root node records the materials in force when it was added
const rootMaterials = service.nodeDetail(task.taskId, v1).node.materials
check('root node has a materials snapshot', rootMaterials !== null && rootMaterials !== undefined)
check('root snapshot had no requirement yet', rootMaterials.requirements.length === 0)

// --- a node created before this feature has no snapshot and must not break
const legacyTask = service.createTask({ name: '旧任务', categoryId: 'general', profileId: profile.profileId })
service.addTaskTemplate(legacyTask.taskId, { path: templatePath })
const raw = service.getTask(legacyTask.taskId)
for (const node of Object.values(raw.tree.nodes)) delete node.meta.materials
const legacyTree = service.timelineOf(service.getTask(legacyTask.taskId))
check('timeline renders without materials', legacyTree.path.length === 1)
check('missing snapshot reported as null', legacyTree.nodes[0].materials === null || legacyTree.nodes[0].materials === undefined)

// --- persistence
const reopened = new FileFillingService({ dataDir: root, config: { autoRegisterSkills: false } })
const reopenedFork = reopened.taskDetail(reopened.getTask(task.taskId)).tree.forks[0]
check('materials persisted', reopenedFork.children.some(child => child.materials?.intent?.text === '按 A 口径填写'))

console.log(failures === 0 ? '\nPASS branch info smoke complete' : `\nFAIL ${failures} checks`)
process.exit(failures === 0 ? 0 : 1)
