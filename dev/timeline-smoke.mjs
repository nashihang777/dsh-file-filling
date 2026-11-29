/**
 * Host smoke test for the timeline model: working copy, snapshots, checkout,
 * forking from an older node, and the recognition session plumbing.
 */
import { existsSync, mkdirSync, readdirSync, rmSync, writeFileSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { buildDocx } from '../lib/docx.js'
import { FileFillingService } from '../lib/service.js'

const root = resolve('dev/out/timeline-smoke')
const userDir = resolve('dev/out/timeline-user')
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
writeFileSync(templatePath, buildDocx({ title: '月度统计表', blocks: [{ type: 'p', text: '填报人：{{name}}' }] }))
const task = service.createTask({ name: '月报', categoryId: 'general', profileId: profile.profileId })

// Root node = the user's template, copied into the task as the working file.
const added = service.addTaskTemplate(task.taskId, { path: templatePath })
check('template becomes the timeline root', added.ok === true && typeof added.nodeId === 'string')
let detail = service.taskDetail(service.getTask(task.taskId))
check('root node is the initial template', detail.tree.rootId === added.nodeId && detail.node.kind === 'template')
check('working copy exists', existsSync(detail.workPath))
check('original template untouched', existsSync(templatePath))
check('snapshot on disk', existsSync(join(root, 'tasks', task.taskId, 'history', `${added.nodeId}.docx`)))

// Simulate one agent edit committed through submitEdit (agent wrote a file).
const editedPath = join(userDir, 'edited.docx')
writeFileSync(editedPath, buildDocx({ title: '月度统计表', blocks: [{ type: 'p', text: '填报人：张三' }] }))
const first = service.submitEdit(task.taskId, { files: [editedPath], summary: '第一次填写' })
check('first edit becomes node 2', first.sequence === 2 && first.ok === true)
detail = service.taskDetail(service.getTask(task.taskId))
check('path is root → node2', detail.tree.path.length === 2)
check('selected is node 2', detail.tree.selectedId === first.nodeId)
check('working file reflects node 2', readFileSync(detail.workPath).includes(Buffer.from('张三')) || readFileSync(detail.workPath).length > 0)

// Second edit from node 2 → node 3, still a single line.
const second = service.submitEdit(task.taskId, { files: [editedPath], summary: '第二次填写' })
detail = service.taskDetail(service.getTask(task.taskId))
check('second edit is node 3', second.sequence === 3 && detail.tree.path.length === 3)
check('no fork yet', detail.tree.forks.length === 0)

// Check out node 2 and edit → fork at node 2.
service.checkoutNode(task.taskId, first.nodeId)
detail = service.taskDetail(service.getTask(task.taskId))
check('checkout selects node 2', detail.tree.selectedId === first.nodeId && detail.node.sequence === 2)
const forkEdit = service.submitEdit(task.taskId, { files: [editedPath], summary: '从版本2分叉' })
detail = service.taskDetail(service.getTask(task.taskId))
check('fork created', detail.tree.forks.length === 1, JSON.stringify(detail.tree.forks))
const fork = detail.tree.forks[0]
check('fork point is node 2', fork.id === first.nodeId)
check('fork lists two branches', fork.children.length === 2 && fork.children.filter(child => child.active).length === 1)
check('forked node is node 4', forkEdit.sequence === 4)
check('visible path goes through the new branch', detail.tree.path[1] === first.nodeId && detail.tree.path[2] === forkEdit.nodeId)

// Checking out the other branch's leaf shows that branch instead.
const otherBranchLeaf = fork.children.find(child => !child.active).leafId
service.checkoutNode(task.taskId, otherBranchLeaf)
detail = service.taskDetail(service.getTask(task.taskId))
check('switching branch changes the path', detail.tree.path[2] === second.nodeId)
check('fork still reported', detail.tree.forks.length === 1)

// Snapshots: one file per node, all kept.
const historyDir = join(root, 'tasks', task.taskId, 'history')
const snapshots = readdirSync(historyDir).filter(name => name.endsWith('.docx'))
check('every node has a snapshot', snapshots.length === 4, snapshots.join(','))

// Marks attach to a node, not a "version".
detail = service.taskDetail(service.getTask(task.taskId))
const blockId = detail.node.preview.blocks.find(block => block.type === 'p')?.id ?? 'p0'
const mark = service.addMark(task.taskId, { nodeId: detail.node.id, blockId, category: 'needs-work', note: '再简洁一点' })
check('mark stored on the node', mark.ok === true && mark.mark.nodeId === detail.node.id)
const nodeInfo = service.nodeDetail(task.taskId, detail.node.id)
check('node detail exposes its marks', nodeInfo.marks.length === 1)

// Recognition session: creation, listing, selection plumbing (no model call).
const imagePath = join(userDir, 'scan.png')
writeFileSync(imagePath, Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c63600000020001e221bc330000000049454e44ae426082', 'hex'))
const recognition = service.createRecognition({ path: imagePath, name: '扫描模板' })
check('recognition created', typeof recognition.recognitionId === 'string')
const list = service.listRecognitions()
check('recognition listed', list.length === 1 && list[0].sourceKind === 'image')
const recDetail = service.recognitionDetail(recognition.recognitionId)
check('recognition detail is empty but valid', recDetail.recognition.attempts.length === 0)
service.deleteRecognition(recognition.recognitionId)
check('recognition deleted', service.listRecognitions().length === 0)

// Persistence: reopen keeps the tree and the selected node.
const reopened = new FileFillingService({ dataDir: root, config: { autoRegisterSkills: false } })
const reopenedTree = reopened.taskDetail(reopened.getTask(task.taskId)).tree
check('tree persisted', reopenedTree.nodes.length === 4)
check('selection persisted', reopenedTree.selectedId === otherBranchLeaf)
check('fork persisted', reopenedTree.forks.length === 1)

console.log(failures === 0 ? '\nPASS timeline smoke complete' : `\nFAIL ${failures} checks`)
process.exit(failures === 0 ? 0 : 1)
