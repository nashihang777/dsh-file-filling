/**
 * Guard against data loss when a v2 database still carries an empty leftover
 * `templates` block: the migration must clean the key without touching the
 * path-only template references tasks already have.
 */
import { existsSync, mkdirSync, rmSync, writeFileSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { buildDocx } from '../lib/docx.js'
import { FileFillingService } from '../lib/service.js'

const root = resolve('dev/out/leftover-smoke')
rmSync(root, { recursive: true, force: true })
mkdirSync(join(root, 'tasks'), { recursive: true })

const userTemplate = resolve('dev/out/leftover-user/template.docx')
mkdirSync(resolve('dev/out/leftover-user'), { recursive: true })
writeFileSync(userTemplate, buildDocx({ title: 'x', blocks: [{ type: 'p', text: '{{a}}' }] }))

const at = new Date().toISOString()
const db = {
  version: 2,
  createdAt: at,
  updatedAt: at,
  settings: { defaultFormats: { docx: true, pdf: true, doc: true }, pdfConverter: 'auto', autoParse: false, modelRoute: { provider: '', model: '' }, maxOutputTokens: 16000 },
  profiles: {},
  skills: {},
  categories: [],
  // Leftover from a pre-fix save: empty, but present.
  templates: {},
  tasks: {
    task_v2: {
      id: 'task_v2',
      name: '已迁移任务',
      categoryId: 'general',
      profileId: '',
      status: 'draft',
      intent: { text: '', principles: '', notes: '' },
      templates: [{ id: 'tpl_new', path: userTemplate, name: 'template.docx', ext: 'docx', primary: true, addedAt: at }],
      inputs: [{ id: 'in_v2', kind: 'requirement', name: 'in.txt', path: 'C:\\somewhere\\in.txt', hasFile: true, manual: false, ext: 'txt', size: 10, addedAt: at, parsed: null }],
      versions: [],
      currentVersionId: null,
      marks: [],
      proposals: [],
      history: [],
      lastJob: null,
      formats: ['docx', 'pdf'],
    },
  },
  audit: [],
}
writeFileSync(join(root, 'db.json'), JSON.stringify(db))

let failures = 0
function check(label, condition, detail = '') {
  if (condition) console.log(`PASS ${label}`)
  else { failures += 1; console.log(`FAIL ${label}${detail ? ` - ${detail}` : ''}`) }
}

const service = new FileFillingService({ dataDir: root, config: { autoRegisterSkills: false } })
const task = service.db.tasks.task_v2
check('leftover key removed from memory', service.db.templates === undefined)
check('task template reference preserved', task.templates.length === 1 && task.templates[0].path === userTemplate)
check('v2 input path preserved', task.inputs[0].path === 'C:\\somewhere\\in.txt' && task.inputs[0].needsPath === undefined)
check('no spurious history entry', task.history.length === 0)

// The cleanup must be written to disk so the file stops carrying the key.
const onDisk = JSON.parse(readFileSync(join(root, 'db.json'), 'utf8'))
check('leftover key removed from disk', onDisk.templates === undefined)
check('template reference on disk', onDisk.tasks.task_v2.templates[0].path === userTemplate)
check('template file untouched', existsSync(userTemplate))

const again = new FileFillingService({ dataDir: root, config: { autoRegisterSkills: false } })
check('second open is a no-op', again.store.migration?.changed !== true)
check('reference still there', again.db.tasks.task_v2.templates[0].path === userTemplate)

console.log(failures === 0 ? '\nPASS leftover smoke complete' : `\nFAIL ${failures} checks`)
process.exit(failures === 0 ? 0 : 1)
