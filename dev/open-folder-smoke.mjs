/**
 * "Open folder" wiring.
 *
 * Three things have to hold: the validation refuses paths that are not a real
 * directory (before any shell is launched), the action is reachable from the Host,
 * and the button is actually rendered in the 生成文件 card. The real shell launch is
 * checked once, separately, because opening a window in a unit test would be rude.
 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { openDirectoryInFileManager } from '../lib/dialog.js'

let failures = 0
function check(label, condition, detail = '') {
  if (condition) console.log(`PASS ${label}`)
  else { failures += 1; console.log(`FAIL ${label}${detail ? ` - ${detail}` : ''}`) }
}
function expectThrow(label, fn, fragment) {
  try {
    fn()
    check(label, false, 'no error thrown')
  } catch (error) {
    const message = String(error?.message ?? error)
    check(label, message.includes(fragment), message)
  }
}

// ---- validation happens before any shell is launched
expectThrow('empty path is refused', () => openDirectoryInFileManager(''), '没有可打开的目录')
expectThrow('undefined path is refused', () => openDirectoryInFileManager(undefined), '没有可打开的目录')
expectThrow('missing directory is refused', () => openDirectoryInFileManager(join(tmpdir(), 'dsh-ff-not-there-9f2c')), '目录不存在')

const dir = mkdtempSync(join(tmpdir(), 'dsh-ff-open-'))
const file = join(dir, 'a.txt')
writeFileSync(file, 'x')
expectThrow('a file is refused', () => openDirectoryInFileManager(file), '不是目录')
rmSync(dir, { recursive: true, force: true })

// ---- the Host exposes the action and derives the path from the task id
{
  const index = readFileSync('index.js', 'utf8')
  check('Host routes task.openDir', /case 'task\.openDir': return service\.openTaskDirectory\(payload\.taskId\)/.test(index))
  check('Host routes data.openDir', /case 'data\.openDir': return service\.openDataDirectory\(\)/.test(index))

  const service = readFileSync('lib/service.js', 'utf8')
  check('service has openTaskDirectory', /^ {2}openTaskDirectory\(taskId\) \{/m.test(service))
  check('the path comes from workPaths, not from input', /const paths = this\.workPaths\(task\)/.test(service))
  check('the folder is created before opening', /mkdirSync\(paths\.dir, \{ recursive: true \}\)/.test(service))
  check('opening is audited', /audit\('task\.openDir'/.test(service))
}

// ---- the client renders the button in the 生成文件 card
{
  const client = readFileSync('client.js', 'utf8')
  check('client calls task.openDir', /callAction\('task\.openDir', \{ taskId: task\.id \}\)/.test(client))
  const cardStart = client.indexOf("tour: 'step-generate'")
  check('the generated-files card exists', cardStart > 0)
  const cardSlice = client.slice(cardStart, cardStart + 900)
  check('that card has an action button', cardSlice.includes("key: 'open-dir'"))
  check('the button uses the folder icon', cardSlice.includes("icon: 'folder'"))
  check('the button is labelled', cardSlice.includes("t('gen.openDir')"))
  check('the button shows a busy state', cardSlice.includes("busy === 'open-dir'"))
  check('the label exists in both languages',
    client.includes("'gen.openDir': '打开工作目录'") && client.includes("'gen.openDir': 'Open folder'"))
}

// ---- the Shell.Application approach is not used: explorer.exe with the path is
{
  const dialog = readFileSync('lib/dialog.js', 'utf8')
  check('uses the platform file manager', dialog.includes("process.platform === 'win32'") && dialog.includes('explorer.exe'))
  check('spawns detached so the request returns', /detached: true/.test(dialog))
  check('ignores the exit code', /child\.on\('error'/.test(dialog))
}

console.log(failures === 0 ? '\nPASS open-folder checks complete' : `\nFAIL ${failures} checks`)
process.exit(failures === 0 ? 0 : 1)
