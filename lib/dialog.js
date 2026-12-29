/**
 * Native "open file" dialog for the Host half.
 *
 * The plugin addresses files by path, so a folder browser followed by an in-page
 * list is one step too many: this asks Windows itself for the file and returns
 * the absolute path. Users pick a file once, in the dialog they already know.
 *
 * Only the local desktop can do this (Windows Forms through powershell.exe); on
 * any other platform the caller falls back to the in-page browser.
 */
import { spawn } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const DIALOG_TIMEOUT_MS = 300_000

/** File filters per kind; the value is `label|pattern` pairs joined by `|`. */
export const FILE_FILTERS = {
  template: 'Word / Excel 模板 (*.docx;*.xlsx)|*.docx;*.xlsx|所有文件 (*.*)|*.*',
  input: '文档 (*.docx;*.xlsx;*.pdf;*.txt;*.md;*.csv;*.json;*.rtf;*.doc)|*.docx;*.xlsx;*.pdf;*.txt;*.md;*.csv;*.json;*.rtf;*.doc|所有文件 (*.*)|*.*',
  recognize: '图片、扫描件、文档 (*.png;*.jpg;*.jpeg;*.bmp;*.webp;*.gif;*.tif;*.tiff;*.pdf;*.doc;*.docx;*.xlsx;*.rtf;*.txt;*.md;*.html)|*.png;*.jpg;*.jpeg;*.bmp;*.webp;*.gif;*.tif;*.tiff;*.pdf;*.doc;*.docx;*.xlsx;*.rtf;*.txt;*.md;*.html|所有文件 (*.*)|*.*',
  profile: '档案 JSON (*.json)|*.json|所有文件 (*.*)|*.*',
}

/** Kinds a picker can ask for, with the dialog title used by default. */
export const PICK_KINDS = ['template', 'input', 'recognize', 'profile']

export const PICK_TITLES = {
  template: '选择模板文件',
  input: '选择填写要求或参考文件',
  recognize: '选择要识别的文件',
  profile: '选择档案 JSON 文件',
}

/** Unknown kinds fall back to a general file picker instead of failing. */
export function normalizePickKind(kind) {
  return PICK_KINDS.includes(kind) ? kind : 'input'
}

export const DIALOG_SCRIPT = String.raw`
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms | Out-Null
Add-Type -AssemblyName System.Drawing | Out-Null

# An invisible top-most owner keeps the dialog in front of the app window.
$owner = New-Object System.Windows.Forms.Form
$owner.Text = '选择文件'
$owner.TopMost = $true
$owner.ShowInTaskbar = $false
$owner.Opacity = 0
$owner.Width = 1
$owner.Height = 1
$owner.StartPosition = 'CenterScreen'

$dialog = New-Object System.Windows.Forms.OpenFileDialog
$dialog.Title = $env:FF_TITLE
$dialog.Filter = $env:FF_FILTER
$dialog.FilterIndex = 1
$dialog.Multiselect = $false
$dialog.RestoreDirectory = $true
$dialog.CheckFileExists = $true

$result = $dialog.ShowDialog($owner)
$owner.Close()

# Never print the path itself: PowerShell would encode it with the console
# codepage and Chinese names would arrive mangled. Write UTF-8 and print a status.
[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding $false
if ($result -eq [System.Windows.Forms.DialogResult]::OK) {
  $utf8 = New-Object System.Text.UTF8Encoding $false
  [System.IO.File]::WriteAllText($env:FF_OUT, $dialog.FileName, $utf8)
  [Console]::Out.Write('ok')
} else {
  [Console]::Out.Write('cancel')
}
`

/**
 * Interpret what the dialog process printed. Pure, so every branch (chosen,
 * cancelled, failed, path gone) can be checked without opening a window.
 */
export function interpretDialogAnswer({ stdout = '', code = 0, stderr = '', chosenFile } = {}) {
  const status = String(stdout ?? '').replace(/\r/g, '').trim()
  // The path comes from the UTF-8 hand-off file; stdout is only a status word
  // (and, from an older build, could still be the path itself).
  const fromFile = typeof chosenFile === 'string' ? chosenFile.replace(/^\uFEFF/, '').replace(/\r?\n$/, '').trim() : ''
  const chosen = fromFile !== '' ? fromFile : (status === 'ok' || status === 'cancel' ? '' : status)
  if (chosen === '') {
    // Nothing printed means the user closed the dialog, unless PowerShell failed.
    if (code !== 0 && String(stderr ?? '').trim() !== '') {
      return { ok: false, error: `文件选择失败：${String(stderr).trim().slice(0, 500)}` }
    }
    return { ok: false, canceled: true }
  }
  if (!existsSync(chosen)) return { ok: false, error: `所选文件已不存在：${chosen}` }
  try {
    if (!statSync(chosen).isFile()) return { ok: false, error: '所选路径不是文件' }
  } catch (error) {
    return { ok: false, error: `无法读取所选文件：${String(error?.message ?? error)}` }
  }
  return { ok: true, path: chosen }
}

/**
 * Ask the operating system for one file.
 * @returns {Promise<{ ok: true, path: string } | { ok: false, canceled: true } | { ok: false, error: string, unavailable?: true }>}
 */
export function pickFileWithDialog({ kind = 'input', title = '选择文件', filter, timeoutMs = DIALOG_TIMEOUT_MS } = {}) {
  if (process.platform !== 'win32') {
    return Promise.resolve({ ok: false, unavailable: true, error: '当前系统没有原生的文件选择窗口，请用页面内的浏览或直接填写路径' })
  }
  const chosenFilter = typeof filter === 'string' && filter !== '' ? filter : (FILE_FILTERS[kind] ?? FILE_FILTERS.input)

  return new Promise((resolve) => {
    let stdout = ''
    let stderr = ''
    let settled = false
    const finish = (value) => {
      if (settled) return
      settled = true
      resolve(value)
    }

    // A private directory keeps the hand-off file away from other pickers.
    let handoffDir = ''
    let handoffFile = ''
    try {
      handoffDir = mkdtempSync(join(tmpdir(), 'dsh-ff-pick-'))
      handoffFile = join(handoffDir, 'chosen.txt')
    } catch {
      handoffDir = ''
      handoffFile = ''
    }

    const child = spawn('powershell.exe', [
      '-NoProfile',
      '-STA',
      '-NonInteractive',
      '-ExecutionPolicy',
      'Bypass',
      '-Command',
      DIALOG_SCRIPT,
    ], {
      windowsHide: true,
      env: { ...process.env, FF_TITLE: title, FF_FILTER: chosenFilter, FF_OUT: handoffFile },
      stdio: ['ignore', 'pipe', 'pipe'],
    })

    const timer = setTimeout(() => {
      try { child.kill() } catch { /* already gone */ }
      if (handoffDir !== '') {
        try {
          rmSync(handoffDir, { recursive: true, force: true })
        } catch {
          // A leftover temp directory is harmless.
        }
      }
      finish({ ok: false, error: '文件选择窗口超时未选择' })
    }, timeoutMs)

    child.stdout.setEncoding('utf8')
    child.stderr.setEncoding('utf8')
    child.stdout.on('data', (chunk) => { stdout += chunk })
    child.stderr.on('data', (chunk) => { stderr += chunk })
    child.on('error', (error) => {
      clearTimeout(timer)
      finish({ ok: false, unavailable: true, error: `无法打开文件选择窗口：${String(error?.message ?? error)}` })
    })
    child.on('close', (code) => {
      clearTimeout(timer)
      let chosenFile = ''
      if (handoffFile !== '') {
        try {
          chosenFile = readFileSync(handoffFile, 'utf8')
        } catch {
          chosenFile = ''
        }
      }
      finish(interpretDialogAnswer({ stdout, code, stderr, chosenFile }))
      if (handoffDir !== '') {
        try {
          rmSync(handoffDir, { recursive: true, force: true })
        } catch {
          // A leftover temp directory is harmless.
        }
      }
    })
  })
}

/** Whether the native dialog can be offered here. */
export function dialogAvailability() {
  return { platform: process.platform, nativeFileDialog: process.platform === 'win32' }
}

/**
 * Show a directory in the operating system's file manager.
 *
 * Opening the folder is a shell action, not an HTTP download: the browser cannot
 * do it, and the user asked to reach the generated files where they actually
 * live. The directory is validated first so a stale task cannot launch the file
 * manager at a path that no longer exists.
 */
export function openDirectoryInFileManager(dirPath) {
  const target = String(dirPath ?? '').trim()
  if (target === '') throw new Error('没有可打开的目录')
  if (!existsSync(target)) throw new Error(`目录不存在：${target}`)
  if (!statSync(target).isDirectory()) throw new Error(`该路径不是目录：${target}`)

  const command = process.platform === 'win32'
    ? 'explorer.exe'
    : process.platform === 'darwin' ? 'open' : 'xdg-open'

  // Detached so the request returns immediately and the window outlives it.
  // explorer.exe often exits non-zero even on success, so the exit code is ignored.
  const child = spawn(command, [target], { detached: true, stdio: 'ignore', windowsHide: false })
  child.on('error', () => { /* the caller only needs to know the path was valid */ })
  child.unref()
  return { ok: true, path: target }
}
