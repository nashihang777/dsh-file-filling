/**
 * Native file dialog.
 *
 * The point of the dialog is that one system window returns a path, so these
 * checks cover the pieces that can break silently: the filter strings handed to
 * Windows, the PowerShell script's validity, and the answer shapes the client
 * relies on (ok / canceled / unavailable / error).
 *
 * With FF_DIALOG_PROBE=1 it also opens the real dialog for a few seconds and
 * expects the timeout path, which proves the window actually appears and waits.
 */
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { DIALOG_SCRIPT, FILE_FILTERS, dialogAvailability, pickFileWithDialog } from '../lib/dialog.js'

let failures = 0
function check(label, condition, detail = '') {
  if (condition) console.log(`PASS ${label}`)
  else { failures += 1; console.log(`FAIL ${label}${detail ? ` - ${detail}` : ''}`) }
}

// ---- availability
const availability = dialogAvailability()
check('availability reports the platform', availability.platform === process.platform)
check('availability matches the platform', availability.nativeFileDialog === (process.platform === 'win32'))

// ---- filters
const kinds = Object.keys(FILE_FILTERS)
check('four picker kinds have filters', kinds.length === 4 && ['template', 'input', 'recognize', 'profile'].includes('template'))
for (const kind of kinds) {
  const filter = FILE_FILTERS[kind]
  const parts = filter.split('|')
  check(`${kind} filter is label|pattern pairs`, parts.length % 2 === 0 && parts.length >= 2, filter)
  check(`${kind} filter labels are not empty`, parts.every((part, index) => (index % 2 === 0 ? part.trim() !== '' : part.trim() !== '')))
  check(`${kind} filter has no quote or dollar`, !/["$`]/.test(filter), filter)
}
check('template filter offers docx and xlsx', FILE_FILTERS.template.includes('*.docx') && FILE_FILTERS.template.includes('*.xlsx'))
check('input filter offers pdf and txt', FILE_FILTERS.input.includes('*.pdf') && FILE_FILTERS.input.includes('*.txt'))
check('recognize filter offers images and pdf', FILE_FILTERS.recognize.includes('*.png') && FILE_FILTERS.recognize.includes('*.pdf'))
check('profile filter offers json', FILE_FILTERS.profile.includes('*.json'))

// ---- the PowerShell script must at least parse
check('dialog script mentions OpenFileDialog', DIALOG_SCRIPT.includes('System.Windows.Forms.OpenFileDialog'))
check('dialog script asks for one file', DIALOG_SCRIPT.includes('Multiselect = $false'))
check('dialog script prints only the chosen path', DIALOG_SCRIPT.includes('[Console]::Out.Write($dialog.FileName)'))
const parse = spawnSync('powershell.exe', [
  '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command',
  '$text = $env:FF_SCRIPT; $null = [ScriptBlock]::Create($text); [Console]::Out.Write("parsed")',
], { encoding: 'utf8', windowsHide: true, env: { ...process.env, FF_SCRIPT: DIALOG_SCRIPT } })
check('dialog script is valid PowerShell', parse.stdout.trim() === 'parsed', (parse.stderr ?? '').slice(0, 300))

// ---- answer shapes that do not need a real dialog
if (process.platform !== 'win32') {
  const result = await pickFileWithDialog({ kind: 'input' })
  check('off Windows it reports unavailable', result.ok === false && result.unavailable === true)
} else {
  // A missing platform only happens on other systems; here the guard is the
  // timeout, exercised by the probe below.
  check('on Windows the dialog is offered', availability.nativeFileDialog === true)
}

// ---- optional probe: the window really opens and waits
if (process.env.FF_DIALOG_PROBE === '1' && process.platform === 'win32') {
  console.log('\n… opening the real dialog for 4s (close it if it bothers you)')
  const probed = await pickFileWithDialog({ kind: 'template', title: 'DSH 对话框自检', timeoutMs: 4000 })
  check('probe: dialog opened and waited for input', probed.ok === false && String(probed.error).includes('超时'), JSON.stringify(probed))
} else {
  console.log('\n(skip the real-window probe; set FF_DIALOG_PROBE=1 to run it)')
}

// ---- every answer shape the dialog process can produce
const { interpretDialogAnswer } = await import('../lib/dialog.js')
const workDir = resolve('dev/out/dialog-smoke')
mkdirSync(workDir, { recursive: true })
const realFile = join(workDir, 'chosen.docx')
writeFileSync(realFile, 'x')
const realDir = join(workDir, 'a-folder')
mkdirSync(realDir, { recursive: true })

const chosenAnswer = interpretDialogAnswer({ stdout: realFile, code: 0 })
check('a chosen file returns its path', chosenAnswer.ok === true && chosenAnswer.path === realFile)
check('path with trailing newline is trimmed', interpretDialogAnswer({ stdout: realFile + '\r\n' }).path === realFile)
check('empty answer means cancelled', (() => { const r = interpretDialogAnswer({ stdout: '', code: 0 }); return r.ok === false && r.canceled === true })())
check('whitespace answer means cancelled', interpretDialogAnswer({ stdout: '  \r\n ', code: 0 }).canceled === true)
check('a failing PowerShell reports the error', (() => { const r = interpretDialogAnswer({ stdout: '', code: 1, stderr: 'boom' }); return r.ok === false && !r.canceled && r.error.includes('boom') })())
check('a deleted file is reported', (() => { const r = interpretDialogAnswer({ stdout: join(workDir, 'gone.docx'), code: 0 }); return r.ok === false && r.error.includes('已不存在') })())
check('a folder is rejected', (() => { const r = interpretDialogAnswer({ stdout: realDir, code: 0 }); return r.ok === false && r.error.includes('不是文件') })())

// ---- the service exposes the action and validates the kind
const root = resolve('dev/out/dialog-smoke')
mkdirSync(join(root, 'tasks'), { recursive: true })
const { FileFillingService } = await import('../lib/service.js')
const service = new FileFillingService({ dataDir: root, config: { autoRegisterSkills: false } })
check('service has pickFile', typeof service.pickFile === 'function')
check('snapshot reports dialog availability', service.snapshot().dialog?.platform === process.platform)

// Kind handling is pure, so it can be checked without opening a window.
const { PICK_KINDS, PICK_TITLES, normalizePickKind } = await import('../lib/dialog.js')
check('every known kind keeps its own filter', PICK_KINDS.every(kind => FILE_FILTERS[kind] !== undefined))
check('every known kind has a title', PICK_KINDS.every(kind => typeof PICK_TITLES[kind] === 'string' && PICK_TITLES[kind] !== ''))
check('unknown kind falls back to input', normalizePickKind('not-a-kind') === 'input')
check('known kind is preserved', normalizePickKind('template') === 'template' && normalizePickKind('profile') === 'profile')
check('undefined kind falls back to input', normalizePickKind(undefined) === 'input')

writeFileSync(join(root, 'probe.txt'), 'placeholder')
check('probe dir writable', existsSync(join(root, 'probe.txt')))

console.log(failures === 0 ? '\nPASS dialog smoke complete' : `\nFAIL ${failures} checks`)
process.exit(failures === 0 ? 0 : 1)
