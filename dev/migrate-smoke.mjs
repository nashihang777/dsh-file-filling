/**
 * Exercise the v1 → v2 store migration: a v1 database with a template library
 * and copied input files must come out with paths-only tasks, its copies gone,
 * and its generated outputs untouched.
 */
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { buildDocx } from '../lib/docx.js'
import { FileFillingService } from '../lib/service.js'

const root = resolve('dev/out/migrate-smoke')
rmSync(root, { recursive: true, force: true })
mkdirSync(join(root, 'templates', 'tpl_old'), { recursive: true })
mkdirSync(join(root, 'tasks', 'task_old', 'inputs'), { recursive: true })
mkdirSync(join(root, 'tasks', 'task_old', 'outputs', 'v1'), { recursive: true })

const userTemplate = resolve('dev/out/migrate-user/template.docx')
mkdirSync(resolve('dev/out/migrate-user'), { recursive: true })
writeFileSync(userTemplate, buildDocx({ title: 'x', blocks: [{ type: 'p', text: '{{a}}' }] }))

writeFileSync(join(root, 'templates', 'tpl_old', 'old.docx'), 'stale copy')
writeFileSync(join(root, 'tasks', 'task_old', 'inputs', 'in_old_req.txt'), 'stale copy')
writeFileSync(join(root, 'tasks', 'task_old', 'outputs', 'v1', 'out.docx'), 'generated output')

const at = new Date().toISOString()
const v1 = {
  version: 1,
  createdAt: at,
  updatedAt: at,
  settings: { defaultFormats: { docx: true, pdf: true, doc: true }, pdfConverter: 'auto', autoParse: false, modelRoute: { provider: '', model: '' }, maxOutputTokens: 16000 },
  profiles: {},
  skills: {},
  categories: [{ id: 'general', name: '通用填写', skillId: 'general', description: '', builtin: true, createdAt: at }],
  templates: {
    tpl_old: {
      id: 'tpl_old', name: '旧模板', description: '', fileName: 'old.docx', relPath: 'templates/tpl_old/old.docx',
      size: 10, sha256: 'x', kind: 'docx', placeholders: ['{{a}}'], text: '{{a}}', blocks: [], sheets: [],
      createdAt: at, updatedAt: at,
    },
  },
  tasks: {
    task_old: {
      id: 'task_old', name: '旧任务', categoryId: 'general', profileId: '', status: 'generated',
      intent: { text: '', principles: '', notes: '' },
      templateIds: ['tpl_old'], primaryTemplateId: 'tpl_old',
      inputs: [
        { id: 'in_old', kind: 'requirement', name: '要求.txt', fileName: '要求.txt', storedName: 'in_old_要求.txt', relPath: 'tasks/task_old/inputs/in_old_要求.txt', size: 10, ext: 'txt', sha256: 'x', addedAt: at, text: '要求内容', warning: undefined, parsed: { status: 'parsed', summary: '保留的解析结果' } },
        { id: 'in_manual', kind: 'reference', name: '粘贴内容', fileName: '', storedName: '', relPath: '', size: 6, ext: 'txt', sha256: 'x', addedAt: at, text: '粘贴的话', warning: undefined, parsed: null, manual: true },
      ],
      versions: [{ id: 'v_old', number: 1, at, mode: 'docx-fill', summary: '首版', changes: [], notes: [], status: 'ready', skillId: 'general', skillVersion: 1, profileId: '', profileVersion: 1, formats: ['docx'], files: [{ id: 'f_old', format: 'docx', name: 'out.docx', relPath: 'tasks/task_old/outputs/v1/out.docx', size: 17, sha256: 'x', mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' }], preview: { kind: 'none', blocks: [], text: '' }, docText: '', model: null, warnings: [], marksCount: 0 }],
      currentVersionId: 'v_old',
      marks: [{ id: 'mk_old', taskId: 'task_old', versionId: 'v_old', blockId: 'p0', start: 0, end: 1, quote: 'x', category: 'info-error', note: '旧标记', status: 'open', at }],
      proposals: [],
      history: [],
      lastJob: null,
      formats: ['docx'],
    },
  },
  audit: [],
}
writeFileSync(join(root, 'db.json'), JSON.stringify(v1))

let failures = 0
function check(label, condition, detail = '') {
  if (condition) console.log(`PASS ${label}`)
  else { failures += 1; console.log(`FAIL ${label}${detail ? ` - ${detail}` : ''}`) }
}

const service = new FileFillingService({ dataDir: root, config: { autoRegisterSkills: false } })
const db = service.db

check('database upgraded to v2', db.version === 2, String(db.version))
check('template library dropped', db.templates === undefined)
check('template copies deleted', existsSync(join(root, 'templates')) === false)
check('input copies deleted', existsSync(join(root, 'tasks', 'task_old', 'inputs')) === false)
check('generated output kept', existsSync(join(root, 'tasks', 'task_old', 'outputs', 'v1', 'out.docx')))

const task = db.tasks.task_old
check('template references cleared', Array.isArray(task.templates) && task.templates.length === 0)
check('legacy ids removed', task.templateIds === undefined && task.primaryTemplateId === undefined)
const fileInput = task.inputs.find(item => item.id === 'in_old')
check('file input needs a new path', fileInput.needsPath === true && fileInput.path === '' && fileInput.hasFile === false)
check('parsed analysis preserved', fileInput.parsed?.summary === '保留的解析结果')
const manualInput = task.inputs.find(item => item.id === 'in_manual')
check('pasted input preserved', manualInput.text === '粘贴的话' && manualInput.path === '')
check('version kept', task.versions.length === 1 && task.versions[0].files[0].relPath === 'tasks/task_old/outputs/v1/out.docx')
check('marks kept', task.marks.length === 1)
check('history explains the change', task.history.some(entry => entry.action === 'store.migrate.v2'))
check('audit explains the change', db.audit.some(entry => entry.action === 'store.migrate.v2'))

// The migrated database must be usable: re-point the template and generate a preview.
const reattached = service.addTaskTemplate('task_old', { path: userTemplate })
check('template re-attached by path', reattached.template.path === userTemplate)
const detail = service.snapshot('task_old').task
check('migrated task renders', detail.templates.length === 1 && detail.templates[0].exists === true)
check('missing file input is flagged', detail.inputs.find(item => item.id === 'in_old').missing === true)

// A second open must not re-run the migration.
const again = new FileFillingService({ dataDir: root, config: { autoRegisterSkills: false } })
check('migration is one-shot', again.store.migration?.changed !== true)
check('template reference survives reopen', again.db.tasks.task_old.templates.length === 1)

console.log(failures === 0 ? '\nPASS migration smoke complete' : `\nFAIL ${failures} checks`)
process.exit(failures === 0 ? 0 : 1)
