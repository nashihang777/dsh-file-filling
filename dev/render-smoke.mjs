/**
 * Render smoke test for the Client half.
 *
 * The panel blanked in production because a component called t() without a
 * binding: a plain syntax check cannot see that. This harness evaluates the real
 * factory with a tiny React shim, then *calls* every component with realistic
 * fixtures and walks the resulting element tree, collecting throws and the
 * visible text (so an empty dialog fails too).
 */
import { readFileSync, mkdirSync, rmSync } from 'node:fs'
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
import('node:fs').then(() => {})
const { writeFileSync } = await import('node:fs')
writeFileSync(templatePath, buildDocx({ title: '月度统计表', blocks: [{ type: 'p', text: '填报人：{{name}}' }] }))
const task = service.createTask({ name: '2026 年 11 月月报', categoryId: 'daily-stats', profileId: profile.profileId })
service.addTaskTemplate(task.taskId, { path: templatePath })
service.addTaskText(task.taskId, { kind: 'requirement', name: '填写要求', text: '按月度口径填写。' })
const produced = join(userDir, 'v1.docx')
writeFileSync(produced, buildDocx({ title: '月报', blocks: [{ type: 'p', text: '期末在岗 128 人。' }] }))
const submitted = service.submitAgentVersion(task.taskId, { files: [produced], summary: '首版', changes: ['填写人数'] })
const detail = service.versionDetail(task.taskId, submitted.versionId)
service.addMark(task.taskId, {
  versionId: submitted.versionId,
  blockId: detail.version.preview.blocks.find(block => block.type === 'p')?.id ?? 'p0',
  category: 'info-error',
  note: '应为 129 人',
})
const state = service.snapshot(task.taskId)
const taskDetail = state.task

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
    if (index >= scope.values.length) scope.values[index] = typeof initial === 'function' ? initial() : initial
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
const testExport = `    return {
      __test: { App, Panel, PageBoundary, DataFlowModal, Modal, ProfileEditorModal, TaskCreateModal, TaskSettingsModal, TemplateInspectModal, FilePickerModal, PasteInputModal, ParsedModal, ConfirmModal, ProposalModal, VersionCard, PreviewPane, MarksPanel, ReviewPanel, TasksTab, TaskDetail, TemplatesTab: undefined, ProfilesTab, SkillsTab, SettingsTab, Badge },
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
if (typeof dictionary.zh?.privacy?.title === 'string' || dictionary.zh == null) { /* fine */ }
const t = (key) => (dictionary.zh && Object.prototype.hasOwnProperty.call(dictionary.zh, key) ? dictionary.zh[key] : key)

// ------------------------------------------------------------------- renderer
function render(node, depth = 0) {
  if (depth > 80 || node === null || node === undefined || typeof node === 'boolean') return
  if (typeof node === 'string' || typeof node === 'number') { strings.push(String(node)); return }
  if (Array.isArray(node)) { for (const child of node) render(child, depth + 1); return }
  if (!node || node.element !== true) return
  const { type, props } = node
  if (typeof type === 'string') { render(props.children, depth + 1); return }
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
  let output
  try { output = type(props) } catch (error) { errors.push({ name: type.name || 'anonymous', error }) } finally { restore() }
  if (output !== undefined) render(output, depth + 1)
}

function check(name, props, expectation) {
  const before = strings.length
  render(React.createElement(components[name], props))
  const text = strings.slice(before).join(' ')
  const failure = errors.filter(item => item.name === name || true).slice(-1)[0]
  if (errors.length > 0) {
    const last = errors[errors.length - 1]
    console.log(`FAIL ${name} threw: ${last.name}: ${last.error?.message ?? last.error}`)
    return false
  }
  if (expectation && !text.includes(expectation)) {
    console.log(`FAIL ${name} rendered no "${expectation}" (text: ${text.slice(0, 160)})`)
    return false
  }
  console.log(`PASS ${name} (${text.length} chars)`)
  return true
}

let failures = 0
const verify = (ok) => { if (!ok) failures += 1 }

const noop = () => {}

verify(check('Panel', { t }))
verify(check('DataFlowModal', { t, onClose: noop, onOpenSettings: noop }, t('privacy.title')))
verify(check('DataFlowModal', { t, onClose: noop, onOpenSettings: noop }, t('privacy.stays')))
verify(check('DataFlowModal', { t, onClose: noop, onOpenSettings: noop }, t('privacy.localModelTitle')))
verify(check('ProfileEditorModal', { profile: null, t, onClose: noop, onSaved: noop }, '档案'))
verify(check('ProfileEditorModal', { profile: state.profiles[0], t, onClose: noop, onSaved: noop }))
verify(check('TaskCreateModal', { state, t, onClose: noop, onCreated: async () => {}, openProfileEditor: noop }, '任务'))
verify(check('TaskSettingsModal', { task: taskDetail, state, t, onClose: noop, onSaved: noop, notify: noop }))
verify(check('FilePickerModal', { mode: 'template', t, uiWorkspace: undefined, onClose: noop, onConfirm: async () => {} }, t('picker.templateTitle')))
verify(check('FilePickerModal', { mode: 'input', kind: 'requirement', t, uiWorkspace: undefined, onClose: noop, onConfirm: async () => {} }, t('picker.inputTitle')))
verify(check('TemplateInspectModal', { taskId: task.taskId, template: taskDetail.templates[0], t, onClose: noop }))
verify(check('PasteInputModal', { kind: 'requirement', taskId: task.taskId, t, notify: noop, onClose: noop, onSaved: async () => {} }))
verify(check('ParsedModal', { input: { ...taskDetail.inputs[0], parsed: { status: 'parsed', summary: '摘要', requirements: ['a'], keyPoints: [], dataPoints: [], style: [], constraints: [], risks: [], provider: 'p', model: 'm' } }, t, onClose: noop }))
verify(check('ConfirmModal', { title: '删除', body: '确认？', t, onClose: noop, onConfirm: noop }))
verify(check('ProposalModal', {
  proposal: { id: 'sp1', skillId: 'daily-stats', summary: '归纳', content: '# 规则', markIds: ['m1'] },
  task: taskDetail,
  state,
  t,
  onClose: noop,
  onApplied: noop,
}, t('review.proposalTitle')))
verify(check('TasksTab', { state, t, selectedTaskId: task.taskId, onSelectTask: noop, reload: noop, notify: noop, openProfileEditor: noop, goProfiles: noop, uiWorkspace: undefined, liveJob: null, taskSeed: null, onClearTaskSeed: noop }))
verify(check('TaskDetail', { state, task: taskDetail, t, reload: noop, notify: noop, openProfileEditor: noop, goProfiles: noop, uiWorkspace: undefined, liveJob: null }, '月报'))
verify(check('ProfilesTab', { state, t, reload: noop, notify: noop, openProfileEditor: noop, onCreateTask: noop }))
verify(check('SkillsTab', { state, t, reload: noop, notify: noop }))
verify(check('SettingsTab', { state, t, reload: noop, notify: noop }))
verify(check('VersionCard', { version: taskDetail.versions[0], task: taskDetail, t, active: true, busy: false, onView: noop, onRetry: noop, notify: noop }))
verify(check('PreviewPane', { preview: taskDetail.versions[0].preview, marks: taskDetail.marks, files: taskDetail.versions[0].files, t, version: taskDetail.versions[0], onAddMark: async () => ({ ok: true }), selectedMarkId: null, onSelectMark: noop, notify: noop }))
verify(check('MarksPanel', { t, marks: taskDetail.marks, allMarkCount: 1, selectedMarkId: null, onSelectMark: noop, onDelete: noop, onImprove: noop, proposing: false }, t('review.marks')))
verify(check('ReviewPanel', { state, task: taskDetail, t, version: taskDetail.versions[0], marks: taskDetail.marks, notify: noop, refresh: async () => {}, addMark: async () => ({ ok: true }), deleteMark: noop }))
verify(check('Badge', { tone: 'warn', children: 'x', onClick: noop }))

// The boundary must show a recovery card instead of a blank panel.
{
  const before = strings.length
  const boundary = new components.PageBoundary({ t })
  boundary.state = { error: new Error('boom-boom') }
  let output
  try { output = boundary.render() } catch (error) { errors.push({ name: 'PageBoundary', error }) }
  if (output !== undefined) render(output)
  const text = strings.slice(before).join(' ')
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
