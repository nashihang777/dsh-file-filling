/**
 * Render smoke test for the Client half.
 *
 * A component that calls t() without a binding, or that throws while rendering,
 * blanks the whole slot entry. This harness evaluates the real factory with a
 * small React shim and *calls* every component against fixtures from a live
 * service instance, collecting throws and visible text.
 */
import { readFileSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import vm from 'node:vm'
import { FileFillingService } from '../lib/service.js'
import { buildDocx } from '../lib/docx.js'

const root = resolve('dev/out/render-smoke-data')
const userDir = resolve('dev/out/render-smoke-user')
rmSync(root, { recursive: true, force: true })
rmSync(userDir, { recursive: true, force: true })
mkdirSync(userDir, { recursive: true })

// ---------------------------------------------------------------- real fixtures
const service = new FileFillingService({ dataDir: root, config: { autoRegisterSkills: false } })
const profile = service.createProfile({ name: '张三 · 综合处', role: '综合处副主任', organization: '示例单位', background: '负责月报', style: '简洁', constraints: ['不编造'] })
const templatePath = join(userDir, '模板.docx')
writeFileSync(templatePath, buildDocx({ title: '月度统计表', blocks: [{ type: 'p', text: '填报人：{{name}}' }] }))
const task = service.createTask({ name: '2026 年 11 月月报', categoryId: 'daily-stats', profileId: profile.profileId })
const rootNode = service.addTaskTemplate(task.taskId, { path: templatePath })
service.addTaskText(task.taskId, { kind: 'requirement', name: '填写要求', text: '按月度口径填写。' })
const produced = join(userDir, 'v1.docx')
writeFileSync(produced, buildDocx({ title: '月报', blocks: [{ type: 'p', text: '期末在岗 128 人。' }] }))
const node2 = service.submitEdit(task.taskId, { files: [produced], summary: '首版', changes: ['填写人数'] })
service.submitEdit(task.taskId, { files: [produced], summary: '第二版', changes: ['再改一次'] })
service.checkoutNode(task.taskId, node2.nodeId)
service.submitEdit(task.taskId, { files: [produced], summary: '分叉版本' })
// View an older version while a newer one exists: the strip must keep both.
service.checkoutNode(task.taskId, node2.nodeId)
const state = service.snapshot(task.taskId)
const taskDetail = state.task
const blockId = taskDetail.node.preview.blocks.find(block => block.type === 'p')?.id ?? 'p0'
service.addMark(task.taskId, { nodeId: taskDetail.node.id, blockId, category: 'info-error', note: '应为 129 人' })
const stateWithMark = service.snapshot(task.taskId)
const taskWithMark = stateWithMark.task

// A recognition fixture with one attempt file.
const recognition = service.createRecognition({ path: templatePath, name: '扫描模板' })
const recognitionDetail = service.recognitionDetail(recognition.recognitionId)

// ------------------------------------------------------------------ React shim
const strings = []
const errors = []
let current = null

function pushScope() {
  const scope = { cursor: 0, values: [] }
  const previous = current
  current = scope
  return () => { current = previous }
}

class Component {
  constructor(props) {
    this.props = props
    this.state = {}
  }
  setState(patch) {
    this.state = { ...this.state, ...(typeof patch === 'function' ? patch(this.state) : patch) }
  }
}
Component.prototype.isReactComponent = {}

const React = {
  createElement(type, props, ...children) {
    const merged = { ...(props ?? {}) }
    if (children.length === 1) merged.children = children[0]
    else if (children.length > 1) merged.children = children
    return { element: true, type, props: merged }
  },
  useState(initial) {
    const scope = current
    const index = scope.cursor++
    if (index >= scope.values.length) {
      const plan = scope.plan
      scope.values[index] = plan !== undefined && index < plan.length
        ? plan[index]
        : (typeof initial === 'function' ? initial() : initial)
    }
    return [scope.values[index], () => {}]
  },
  useRef(initial) {
    const scope = current
    const index = scope.cursor++
    if (index >= scope.values.length) scope.values[index] = { current: initial }
    return scope.values[index]
  },
  useMemo(fn) { const scope = current; scope.cursor += 1; return fn() },
  useCallback(fn) { const scope = current; scope.cursor += 1; return fn },
  useEffect() { const scope = current; scope.cursor += 1 },
  useLayoutEffect() { const scope = current; scope.cursor += 1 },
  Component,
}

const requireStub = (name) => {
  if (name === 'react') return React
  throw new Error(`unexpected require: ${name}`)
}

// ------------------------------------------------------------------ evaluate
let factory = null
const sandbox = {
  window: {
    __ModuleLoader__: { load: (definition) => { factory = definition.factory } },
    location: { reload() {} },
    addEventListener() {},
    removeEventListener() {},
    innerWidth: 1440,
    getSelection: () => null,
  },
  document: {
    addEventListener() {},
    removeEventListener() {},
    createTreeWalker: () => ({ nextNode: () => null }),
    querySelector: () => null,
    body: { style: {} },
  },
  console,
  setTimeout,
  clearTimeout,
  setInterval,
  clearInterval,
  fetch: async () => { throw new Error('network disabled in render smoke') },
  FileReader: class {},
  navigator: { clipboard: { writeText: async () => {} } },
  NodeFilter: { SHOW_TEXT: 4 },
}
sandbox.globalThis = sandbox
sandbox.self = sandbox
sandbox.window.document = sandbox.document

let source = readFileSync(process.argv[2] ?? 'client.js', 'utf8')
const names = {
  App: 'App', Panel: 'Panel', PageBoundary: 'PageBoundary', DataFlowModal: 'DataFlowModal', Modal: 'Modal',
  ProfileEditorModal: 'ProfileEditorModal', TaskCreateModal: 'TaskCreateModal', TaskSettingsModal: 'TaskSettingsModal',
  TemplateInspectModal: 'TemplateInspectModal', FilePickerModal: 'FilePickerModal', PasteInputModal: 'PasteInputModal',
  ParsedModal: 'ParsedModal', ConfirmModal: 'ConfirmModal', ProposalModal: 'ProposalModal', PreviewPane: 'PreviewPane',
  MarksPanel: 'MarksPanel', TasksTab: 'TasksTab', TaskDetail: 'TaskDetail', ProfilesTab: 'ProfilesTab',
  SkillsTab: 'SkillsTab', SettingsTab: 'SettingsTab', Badge: 'Badge', RenderPane: 'RenderPane',
  TimelineStrip: 'TimelineStrip', BranchMenu: 'BranchMenu', RecognizeTab: 'RecognizeTab', TaskManager: 'TaskManager', TutorialModal: 'TutorialModal', TourArt: 'TourArt', clampSummary: 'clampSummary',
  ProfileImportModal: 'ProfileImportModal', ProfileDuplicateModal: 'ProfileDuplicateModal',
}
const testExport = `    return {
      __test: { ${Object.entries(names).map(([key, value]) => `${key}: ${value}`).join(', ')} },
      inject: ['slots', 'locale'],`
const before = source
source = source.replace(`    return {
      inject: ['slots', 'locale'],`, testExport)
if (source === before) throw new Error('could not inject the test export')

vm.runInNewContext(source, sandbox, { filename: 'client.js' })
if (factory === null) throw new Error('factory was not registered')

const plugin = factory(requireStub)
const components = plugin.__test

// ------------------------------------------------------------------- apply
let dictionary = {}
let registered = null
const ctx = {
  effect(fn) {
    const disposer = fn()
    return typeof disposer === 'function' ? disposer : () => {}
  },
  get() { return undefined },
  locale: {
    register(_ns, dicts) { dictionary = dicts; return () => {} },
    bind() { return (key) => (dictionary.zh && dictionary.zh[key]) || key },
  },
  slots: {
    inject(_key, callback) { callback(); return () => {} },
    register(_registration, component) { registered = component; return () => {} },
  },
}
plugin.apply(ctx)
const t = (key) => (dictionary.zh && Object.prototype.hasOwnProperty.call(dictionary.zh, key) ? dictionary.zh[key] : key)

// ------------------------------------------------------------------- plans
// App's hook slots, in call order. Seeding them renders the real shell instead of
// the loading skeleton, so every tab body is exercised.
const plans = {
  App: [
    stateWithMark,   // state
    false,           // loading
    '',              // error
    'tasks',         // tab
    task.taskId,     // selectedTaskId
    null,            // toast
    null,            // profileEditor
    null,            // liveJob
    null,            // taskSeed
    false,           // showPrivacy
    42,              // paneRatio
    recognition.recognitionId, // recognitionId
    recognitionDetail,         // recognition
    null,            // liveRecJob
    null,            // selectedMarkId
  ],
}

// ------------------------------------------------------------------- renderer
const svgCount = () => tally.svg ?? 0
const shapeCount = () => Object.entries(tally).filter(([name]) => name !== 'svg').reduce((sum, [, count]) => sum + count, 0)

const tally = {}
function render(node, depth = 0) {
  if (depth > 80 || node === null || node === undefined || typeof node === 'boolean') return
  if (typeof node === 'string' || typeof node === 'number') { strings.push(String(node)); return }
  if (Array.isArray(node)) { for (const child of node) render(child, depth + 1); return }
  if (!node || node.element !== true) return
  const { type, props } = node
  if (typeof type === 'string') { tally[type] = (tally[type] ?? 0) + 1; render(props.children, depth + 1); return }
  if (typeof type !== 'function') return
  if (type.prototype && type.prototype.isReactComponent) {
    const instance = new type(props)
    const restore = pushScope()
    let output
    try { output = instance.render() } catch (error) { errors.push({ name: type.name, error }) } finally { restore() }
    if (output !== undefined) render(output, depth + 1)
    return
  }
  const restore = pushScope()
  if (plans[type.name] !== undefined) current.plan = plans[type.name]
  let output
  try { output = type(props) } catch (error) { errors.push({ name: type.name || 'anonymous', error }) } finally { restore() }
  if (output !== undefined) render(output, depth + 1)
}

let failures = 0
function check(name, props, expectation) {
  const before = errors.length
  const start = strings.length
  render(React.createElement(components[name], props))
  const text = strings.slice(start).join(' ')
  if (errors.length > before) {
    const last = errors[errors.length - 1]
    console.log(`FAIL ${name} threw: ${last.name}: ${last.error?.message ?? last.error}`)
    failures += 1
    return
  }
  if (expectation && !text.includes(expectation)) {
    console.log(`FAIL ${name} rendered no "${expectation}" (text: ${text.slice(0, 160)})`)
    failures += 1
    return
  }
  console.log(`PASS ${name} (${text.length} chars)`)
}

const noop = () => {}
const tree = taskWithMark.tree

check('App', { t, uiWorkspace: undefined }, '2026 年 11 月月报')
check('App', { t, uiWorkspace: undefined }, t('tab.manager'))
check('App', { t, uiWorkspace: undefined }, t('tab.recognize'))
check('DataFlowModal', { t, onClose: noop, onOpenSettings: noop }, t('privacy.title'))
check('DataFlowModal', { t, onClose: noop, onOpenSettings: noop }, t('privacy.localModelTitle'))
check('ProfileEditorModal', { profile: state.profiles[0], t, onClose: noop, onSaved: noop })
check('TaskCreateModal', { state, t, onClose: noop, onCreated: async () => {}, openProfileEditor: noop }, '任务')
check('TaskSettingsModal', { task: taskWithMark, state, t, onClose: noop, onSaved: noop, notify: noop })
check('FilePickerModal', { mode: 'template', t, uiWorkspace: undefined, onClose: noop, onConfirm: async () => {} }, t('picker.templateTitle'))
check('FilePickerModal', { mode: 'recognize', t, uiWorkspace: undefined, onClose: noop, onConfirm: async () => {} }, t('picker.recognizeTitle'))
check('TemplateInspectModal', { taskId: task.taskId, template: taskWithMark.templates[0], t, onClose: noop })
check('PasteInputModal', { kind: 'requirement', taskId: task.taskId, t, notify: noop, onClose: noop, onSaved: async () => {} })
check('ParsedModal', { input: { ...taskWithMark.inputs[0], parsed: { status: 'parsed', summary: '摘要', requirements: ['a'], keyPoints: [], dataPoints: [], style: [], constraints: [], risks: [], provider: 'p', model: 'm' } }, t, onClose: noop })
check('ConfirmModal', { title: '删除', body: '确认？', t, onClose: noop, onConfirm: noop })
check('ProposalModal', {
  proposal: { id: 'sp1', skillId: 'daily-stats', summary: '归纳', content: '# 规则', markIds: ['m1'] },
  task: taskWithMark,
  state,
  t,
  onClose: noop,
  onApplied: noop,
}, t('review.proposalTitle'))

// The render pane: task timeline, fork marker and the preview.
check('RenderPane', {
  t,
  tab: 'tasks',
  task: taskWithMark,
  recognition: null,
  recognitionId: null,
  selectedMarkId: null,
  onSelectMark: noop,
  onAddMark: async () => ({ ok: true }),
  onCheckout: async () => {},
  onRetryConvert: noop,
  onSelectAttempt: noop,
  notify: noop,
}, 'v4')
check('RenderPane', {
  t,
  tab: 'tasks',
  task: taskWithMark,
  recognition: null,
  recognitionId: null,
  selectedMarkId: null,
  onSelectMark: noop,
  onAddMark: async () => ({ ok: true }),
  onCheckout: async () => {},
  onRetryConvert: noop,
  onSelectAttempt: noop,
  notify: noop,
}, '月报')
// While v2 is being viewed, the older strip kept only v1→v2; it must now still
// list the newer v3 and mark it as the latest.
{
  const start = strings.length
  render(React.createElement(components.TimelineStrip, {
    t,
    tree: taskWithMark.tree,
    onCheckout: noop,
    onBranch: noop,
    busyId: '',
  }))
  const strip = strings.slice(start).join(' ')
  // Fixture: v1 → v2 → v4 is the visible branch (v3 lives on the other branch of
  // the fork at v2); v2 is being viewed while v4 is the tip.
  const tip = taskWithMark.tree.tipId
  const tipSeq = `v${(taskWithMark.tree.nodes.find(node => node.id === tip) ?? {}).sequence}`
  const ok = strip.includes('v1') && strip.includes('v2') && strip.includes(tipSeq) && strip.includes(t('pane.latest'))
  console.log(ok ? `PASS TimelineStrip keeps the tip visible while viewing v2 (${strip.length} chars)` : `FAIL TimelineStrip hid the tip: ${strip.slice(0, 160)}`)
  if (!ok) failures += 1
}
{
  const start = strings.length
  render(React.createElement(components.TimelineStrip, {
    t,
    tree: taskWithMark.tree,
    onCheckout: noop,
    onBranch: noop,
    busyId: '',
  }))
  const strip = strings.slice(start).join(' ')
  const hasTime = /\d{2}-\d{2} \d{2}:\d{2}/.test(strip)
  console.log(hasTime ? 'PASS TimelineStrip shows a date and time per version' : `FAIL TimelineStrip has no time: ${strip.slice(0, 160)}`)
  if (!hasTime) failures += 1
}
check('TimelineStrip', { t, tree, onCheckout: noop, onBranch: noop, busyId: '' }, 'v2')
check('BranchMenu', {
  fork: tree.forks[0],
  t,
  onPick: noop,
  onClose: noop,
}, t('pane.branchTitle'))
check('RenderPane', {
  t,
  tab: 'recognize',
  task: null,
  recognition: null,
  recognitionId: null,
  selectedMarkId: null,
  onSelectMark: noop,
  onAddMark: async () => ({ ok: true }),
  onCheckout: async () => {},
  onRetryConvert: noop,
  onSelectAttempt: noop,
  notify: noop,
}, t('pane.empty'))
check('RenderPane', {
  t,
  tab: 'recognize',
  task: null,
  recognition: recognitionDetail,
  recognitionId: recognition.recognitionId,
  selectedMarkId: null,
  onSelectMark: noop,
  onAddMark: async () => ({ ok: true }),
  onCheckout: async () => {},
  onRetryConvert: noop,
  onSelectAttempt: noop,
  notify: noop,
}, '扫描模板')
check('RenderPane', {
  t,
  tab: 'tasks',
  task: null,
  recognition: null,
  recognitionId: null,
  selectedMarkId: null,
  onSelectMark: noop,
  onAddMark: async () => ({ ok: true }),
  onCheckout: async () => {},
  onRetryConvert: noop,
  onSelectAttempt: noop,
  notify: noop,
}, t('pane.empty'))
check('RecognizeTab', { state: stateWithMark, t, selectedId: null, onSelect: noop, detail: null, liveJob: null, reload: noop, notify: noop, uiWorkspace: undefined, onSelectAttempt: noop }, t('recognize.empty'))
check('RecognizeTab', { state: stateWithMark, t, selectedId: recognition.recognitionId, onSelect: noop, detail: recognitionDetail, liveJob: null, reload: noop, notify: noop, uiWorkspace: undefined, onSelectAttempt: noop }, t('recognize.run'))

// An xlsx preview must render ONE worksheet as a bordered grid, with the sheet
// named in words. Losing preview.kind made the client dump every sheet as flat
// text, which read as one sheet with no borders.
{
  const xlsxPreview = {
    kind: 'xlsx',
    sheets: [
      { name: '封面', index: 0, merges: [], blocks: [{ id: 's0-r0', cells: [{ id: 's0-r0-c0', ref: 'A1', text: '封面标题甲' }] }] },
      { name: '预算明细', index: 1, merges: [], blocks: [{ id: 's1-r0', cells: [{ id: 's1-r0-c0', ref: 'A1', text: '明细标题乙' }] }] },
    ],
    text: '',
  }
  const start = strings.length
  render(React.createElement(components.PreviewPane, {
    preview: xlsxPreview,
    marks: [],
    files: [],
    t,
    version: { id: 'n1', number: 1, mode: '' },
    onAddMark: async () => ({ ok: true }),
    selectedMarkId: null,
    onSelectMark: noop,
    notify: noop,
    readOnly: true,
  }))
  const shown = strings.slice(start).join(' ')
  const checks = [
    ['renders the active sheet', shown.includes('封面标题甲')],
    ['does not render the other sheet', !shown.includes('明细标题乙')],
    ['names the sheet in words', shown.includes(t('xlsx.sheetOf').split('{')[0])],
    ['offers a tab per sheet', shown.includes('封面') && shown.includes('预算明细')],
  ]
  for (const [label, ok] of checks) {
    console.log(ok ? `PASS PreviewPane xlsx ${label}` : `FAIL PreviewPane xlsx ${label}: ${shown.slice(0, 200)}`)
    if (!ok) failures += 1
  }
}

// The tour: illustrations must render, and the copy must stay short.
for (const art of ['flow', 'profile', 'task', 'template', 'materials', 'generate', 'split', 'timeline', 'review', 'scan']) {
  const start = strings.length
  render(React.createElement(components.TourArt, { name: art, t }))
  const drawn = svgCount()
  console.log(drawn > 0 ? `PASS TourArt ${art} draws` : `FAIL TourArt ${art} drew nothing`)
  if (drawn === 0) failures += 1
  void start
}
{
  const start = strings.length
  render(React.createElement(components.TutorialModal, { t, activeTab: 'tasks', onClose: noop, onGo: noop }))
  const tour = strings.slice(start).join(' ')
  const checks = [
    ['step counter shown', tour.includes('1/14') || tour.includes('1 / 14')],
    ['first step title', tour.includes(t('tutorial.s1.title'))],
    ['one short line', tour.includes(t('tutorial.s1.line'))],
    ['next control', tour.includes(t('tutorial.next')) || tour.includes(t('tutorial.done'))],
  ]
  for (const [label, ok] of checks) {
    console.log(ok ? `PASS TutorialModal ${label}` : `FAIL TutorialModal ${label}: ${tour.slice(0, 200)}`)
    if (!ok) failures += 1
  }
}
check('TaskManager', { state: stateWithMark, t, selectedTaskId: task.taskId, onSelectTask: async () => {}, reload: noop, notify: noop }, t('manager.title'))
check('TaskManager', { state: stateWithMark, t, selectedTaskId: task.taskId, onSelectTask: async () => {}, reload: noop, notify: noop }, '月报')
check('TaskManager', { state: stateWithMark, t, selectedTaskId: task.taskId, onSelectTask: async () => {}, reload: noop, notify: noop }, t('manager.deleteTitle'))
check('TaskManager', { state: stateWithMark, t, selectedTaskId: task.taskId, onSelectTask: async () => {}, reload: noop, notify: noop }, t('manager.selectAll'))
check('TaskManager', { state: stateWithMark, t, selectedTaskId: task.taskId, onSelectTask: async () => {}, reload: noop, notify: noop }, t('manager.archive'))
check('TaskManager', {
  state: { ...stateWithMark, tasks: stateWithMark.tasks.map(item => ({ ...item, archived: true })) },
  t,
  selectedTaskId: task.taskId,
  onSelectTask: async () => {},
  reload: noop,
  notify: noop,
}, t('manager.showArchived').split('{')[0])
check('TaskManager', {
  state: { ...stateWithMark, tasks: stateWithMark.tasks.map(item => ({ ...item, archived: true })) },
  t,
  selectedTaskId: task.taskId,
  onSelectTask: async () => {},
  reload: noop,
  notify: noop,
}, t('manager.archivedHidden').split('{')[0])
check('TaskManager', { state: { ...stateWithMark, tasks: [] }, t, selectedTaskId: null, onSelectTask: async () => {}, reload: noop, notify: noop }, t('tasks.emptyTitle'))
// An archived task must leave the rail, while the one being worked on stays.
check('TasksTab', {
  state: { ...stateWithMark, tasks: stateWithMark.tasks.map(item => ({ ...item, archived: item.id !== task.taskId })) },
  t,
  selectedTaskId: task.taskId,
  onSelectTask: noop,
  reload: noop,
  notify: noop,
  openProfileEditor: noop,
  goProfiles: noop,
  uiWorkspace: undefined,
  liveJob: null,
  taskSeed: null,
  onClearTaskSeed: noop,
  onSelectMark: noop,
  selectedMarkId: null,
}, task.name)
check('TasksTab', { state: stateWithMark, t, selectedTaskId: task.taskId, onSelectTask: noop, reload: noop, notify: noop, openProfileEditor: noop, goProfiles: noop, uiWorkspace: undefined, liveJob: null, taskSeed: null, onClearTaskSeed: noop, onSelectMark: noop, selectedMarkId: null })
check('TaskDetail', { state: stateWithMark, task: taskWithMark, t, reload: noop, notify: noop, openProfileEditor: noop, goProfiles: noop, uiWorkspace: undefined, liveJob: null, onSelectMark: noop, selectedMarkId: null }, '月报')
check('TaskDetail', { state: stateWithMark, task: taskWithMark, t, reload: noop, notify: noop, openProfileEditor: noop, goProfiles: noop, uiWorkspace: undefined, liveJob: null, onSelectMark: noop, selectedMarkId: null }, t('gen.openDir'))
check('ProfilesTab', { state, t, reload: noop, notify: noop, uiWorkspace: undefined, openProfileEditor: noop, onCreateTask: noop }, t('profile.importAction'))
check('ProfilesTab', { state, t, reload: noop, notify: noop, uiWorkspace: undefined, openProfileEditor: noop, onCreateTask: noop }, t('profile.duplicateShort'))
check('ProfileImportModal', { t, uiWorkspace: undefined, onClose: noop, onImported: async () => {}, notify: noop }, t('profile.importTitle'))
check('ProfileImportModal', { t, uiWorkspace: undefined, onClose: noop, onImported: async () => {}, notify: noop }, t('profile.formatTitle'))
check('ProfileDuplicateModal', { profile: state.profiles[0], t, onClose: noop, onDone: async () => {} }, t('profile.duplicateAction'))
check('SkillsTab', { state, t, reload: noop, notify: noop })
check('SettingsTab', { state, t, reload: noop, notify: noop })
check('PreviewPane', { preview: taskWithMark.node.preview, marks: taskWithMark.marks, files: taskWithMark.node.files, t, version: { id: 'n1', number: 2, mode: 'docx-fill' }, onAddMark: async () => ({ ok: true }), selectedMarkId: null, onSelectMark: noop, notify: noop }, '月末'.slice(0, 1))
check('MarksPanel', { t, marks: taskWithMark.marks, allMarkCount: 1, selectedMarkId: null, onSelectMark: noop, onDelete: noop, onImprove: noop, proposing: false }, t('review.marks'))
// Branch details: requirements, references and intent per branch.
{
  const forkWithMaterials = {
    id: 'fork1',
    children: [
      {
        id: 'c1', active: true, nodes: 2, leafId: 'leaf1', sequence: 2, summary: 'A 分支', at: new Date().toISOString(),
        materials: {
          requirements: [{ name: '要求A.txt', summary: '金额单位万元' }],
          references: [{ name: '参考A.txt', summary: '' }],
          intent: { text: '按 A 口径填写', principles: '数据先行', notes: '' },
        },
      },
      {
        id: 'c2', active: false, nodes: 1, leafId: 'leaf2', sequence: 3, summary: 'B 分支', at: new Date().toISOString(),
        materials: { requirements: [], references: [], intent: { text: '', principles: '', notes: '' } },
      },
    ],
  }
  const start = strings.length
  render(React.createElement(components.BranchMenu, { fork: forkWithMaterials, t, onPick: noop, onClose: noop }))
  const menu = strings.slice(start).join(' ')
  const checks = [
    ['branch requirements listed', menu.includes('要求A.txt')],
    ['branch references listed', menu.includes('参考A.txt')],
    ['branch intent shown', menu.includes('按 A 口径填写') && menu.includes('数据先行')],
    ['empty branch says so', menu.includes(t('branch.noRequirement')) && menu.includes(t('branch.noIntent'))],
    ['both branches named', menu.includes('A 分支') && menu.includes('B 分支')],
  ]
  for (const [label, ok] of checks) {
    console.log(ok ? `PASS BranchMenu ${label}` : `FAIL BranchMenu ${label}: ${menu.slice(0, 200)}`)
    if (!ok) failures += 1
  }
}
check('Badge', { tone: 'warn', children: 'x', onClick: noop })

// The boundary must show a recovery card instead of a blank panel.
{
  const start = strings.length
  const boundary = new components.PageBoundary({ t })
  boundary.state = { error: new Error('boom-boom') }
  let output
  try { output = boundary.render() } catch (error) { errors.push({ name: 'PageBoundary', error }) }
  if (output !== undefined) render(output)
  const text = strings.slice(start).join(' ')
  const ok = text.includes(t('app.crashed')) && text.includes('boom-boom') && text.includes(t('app.reload'))
  console.log(ok ? `PASS PageBoundary fallback (${text.length} chars)` : `FAIL PageBoundary fallback: ${text.slice(0, 160)}`)
  if (!ok) failures += 1
}

if (errors.length > 0) {
  console.log('\nErrors captured during render:')
  for (const item of errors) console.log(` - ${item.name}: ${item.error?.message ?? item.error}`)
}

rmSync(root, { recursive: true, force: true })
rmSync(userDir, { recursive: true, force: true })
console.log(failures === 0 ? '\nPASS render smoke complete' : `\nFAIL ${failures} component(s)`)
process.exit(failures === 0 ? 0 : 1)
