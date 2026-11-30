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
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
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
check('dialog script never prints the path', !DIALOG_SCRIPT.includes('[Console]::Out.Write($dialog.FileName)'))
check('dialog script writes the path as UTF-8', DIALOG_SCRIPT.includes('New-Object System.Text.UTF8Encoding $false')
  && DIALOG_SCRIPT.includes('[System.IO.File]::WriteAllText($env:FF_OUT, $dialog.FileName'))
check('dialog script prints a plain status word', DIALOG_SCRIPT.includes("[Console]::Out.Write('ok')") && DIALOG_SCRIPT.includes("[Console]::Out.Write('cancel')"))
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

// ---- the whole hand-off, with a real Chinese filename
// This is the bug the user hit: PowerShell encoded the path with the console
// codepage, so 综合处副主任 arrived as mojibake and the existence check failed.
{
  const { DIALOG_SCRIPT, interpretDialogAnswer: interpret } = await import('../lib/dialog.js')
  const outDir = join(workDir, 'handoff')
  mkdirSync(outDir, { recursive: true })
  const chineseName = 'profile-综合处副主任.profile.json'
  const chineseFile = join(outDir, chineseName)
  writeFileSync(chineseFile, '{}')
  const handoff = join(outDir, 'chosen.txt')

  const runScript = (scriptText, fakePath) => spawnSync('powershell.exe', [
    '-NoProfile', '-STA', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', scriptText,
  ], {
    encoding: 'utf8',
    windowsHide: true,
    env: { ...process.env, FF_TITLE: '自检', FF_FILTER: 'JSON (*.json)|*.json', FF_OUT: handoff, FF_FAKE: fakePath },
  })

  // The real script, with only the modal call replaced by an automatic OK.
  const okScript = DIALOG_SCRIPT.replace(
    '$result = $dialog.ShowDialog($owner)',
    '$result = [System.Windows.Forms.DialogResult]::OK\n$dialog.FileName = $env:FF_FAKE',
  )
  if (okScript === DIALOG_SCRIPT) {
    check('script can be simulated', false, 'ShowDialog line not found')
  } else {
    const ok = runScript(okScript, chineseFile)
    check('simulated OK prints the ok status', ok.stdout.trim() === 'ok', JSON.stringify({ out: ok.stdout, err: (ok.stderr ?? '').slice(0, 200) }))
    const written = readFileSync(handoff, 'utf8')
    check('hand-off file holds the exact Chinese path', written.replace(/\r?\n$/, '') === chineseFile, JSON.stringify(written))
    check('hand-off file has no BOM', !written.startsWith('\uFEFF'))
    const answer = interpret({ stdout: ok.stdout, code: ok.status ?? 0, chosenFile: written })
    check('chosen Chinese file resolves', answer.ok === true && answer.path === chineseFile, JSON.stringify(answer))

    // Cancel writes nothing and reports cancellation.
    const cancelScript = DIALOG_SCRIPT.replace(
      '$result = $dialog.ShowDialog($owner)',
      '$result = [System.Windows.Forms.DialogResult]::Cancel',
    )
    try { rmSync(handoff, { force: true }) } catch { /* absent is fine */ }
    const cancelled = runScript(cancelScript, chineseFile)
    check('simulated cancel prints the cancel status', cancelled.stdout.trim() === 'cancel', JSON.stringify(cancelled.stdout))
    check('cancel leaves no hand-off file', !existsSync(handoff))
    const cancelAnswer = interpret({ stdout: cancelled.stdout, code: cancelled.status ?? 0 })
    check('cancel is reported as cancelled', cancelAnswer.ok === false && cancelAnswer.canceled === true)
  }
}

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
