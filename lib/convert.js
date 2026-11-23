/**
 * Format conversion for generated documents.
 *
 * DOCX/XLSX are produced natively by the plugin. PDF and legacy DOC need an
 * office engine; on Windows the installed Microsoft Word / Excel automation
 * model is preferred, with LibreOffice (`soffice`) as a portable fallback.
 * When neither exists the caller still gets the DOCX/XLSX plus a clear warning,
 * and a Word-compatible HTML `.doc` fallback is written instead of a fake DOCX.
 */
import { spawnSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, extname, join } from 'node:path'

const IS_WINDOWS = process.platform === 'win32'
const OFFICE_TIMEOUT_MS = 180_000

const OFFICE_SCRIPT = String.raw`
$ErrorActionPreference = 'Stop'
$kind = $env:FF_KIND
$inputPath = $env:FF_IN
$outputPath = $env:FF_OUT
$format = $env:FF_FORMAT
if ($kind -eq 'xlsx') {
  $app = New-Object -ComObject Excel.Application
  $app.Visible = $false
  $app.DisplayAlerts = $false
  try {
    $book = $app.Workbooks.Open($inputPath, 0, $true)
    try {
      $book.ExportAsFixedFormat(0, $outputPath)
    } finally {
      $book.Close($false)
    }
  } finally {
    $app.Quit()
  }
} else {
  $app = New-Object -ComObject Word.Application
  $app.Visible = $false
  $app.DisplayAlerts = 0
  try {
    $doc = $app.Documents.Open($inputPath, $false, $true)
    try {
      if ($format -eq 'pdf') {
        $doc.ExportAsFixedFormat($outputPath, 17)
      } else {
        try {
          $doc.SaveAs2($outputPath, 0)
        } catch {
          $doc.SaveAs([ref]$outputPath, [ref]0)
        }
      }
    } finally {
      $doc.Close($false)
    }
  } finally {
    $app.Quit()
  }
}
`

function runPowerShell(script, env, timeout) {
  const result = spawnSync('powershell.exe', [
    '-NoProfile',
    '-NonInteractive',
    '-ExecutionPolicy',
    'Bypass',
    '-Command',
    script,
  ], {
    env: { ...process.env, ...env },
    timeout,
    windowsHide: true,
    encoding: 'utf8',
    maxBuffer: 4 * 1024 * 1024,
  })
  return {
    ok: result.status === 0,
    status: result.status,
    signal: result.signal,
    stdout: String(result.stdout ?? '').trim(),
    stderr: String(result.stderr ?? '').trim(),
    error: result.error ? String(result.error.message ?? result.error) : '',
  }
}

let sofficeCache
function findSoffice() {
  if (sofficeCache !== undefined) return sofficeCache
  const candidates = [
    process.env.LIBREOFFICE_PATH,
    'C:\\Program Files\\LibreOffice\\program\\soffice.exe',
    'C:\\Program Files (x86)\\LibreOffice\\program\\soffice.exe',
    '/usr/bin/soffice',
    '/usr/local/bin/soffice',
    '/Applications/LibreOffice.app/Contents/MacOS/soffice',
  ].filter(value => typeof value === 'string' && value !== '')
  for (const candidate of candidates) {
    try {
      if (existsSync(candidate)) {
        sofficeCache = candidate
        return sofficeCache
      }
    } catch { /* keep looking */ }
  }
  const pathValue = process.env.PATH ?? ''
  const separator = IS_WINDOWS ? ';' : ':'
  const names = IS_WINDOWS ? ['soffice.exe'] : ['soffice']
  for (const directory of pathValue.split(separator)) {
    if (directory === '') continue
    for (const name of names) {
      const candidate = join(directory, name)
      try {
        if (existsSync(candidate)) {
          sofficeCache = candidate
          return sofficeCache
        }
      } catch { /* keep looking */ }
    }
  }
  sofficeCache = null
  return sofficeCache
}

function convertWithSoffice({ inputPath, outputPath, format, timeoutMs }) {
  const soffice = findSoffice()
  if (soffice === null) return { ok: false, converter: 'soffice', error: '未安装 LibreOffice' }
  const workDir = join(tmpdir(), `dsh-file-filling-convert-${process.pid}-${Date.now()}`)
  mkdirSync(workDir, { recursive: true })
  try {
    const target = format === 'pdf' ? 'pdf' : 'doc:MS Word 97'
    const result = spawnSync(soffice, [
      '--headless',
      '--norestore',
      '--nolockcheck',
      `--convert-to`,
      target,
      '--outdir',
      workDir,
      inputPath,
    ], {
      timeout: timeoutMs,
      windowsHide: true,
      encoding: 'utf8',
      maxBuffer: 4 * 1024 * 1024,
    })
    if (result.status !== 0) {
      return {
        ok: false,
        converter: 'soffice',
        error: String(result.stderr ?? result.stdout ?? 'LibreOffice 转换失败').trim().slice(0, 800),
      }
    }
    const produced = readdirSync(workDir).find(name => name.toLowerCase() !== '')
    if (produced === undefined) return { ok: false, converter: 'soffice', error: 'LibreOffice 没有生成文件' }
    copyFileSync(join(workDir, produced), outputPath)
    return { ok: true, converter: 'soffice' }
  } finally {
    try { rmSync(workDir, { recursive: true, force: true }) } catch { /* temp cleanup */ }
  }
}

/**
 * Convert one generated file.
 * @param {object} options
 * @param {string} options.inputPath absolute path to .docx/.xlsx
 * @param {string} options.outputPath absolute target path
 * @param {'pdf'|'doc'} options.format
 * @param {'docx'|'xlsx'} options.kind
 * @param {'auto'|'word'|'soffice'|'off'} options.converter
 * @param {number} [options.timeoutMs]
 */
export function convertDocument({ inputPath, outputPath, format, kind, converter = 'auto', timeoutMs = OFFICE_TIMEOUT_MS }) {
  if (converter === 'off') return { ok: false, converter: 'off', error: '已在设置中关闭自动转换' }
  if (!existsSync(inputPath)) return { ok: false, converter: 'none', error: '源文件不存在' }
  mkdirSync(dirname(outputPath), { recursive: true })
  const attempts = []
  const wantSoffice = converter === 'soffice' || converter === 'auto'
  const wantOffice = (converter === 'word' || converter === 'auto') && IS_WINDOWS

  if (wantOffice) {
    const result = runPowerShell(OFFICE_SCRIPT, {
      FF_KIND: kind,
      FF_IN: inputPath,
      FF_OUT: outputPath,
      FF_FORMAT: format,
    }, timeoutMs)
    if (result.ok && existsSync(outputPath) && statSync(outputPath).size > 0) {
      return { ok: true, converter: kind === 'xlsx' ? 'excel' : 'word' }
    }
    const reason = result.error !== ''
      ? result.error
      : (result.stderr !== '' ? result.stderr : `退出码 ${result.status ?? 'unknown'}`)
    attempts.push(`Microsoft Office 转换失败：${reason.slice(0, 500)}`)
    try { rmSync(outputPath, { force: true }) } catch { /* partial output */ }
    if (converter === 'word') return { ok: false, converter: 'word', error: attempts.join('；') }
  }

  if (wantSoffice && findSoffice() !== null) {
    const result = convertWithSoffice({ inputPath, outputPath, format, timeoutMs })
    if (result.ok) return result
    attempts.push(result.error ?? 'LibreOffice 转换失败')
    if (converter === 'soffice') return { ok: false, converter: 'soffice', error: attempts.join('；') }
  }

  return {
    ok: false,
    converter: 'none',
    error: attempts.length > 0
      ? attempts.join('；')
      : '未找到可用的 PDF/DOC 转换器：请安装 Microsoft Word/Excel 或 LibreOffice，或在插件设置中关闭对应格式',
  }
}

export function converterAvailability() {
  return {
    platform: process.platform,
    microsoftOffice: IS_WINDOWS,
    libreOffice: findSoffice() !== null,
  }
}

function escapeHtml(text) {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

/**
 * Word-compatible HTML used as a `.doc` fallback when no office converter is
 * available. Word opens it, but it is HTML-in-a-.doc, not Word 97 binary.
 */
export function buildHtmlDoc(model) {
  const blocks = Array.isArray(model?.blocks) ? model.blocks : []
  const body = []
  for (const block of blocks) {
    if (block === null || typeof block !== 'object') continue
    if (block.type === 'title') body.push(`<h1>${escapeHtml(block.text)}</h1>`)
    else if (block.type === 'heading') body.push(`<h${Math.min(6, Math.max(2, Number(block.level) + 1))}>${escapeHtml(block.text)}</h${Math.min(6, Math.max(2, Number(block.level) + 1))}>`)
    else if (block.type === 'p') body.push(`<p>${escapeHtml(block.text)}</p>`)
    else if (block.type === 'bullet') body.push(`<ul>${(block.items ?? []).map(item => `<li>${escapeHtml(item)}</li>`).join('')}</ul>`)
    else if (block.type === 'number') body.push(`<ol>${(block.items ?? []).map(item => `<li>${escapeHtml(item)}</li>`).join('')}</ol>`)
    else if (block.type === 'quote') body.push(`<blockquote>${escapeHtml(block.text)}</blockquote>`)
    else if (block.type === 'note') body.push(`<p class="note">${escapeHtml(block.text)}</p>`)
    else if (block.type === 'pageBreak') body.push('<br clear="all" style="page-break-before:always" />')
    else if (block.type === 'table') {
      // Accept both the authoring model ({header: string[], rows: string[][]}) and
      // the DOCX preview model ({header: boolean, rows: [[{text}]]}).
      const cellText = cell => (cell !== null && typeof cell === 'object' ? cell.text : cell)
      const matrix = Array.isArray(block.rows) ? block.rows.map(row => (Array.isArray(row) ? row.map(cellText) : [])) : []
      let head = ''
      let bodyRows = matrix
      if (Array.isArray(block.header) && block.header.length > 0) {
        head = `<thead><tr>${block.header.map(cell => `<th>${escapeHtml(cell)}</th>`).join('')}</tr></thead>`
      } else if (block.header === true && matrix.length > 0) {
        head = `<thead><tr>${matrix[0].map(cell => `<th>${escapeHtml(cell)}</th>`).join('')}</tr></thead>`
        bodyRows = matrix.slice(1)
      }
      const tableBody = bodyRows.map(row => `<tr>${row.map(cell => `<td>${escapeHtml(cell)}</td>`).join('')}</tr>`).join('')
      body.push(`<table>${head}<tbody>${tableBody}</tbody></table>`)
    }
  }
  return `<!DOCTYPE html>
<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/TR/REC-html40">
<head>
<meta charset="utf-8" />
<title>${escapeHtml(model?.title ?? '文档')}</title>
<style>
@page { size: A4; margin: 3.7cm 2.6cm 3.5cm 2.8cm; }
body { font-family: "宋体", SimSun, serif; font-size: 12pt; line-height: 1.5; }
h1 { font-family: "黑体", SimHei, sans-serif; font-size: 22pt; text-align: center; }
h2, h3, h4 { font-family: "黑体", SimHei, sans-serif; }
p { text-indent: 2em; margin: 0 0 6pt; }
table { border-collapse: collapse; width: 100%; margin: 6pt 0; }
th, td { border: 1pt solid #000; padding: 4pt 6pt; font-size: 10.5pt; }
th { background: #e8e8e8; font-weight: bold; text-align: center; }
blockquote { margin: 6pt 2em; color: #333; }
.note { color: #555; font-size: 10.5pt; }
</style>
</head>
<body>
${body.join('\n')}
</body>
</html>`
}

export function writeHtmlDoc(model, outputPath) {
  mkdirSync(dirname(outputPath), { recursive: true })
  writeFileSync(outputPath, buildHtmlDoc(model), 'utf8')
  return outputPath
}
