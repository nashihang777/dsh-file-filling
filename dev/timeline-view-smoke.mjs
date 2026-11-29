/**
 * Timeline visibility rules.
 *
 * The user reported that viewing v2 while on v3 made v3 vanish from the strip.
 * The visible line must always run to the tip of the current branch, and the
 * selection is only what the render pane shows. Also checks that every node
 * carries a timestamp for the strip.
 */
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { buildDocx } from '../lib/docx.js'
import { FileFillingService } from '../lib/service.js'

const root = resolve('dev/out/timeline-visibility')
const userDir = resolve('dev/out/timeline-visibility-user')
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

const doc = (text) => {
  const target = join(userDir, `v-${Date.now()}-${Math.random().toString(16).slice(2)}.docx`)
  writeFileSync(target, buildDocx({ title: '月报', blocks: [{ type: 'p', text }] }))
  return target
}
const v2 = service.submitEdit(task.taskId, { files: [doc('第二版内容')], summary: '第二版' }).nodeId
const v3 = service.submitEdit(task.taskId, { files: [doc('第三版内容')], summary: '第三版' }).nodeId

const seqOf = (tree, id) => (tree.nodes.find(node => node.id === id) ?? {}).sequence
const pathSeqs = (tree) => tree.path.map(id => seqOf(tree, id)).join('→')

let detail = service.taskDetail(service.getTask(task.taskId))
check('line starts at the template and ends at the tip', pathSeqs(detail.tree) === '1→2→3', pathSeqs(detail.tree))
check('tip is the newest node', detail.tree.tipId === v3)
check('viewing the tip marks it selected', detail.tree.selectedId === v3)

// --- the reported bug: browse an older version, newer ones must stay visible
service.checkoutNode(task.taskId, v2)
detail = service.taskDetail(service.getTask(task.taskId))
check('viewing v2 keeps v3 on the strip', pathSeqs(detail.tree) === '1→2→3', pathSeqs(detail.tree))
check('viewing v2 selects only v2', detail.tree.selectedId === v2)
check('viewing v2 leaves the tip at v3', detail.tree.tipId === v3)
check('render pane shows v2', detail.node.sequence === 2)
check('working copy follows the selection', readFileSync(join(root, ...service.getTask(task.taskId).work.path.split('/'))).length > 0)

service.checkoutNode(task.taskId, v1)
detail = service.taskDetail(service.getTask(task.taskId))
check('viewing the root keeps the whole line', pathSeqs(detail.tree) === '1→2→3', pathSeqs(detail.tree))
check('viewing the root selects v1', detail.tree.selectedId === v1)
check('no fork yet', detail.tree.forks.length === 0)

// --- editing from an old version forks, and the new branch becomes the line
const v4 = service.submitEdit(task.taskId, { files: [doc('从第一版分叉')], summary: '从v1分叉' }).nodeId
detail = service.taskDetail(service.getTask(task.taskId))
check('fork created at v1', detail.tree.forks.length === 1 && detail.tree.forks[0].id === v1)
check('line follows the new branch', pathSeqs(detail.tree) === '1→4', pathSeqs(detail.tree))
check('fork lists both branches', detail.tree.forks[0].children.length === 2)
check('the old branch is not on the visible line', !detail.tree.path.includes(v2))
check('new node is the tip', detail.tree.tipId === v4)

// --- switching back to the other branch from the fork menu
const otherChild = detail.tree.forks[0].children.find(child => !child.active).id
service.switchBranch(task.taskId, v1, otherChild)
detail = service.taskDetail(service.getTask(task.taskId))
check('switching branch shows that branch', pathSeqs(detail.tree) === '1→2→3', pathSeqs(detail.tree))
check('switching branch lands on its tip', detail.tree.selectedId === v3)
check('fork still reported', detail.tree.forks.length === 1)

// --- browsing inside a branch after a switch keeps the branch
service.checkoutNode(task.taskId, v2)
detail = service.taskDetail(service.getTask(task.taskId))
check('browsing after a switch keeps v3 visible', pathSeqs(detail.tree) === '1→2→3', pathSeqs(detail.tree))
check('branch choice sticks across checkouts', detail.tree.selectedId === v2 && detail.tree.tipId === v3)

// --- every node carries a usable timestamp for the strip
check('all nodes have a timestamp', detail.tree.nodes.every(node => typeof node.at === 'string' && node.at.includes('T')))
const times = detail.tree.nodes.map(node => Date.parse(node.at))
check('timestamps are parseable', times.every(value => Number.isFinite(value)))
check('timestamps are ordered', times.every((value, index) => index === 0 || value >= times[index - 1]))

// --- persistence of the visibility state
const reopened = new FileFillingService({ dataDir: root, config: { autoRegisterSkills: false } })
const persisted = reopened.taskDetail(reopened.getTask(task.taskId)).tree
check('tip persisted', persisted.tipId === v3)
check('selection persisted', persisted.selectedId === v2)
check('visible line persisted', persisted.path.length === 3)
check('branch preference persisted', reopened.getTask(task.taskId).tree.preferred?.[v1] === otherChild)

// --- a second, separate line: multiple forks on one strip
const v5 = service.submitEdit(task.taskId, { files: [doc('第三版之后')], summary: 'v3之后' }).nodeId
service.checkoutNode(task.taskId, v2)
service.submitEdit(task.taskId, { files: [doc('分叉于v2')], summary: 'v2分叉' })
detail = service.taskDetail(service.getTask(task.taskId))
// Editing from v2 makes v2 a second fork point on the same visible line.
const forkSeqs = detail.tree.forks.map(fork => seqOf(detail.tree, fork.id)).sort()
check('two fork points on one line', forkSeqs.length === 2 && forkSeqs[0] === 1 && forkSeqs[1] === 2, JSON.stringify(forkSeqs))
// v1 holds two branches; v2 collects three (v3, the v2 edit, and the later one).
const forkShape = detail.tree.forks.map(fork => ({ seq: seqOf(detail.tree, fork.id), children: fork.children.length }))
check('every fork offers at least two branches', forkShape.every(item => item.children >= 2), JSON.stringify(forkShape))
check('a fork can hold three branches', forkShape.some(item => item.children === 3), JSON.stringify(forkShape))
check('line still ends at the newest edit', detail.tree.path[detail.tree.path.length - 1] === detail.tree.tipId)

console.log(failures === 0 ? '\nPASS timeline visibility smoke complete' : `\nFAIL ${failures} checks`)
process.exit(failures === 0 ? 0 : 1)
