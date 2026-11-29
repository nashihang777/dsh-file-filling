/**
 * ocr.js — local, offline OCR for images and scanned PDFs.
 *
 * The file-filling plugin needs to read a *photographed* or *scanned* template.
 * Scanned pages have no text layer, so `pdf-text.js` alone is not enough. This
 * module adds text recognition that runs entirely on this machine, with no
 * network access, no native binaries and no npm packages:
 *
 *   - Images  → Windows.Media.Ocr (the OCR engine bundled with Windows 10/11).
 *   - PDFs    → the embedded text layer when there is one (delegated to
 *               `pdf-text.js`); otherwise the pages are rasterized with
 *               Windows.Data.Pdf and each rendered page goes through the same
 *               image OCR path.
 *
 * WinRT APIs are not reachable from plain Node, so the recognition happens in a
 * short-lived `powershell.exe` process (Windows PowerShell 5.1, which can load
 * WinRT types with the `ContentType=WindowsRuntime` type accelerators). The
 * child process receives its input through environment variables, prints one
 * compact JSON object on stdout and is always awaited synchronously, which is
 * simple and leaks nothing on failure.
 *
 * Conventions
 * -----------
 *   - Nothing here throws for bad *data*: unreadable images, damaged PDFs, a
 *     missing Windows OCR language pack and non-Windows hosts all come back as
 *     an empty result with a human readable `warning`.
 *   - Only programmer errors (a non-buffer argument) throw.
 *   - `engine` names the code path that produced the text: `windows-ocr` or
 *     `pdf-text-layer`.
 *
 * Known limitations (intentional, documented rather than rediscovered):
 *   - Windows only. On other platforms `ocrAvailability()` reports why.
 *   - Recognition quality and the available languages come from the Windows
 *     language packs; only installed OCR languages can be used.
 *   - Windows OCR works best on upright, reasonably sharp, ~40..10000 px
 *     images. Rotation is honoured only through EXIF orientation, not by
 *     guessing the page angle.
 *   - Multi-column pages are read line by line in the order the engine returns
 *     them, which is usually top-to-bottom but may interleave columns.
 *   - A PDF page is recognized as a whole page image unless it has a text
 *     layer; per-page results are capped (see `maxPages`).
 */

import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { extractPdfText } from './pdf-text.js';

/* -------------------------------------------------------------------------- */
/* Public constants                                                           */
/* -------------------------------------------------------------------------- */

/** Identifier reported in `engine` for results produced by Windows OCR. */
export const OCR_ENGINE = 'windows-ocr';
/** Identifier reported in `engine` for results read from a PDF text layer. */
export const PDF_TEXT_LAYER_ENGINE = 'pdf-text-layer';

/** Languages we ask for first, most important first (Chinese matters most). */
export const PREFERRED_OCR_LANGUAGES = Object.freeze(['zh-Hans-CN', 'zh-Hant-TW', 'zh-Hant', 'zh-Hans', 'en-US']);

/** Default subprocess budget for one image. */
export const DEFAULT_OCR_TIMEOUT_MS = 120_000;
/** Default subprocess budget for a PDF (rendering + several pages of OCR). */
export const DEFAULT_PDF_TIMEOUT_MS = 300_000;
/** Pages rendered and recognized by default. */
export const DEFAULT_PDF_MAX_PAGES = 5;
/** Rasterization scale (1 = 72 dpi of the PDF, 2 = 144 dpi, ...). */
export const DEFAULT_PDF_RENDER_SCALE = 2;
/** Below this average characters/page a PDF counts as "scanned" and gets OCR. */
export const TEXT_LAYER_MIN_CHARS_PER_PAGE = 40;
/** Hard cap for the number of pages we are willing to rasterize. */
export const MAX_PDF_OCR_PAGES = 50;

export const OCR_WARNINGS = Object.freeze({
  NOT_WINDOWS: '本机不是 Windows，无法使用本地 OCR 识别图片文字',
  NO_POWER_SHELL: '未找到 powershell.exe，无法调用 Windows OCR 引擎',
  NO_LANGUAGE: 'Windows OCR 引擎未安装任何识别语言',
  ENGINE_FAILED: 'Windows OCR 引擎调用失败',
  EMPTY_RESULT: '未在该图片中识别到文字',
  PDF_UNREADABLE: '无法读取该 PDF 文件（文件可能已损坏）',
  PDF_RENDER_FAILED: 'Windows PDF 渲染失败，未能识别页面内容',
  NO_IMAGE_PAGES: '该 PDF 中没有可渲染的页面',
});

const POWERSHELL = 'powershell.exe';
/** Flags shared by every child process invocation. */
const POWERSHELL_FLAGS = ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command'];

const IMAGE_EXTENSIONS = new Set(['.png', '.jpg', '.jpeg', '.jpe', '.jfif', '.bmp', '.dib', '.gif', '.tif', '.tiff', '.webp', '.ico', '.avif']);
const PDF_EXTENSIONS = new Set(['.pdf']);

/** Upper bound for the JSON we accept back from PowerShell. */
const MAX_STDOUT_BYTES = 16 * 1024 * 1024;
/** Cache window for `ocrAvailability()`, which costs one child process. */
const AVAILABILITY_TTL_MS = 60_000;

/* -------------------------------------------------------------------------- */
/* PowerShell / WinRT bridge                                                  */
/* -------------------------------------------------------------------------- */

/**
 * The PowerShell program that performs the recognition.
 *
 * It is deliberately ASCII-only and uses single quotes exclusively, because it
 * is passed as one `-Command` argument: double quotes would have to survive
 * Node's argv escaping and PowerShell's own command-line parsing. Everything
 * that varies per call (paths, language list, page options) arrives through
 * `DSH_OCR_*` environment variables for the same reason.
 *
 * The WinRT asynchronous calls are awaited through the classic
 * `System.WindowsRuntimeSystemExtensions.AsTask` helper; note the escaped
 * backtick before the `1` in `IAsyncOperation`1` (a PowerShell literal, escaped
 * here for the JavaScript template literal).
 */
const WINRT_OCR_SCRIPT = `$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false)
$ProgressPreference = 'SilentlyContinue'

function Write-Json($value) {
  [Console]::Out.Write(($value | ConvertTo-Json -Compress -Depth 8))
  [Console]::Out.Flush()
}
function Fail([string]$code, [string]$message) {
  Write-Json @{ ok = $false; code = $code; error = [string]$message }
  exit 0
}

# Flatten a .NET exception chain (AggregateException from Task.Wait hides the
# interesting WinRT error) into one readable string.
function Format-Error($exception) {
  $parts = @()
  $queue = New-Object System.Collections.Queue
  $queue.Enqueue($exception)
  $guard = 0
  while ($queue.Count -gt 0 -and $guard -lt 8) {
    $guard++
    $current = $queue.Dequeue()
    if ($current -is [System.AggregateException]) {
      foreach ($inner in $current.InnerExceptions) { $queue.Enqueue($inner) }
      continue
    }
    # PowerShell wraps failed .NET calls; the wrapper text is noise, its inner
    # exception carries the real WinRT HRESULT message.
    if ($current -is [System.Management.Automation.MethodInvocationException] -and $null -ne $current.InnerException) {
      $queue.Enqueue($current.InnerException)
      continue
    }
    $message = ([string]$current.Message).Trim()
    if ($message.Length -gt 0 -and ($parts -notcontains $message)) { $parts += $message }
    if ($null -ne $current.InnerException) { $queue.Enqueue($current.InnerException) }
  }
  if ($parts.Count -eq 0) { return 'unknown error' }
  return ($parts -join ' / ')
}

try {
  Add-Type -AssemblyName System.Runtime.WindowsRuntime

  $asTaskMethods = [System.WindowsRuntimeSystemExtensions].GetMethods()
  $asTaskOperation = ($asTaskMethods | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation\`1' })[0]
  $asTaskAction = ($asTaskMethods | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncAction' })[0]
  if ($null -eq $asTaskOperation) { Fail 'init' 'AsTask helper for IAsyncOperation was not found' }
  if ($null -eq $asTaskAction) { Fail 'init' 'AsTask helper for IAsyncAction was not found' }

  function Await($operation, $resultType) {
    $method = $asTaskOperation.MakeGenericMethod($resultType)
    $task = $method.Invoke($null, @($operation))
    [void]$task.Wait(-1)
    return $task.Result
  }
  function Await-Action($action) {
    $task = $asTaskAction.Invoke($null, @($action))
    [void]$task.Wait(-1)
  }

  try {
    [void][Windows.Media.Ocr.OcrEngine, Windows.Media.Ocr, ContentType=WindowsRuntime]
    [void][Windows.Globalization.Language, Windows.Globalization, ContentType=WindowsRuntime]
    [void][Windows.Storage.StorageFile, Windows.Storage, ContentType=WindowsRuntime]
    [void][Windows.Storage.FileAccessMode, Windows.Storage, ContentType=WindowsRuntime]
    [void][Windows.Storage.Streams.IRandomAccessStream, Windows.Storage.Streams, ContentType=WindowsRuntime]
    [void][Windows.Storage.Streams.InMemoryRandomAccessStream, Windows.Storage.Streams, ContentType=WindowsRuntime]
    [void][Windows.Graphics.Imaging.BitmapDecoder, Windows.Graphics.Imaging, ContentType=WindowsRuntime]
    [void][Windows.Graphics.Imaging.SoftwareBitmap, Windows.Graphics.Imaging, ContentType=WindowsRuntime]
    [void][Windows.Graphics.Imaging.BitmapTransform, Windows.Graphics.Imaging, ContentType=WindowsRuntime]
    [void][Windows.Graphics.Imaging.BitmapPixelFormat, Windows.Graphics.Imaging, ContentType=WindowsRuntime]
    [void][Windows.Graphics.Imaging.BitmapAlphaMode, Windows.Graphics.Imaging, ContentType=WindowsRuntime]
    [void][Windows.Graphics.Imaging.ExifOrientationMode, Windows.Graphics.Imaging, ContentType=WindowsRuntime]
    [void][Windows.Graphics.Imaging.ColorManagementMode, Windows.Graphics.Imaging, ContentType=WindowsRuntime]
    [void][Windows.Data.Pdf.PdfDocument, Windows.Data.Pdf, ContentType=WindowsRuntime]
    [void][Windows.Data.Pdf.PdfPageRenderOptions, Windows.Data.Pdf, ContentType=WindowsRuntime]
  } catch {
    Fail 'init' ('Windows Runtime OCR types are not available: ' + (Format-Error $_.Exception))
  }

  if ($env:DSH_OCR_MODE -eq 'probe') {
    $languages = @()
    foreach ($language in [Windows.Media.Ocr.OcrEngine]::AvailableRecognizerLanguages) {
      $languages += [string]$language.LanguageTag
    }
    $maxDimension = 0
    try { $maxDimension = [int][Windows.Media.Ocr.OcrEngine]::MaxImageDimension } catch { $maxDimension = 0 }
    Write-Json @{
      ok = $true
      engine = 'Windows.Media.Ocr'
      languages = $languages
      maxImageDimension = $maxDimension
      powershell = $PSVersionTable.PSVersion.ToString()
      os = [System.Environment]::OSVersion.VersionString
    }
    exit 0
  }

  # Candidate recognizer languages, most wanted first. 'profile' means
  # "whatever the user profile asks for" (TryCreateFromUserProfileLanguages).
  $installedLanguages = @()
  foreach ($language in [Windows.Media.Ocr.OcrEngine]::AvailableRecognizerLanguages) {
    $installedLanguages += [string]$language.LanguageTag
  }

  $candidateTags = New-Object System.Collections.ArrayList
  function Add-CandidateTag([string]$tag) {
    $tag = ([string]$tag).Trim()
    if ($tag.Length -eq 0) { return }
    if ($candidateTags -contains $tag) { return }
    [void]$candidateTags.Add($tag)
  }
  foreach ($tag in ([string]$env:DSH_OCR_LANGS).Split(',')) { Add-CandidateTag $tag }
  foreach ($tag in @('zh-Hans-CN', 'zh-Hant-TW', 'zh-Hant', 'zh-Hans', 'en-US')) {
    if ($installedLanguages -contains $tag) { Add-CandidateTag $tag }
  }
  Add-CandidateTag 'profile'
  foreach ($tag in @('zh-Hans-CN', 'zh-Hant-TW', 'en-US')) { Add-CandidateTag $tag }

  $engines = New-Object System.Collections.ArrayList
  foreach ($tag in $candidateTags) {
    $engine = $null
    if ($tag -eq 'profile') {
      try { $engine = [Windows.Media.Ocr.OcrEngine]::TryCreateFromUserProfileLanguages() } catch { $engine = $null }
    } else {
      try {
        $language = New-Object Windows.Globalization.Language($tag)
        $engine = [Windows.Media.Ocr.OcrEngine]::TryCreateFromLanguage($language)
      } catch { $engine = $null }
    }
    if ($null -ne $engine) { [void]$engines.Add($engine) }
  }
  if ($engines.Count -eq 0) { Fail 'language' 'Windows OCR has no recognizer language installed' }

  # Decode a WinRT image stream into a software bitmap, converting to BGRA8
  # (what the OCR engine expects), honouring EXIF rotation and downscaling
  # anything larger than OcrEngine.MaxImageDimension.
  function Decode-Stream($stream) {
    $decoder = Await ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($stream)) ([Windows.Graphics.Imaging.BitmapDecoder])
    $transform = New-Object Windows.Graphics.Imaging.BitmapTransform
    $maxDimension = 0
    try { $maxDimension = [int][Windows.Media.Ocr.OcrEngine]::MaxImageDimension } catch { $maxDimension = 0 }
    if ($maxDimension -gt 0) {
      $longest = [Math]::Max([int]$decoder.PixelWidth, [int]$decoder.PixelHeight)
      if ($longest -gt $maxDimension) {
        $factor = [double]$maxDimension / [double]$longest
        $transform.ScaledWidth = [uint32][Math]::Max(1, [Math]::Floor([double]$decoder.PixelWidth * $factor))
        $transform.ScaledHeight = [uint32][Math]::Max(1, [Math]::Floor([double]$decoder.PixelHeight * $factor))
      }
    }
    try {
      return Await ($decoder.GetSoftwareBitmapAsync([Windows.Graphics.Imaging.BitmapPixelFormat]::Bgra8, [Windows.Graphics.Imaging.BitmapAlphaMode]::Premultiplied, $transform, [Windows.Graphics.Imaging.ExifOrientationMode]::RespectExifOrientation, [Windows.Graphics.Imaging.ColorManagementMode]::DoNotColorManage)) ([Windows.Graphics.Imaging.SoftwareBitmap])
    } catch {
      return Await ($decoder.GetSoftwareBitmapAsync()) ([Windows.Graphics.Imaging.SoftwareBitmap])
    }
  }

  function Read-ImageBitmap([string]$filePath) {
    $file = Await ([Windows.Storage.StorageFile]::GetFileFromPathAsync($filePath)) ([Windows.Storage.StorageFile])
    $stream = Await ($file.OpenAsync([Windows.Storage.FileAccessMode]::Read)) ([Windows.Storage.Streams.IRandomAccessStream])
    return Decode-Stream $stream
  }

  # Recognize one bitmap, trying each candidate engine until one returns text.
  # The first engine that created successfully is remembered as a fallback so a
  # genuinely blank page still reports the engine that was used.
  function Ocr-Bitmap($bitmap) {
    $fallback = $null
    foreach ($engine in $engines) {
      $result = $null
      try {
        $result = Await ($engine.RecognizeAsync($bitmap)) ([Windows.Media.Ocr.OcrResult])
      } catch {
        $result = $null
      }
      if ($null -eq $result) { continue }
      $lines = @()
      if ($null -ne $result.Lines) {
        foreach ($line in $result.Lines) { $lines += [string]$line.Text }
      }
      if ($null -eq $fallback) { $fallback = @{ engine = $engine; lines = $lines } }
      if ((($lines -join '')).Trim().Length -gt 0) {
        return @{ engine = $engine; lines = $lines }
      }
    }
    return $fallback
  }

  if ($env:DSH_OCR_MODE -eq 'pdf') {
    $scale = 2.0
    try { $scale = [double]$env:DSH_OCR_SCALE } catch { $scale = 2.0 }
    if ($scale -lt 1) { $scale = 1 }
    if ($scale -gt 4) { $scale = 4 }
    $maxPages = 5
    try { $maxPages = [int]$env:DSH_OCR_MAX_PAGES } catch { $maxPages = 5 }
    if ($maxPages -lt 1) { $maxPages = 1 }

    $file = Await ([Windows.Storage.StorageFile]::GetFileFromPathAsync($env:DSH_OCR_FILE)) ([Windows.Storage.StorageFile])
    $document = $null
    try {
      $document = Await ([Windows.Data.Pdf.PdfDocument]::LoadFromFileAsync($file)) ([Windows.Data.Pdf.PdfDocument])
    } catch {
      Fail 'render' (Format-Error $_.Exception)
    }
    $pageCount = [int]$document.PageCount
    $limit = [Math]::Min($maxPages, $pageCount)
    $maxDimension = 0
    try { $maxDimension = [int][Windows.Media.Ocr.OcrEngine]::MaxImageDimension } catch { $maxDimension = 0 }

    $pages = @()
    for ($index = 0; $index -lt $limit; $index++) {
      $page = $document.GetPage($index)
      try {
        $pageWidth = [double]$page.Size.Width
        $pageHeight = [double]$page.Size.Height
        $targetWidth = [Math]::Round($pageWidth * $scale)
        if ($targetWidth -lt 1) { $targetWidth = 1 }
        if ($maxDimension -gt 0 -and $pageWidth -gt 0) {
          $targetHeight = $targetWidth * ($pageHeight / $pageWidth)
          if ($targetWidth -gt $maxDimension) { $targetWidth = $maxDimension }
          if ($targetHeight -gt $maxDimension) { $targetWidth = [Math]::Floor($maxDimension * ($pageWidth / $pageHeight)) }
        }

        $stream = New-Object Windows.Storage.Streams.InMemoryRandomAccessStream
        $renderOptions = New-Object Windows.Data.Pdf.PdfPageRenderOptions
        $renderOptions.DestinationWidth = [uint32]$targetWidth
        Await-Action ($page.RenderToStreamAsync($stream, $renderOptions))
        $stream.Seek(0)

        $bitmap = Decode-Stream $stream
        $recognition = Ocr-Bitmap $bitmap
        $lines = @()
        $language = ''
        if ($null -ne $recognition) {
          $lines = @($recognition.lines)
          $language = [string]$recognition.engine.RecognizerLanguage.LanguageTag
        }
        $pages += @{
          index = $index
          width = [int]$bitmap.PixelWidth
          height = [int]$bitmap.PixelHeight
          language = $language
          lines = $lines
        }
        $bitmap.Dispose()
        $stream.Dispose()
      } catch {
        $pages += @{ index = $index; width = 0; height = 0; language = ''; lines = @(); error = (Format-Error $_.Exception) }
      } finally {
        $page.Dispose()
      }
    }

    Write-Json @{
      ok = $true
      mode = 'pdf'
      engine = 'Windows.Media.Ocr'
      pageCount = $pageCount
      pages = $pages
    }
    exit 0
  }

  $bitmap = $null
  try {
    $bitmap = Read-ImageBitmap $env:DSH_OCR_FILE
  } catch {
    Fail 'decode' (Format-Error $_.Exception)
  }
  $recognition = Ocr-Bitmap $bitmap
  if ($null -eq $recognition) { Fail 'engine' 'Windows OCR did not return a result for this image' }
  Write-Json @{
    ok = $true
    mode = 'image'
    engine = 'Windows.Media.Ocr'
    language = [string]$recognition.engine.RecognizerLanguage.LanguageTag
    width = [int]$bitmap.PixelWidth
    height = [int]$bitmap.PixelHeight
    lines = @($recognition.lines)
  }
  $bitmap.Dispose()
  exit 0
} catch {
  Fail 'engine' (Format-Error $_.Exception)
}
`;

/**
 * Run the WinRT OCR script once.
 *
 * @param {'probe'|'image'|'pdf'} mode
 * @param {object} [options]
 * @param {string} [options.file] Absolute path of the image/PDF to read.
 * @param {string[]} [options.languages] Preferred language tags.
 * @param {number} [options.maxPages] PDF page cap.
 * @param {number} [options.renderScale] PDF rasterization scale.
 * @param {number} [options.timeoutMs] Subprocess budget.
 * @returns {{ ok: true, data: any } | { ok: false, error: string, code?: string }}
 *   `code` classifies the failure (`decode`, `render`, `language`, `init`,
 *   `exit`, `no-output`, `timeout`, `powershell-missing`, `spawn`) so callers
 *   can phrase a useful warning. Never throws.
 */
function runOcrScript(mode, options = {}) {
  const timeoutMs = clampInt(options.timeoutMs, 1_000, 900_000, DEFAULT_OCR_TIMEOUT_MS);

  const env = { ...process.env };
  env.DSH_OCR_MODE = mode;
  if (options.file) env.DSH_OCR_FILE = String(options.file);
  if (Array.isArray(options.languages) && options.languages.length > 0) {
    env.DSH_OCR_LANGS = options.languages.join(',');
  }
  if (Number.isFinite(options.maxPages)) env.DSH_OCR_MAX_PAGES = String(Math.trunc(options.maxPages));
  if (Number.isFinite(options.renderScale)) env.DSH_OCR_SCALE = String(options.renderScale);

  const child = spawnSync(POWERSHELL, [...POWERSHELL_FLAGS, WINRT_OCR_SCRIPT], {
    windowsHide: true,
    encoding: 'utf8',
    timeout: timeoutMs,
    maxBuffer: MAX_STDOUT_BYTES,
    env,
  });

  if (child.error) {
    const code = child.error.code ? String(child.error.code) : '';
    const message = child.error.message || String(child.error);
    if (code === 'ENOENT') return { ok: false, code: 'powershell-missing', error: OCR_WARNINGS.NO_POWER_SHELL };
    if (code === 'ETIMEDOUT') {
      return { ok: false, code: 'timeout', error: `Windows OCR 超过 ${timeoutMs} ms 仍未返回（图片过大或系统繁忙）` };
    }
    return { ok: false, code: 'spawn', error: message };
  }

  const stdout = typeof child.stdout === 'string' ? child.stdout : '';
  const stderr = typeof child.stderr === 'string' ? child.stderr : '';
  const payload = parseJsonPayload(stdout);

  if (child.status !== 0) {
    const detail = summarizeText(stderr) || summarizeText(stdout) || `退出码 ${child.status}`;
    return { ok: false, code: 'exit', error: detail };
  }
  if (!payload) {
    const detail = summarizeText(stderr) || summarizeText(stdout) || '未返回任何结果';
    return { ok: false, code: 'no-output', error: detail };
  }
  if (payload.ok !== true) {
    return {
      ok: false,
      code: payload.code ? String(payload.code) : '',
      error: payload.error ? String(payload.error) : 'unknown error',
    };
  }
  return { ok: true, data: payload };
}

/**
 * Turn a script failure into a user-facing Chinese warning.
 * @param {{ error?: string, code?: string }} run Failed run result.
 * @param {string} fallbackPrefix Prefix for unexpected causes.
 * @returns {string}
 */
function describeFailure(run, fallbackPrefix) {
  const detail = run && run.error ? run.error : 'unknown error';
  switch (run && run.code) {
    case 'decode':
      return `无法识别该图片：不是受支持的图片格式，或文件已损坏（${friendlyCodecDetail(detail)}）`;
    case 'language':
      return `${OCR_WARNINGS.NO_LANGUAGE}（${detail}）`;
    case 'init':
      return `Windows OCR 引擎不可用（${detail}）`;
    case 'render':
      return `${OCR_WARNINGS.PDF_RENDER_FAILED}：${friendlyPdfDetail(detail)}`;
    case 'powershell-missing':
    case 'timeout':
      return detail;
    default:
      return `${fallbackPrefix}（${detail}）`;
  }
}

/** Best-effort translation of the most common image decoder HRESULTs. */
function friendlyCodecDetail(detail) {
  // WINCODEC_ERR_COMPONENTNOTFOUND / WINCODEC_ERR_UNSUPPORTEDPIXELFORMAT
  if (/0x88982F50|0x88982F6C|0x88982F61/i.test(detail)) return '系统图片解码器无法识别该文件格式';
  return detail;
}

/** Best-effort translation of the most common PDF renderer HRESULTs. */
function friendlyPdfDetail(detail) {
  // PDF_E_* family reported by Windows.Data.Pdf for unreadable documents.
  if (/0x80048018|0x80048019|0x8004801A/i.test(detail)) return '文件内容不是有效的 PDF，或文件已损坏';
  return detail;
}

/** Find and parse the last JSON object on stdout (defensive against noise). */
function parseJsonPayload(stdout) {
  const text = String(stdout || '').trim();
  if (!text) return null;
  const whole = tryParseJson(text);
  if (whole) return whole;
  const lines = text.split(/\r?\n/);
  for (let i = lines.length - 1; i >= 0; i--) {
    const line = lines[i].trim();
    if (line.startsWith('{') && line.endsWith('}')) {
      const parsed = tryParseJson(line);
      if (parsed) return parsed;
    }
  }
  // Some hosts wrap child output in a CLIXML envelope; the JSON is still there.
  const match = /\{.*\}/s.exec(text);
  return match ? tryParseJson(match[0]) : null;
}

function tryParseJson(text) {
  try {
    const value = JSON.parse(text);
    return value && typeof value === 'object' ? value : null;
  } catch {
    return null;
  }
}

/** Compact a child-process message for a user-facing warning. */
function summarizeText(value) {
  const text = String(value || '')
    .replace(/\u001b\[[0-9;]*m/g, '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .slice(0, 3)
    .join(' ');
  return text.length > 400 ? `${text.slice(0, 400)}…` : text;
}

/* -------------------------------------------------------------------------- */
/* Public API — engine availability                                           */
/* -------------------------------------------------------------------------- */

/** @type {{ expires: number, value: any } | null} */
let availabilityCache = null;

/**
 * Report whether local OCR can run on this machine.
 *
 * Costs one PowerShell process (≈0.4 s) the first time and is then cached for
 * a minute. Never throws.
 *
 * @param {object} [options]
 * @param {boolean} [options.refresh=false] Ignore the cache.
 * @returns {{ available: boolean, engine: string, reason?: string, languages?: string[], detail?: object }}
 */
export function ocrAvailability(options = {}) {
  const opts = options && typeof options === 'object' ? options : {};
  const now = Date.now();
  if (!opts.refresh && availabilityCache && availabilityCache.expires > now) {
    return cloneAvailability(availabilityCache.value);
  }

  const value = probeAvailability();
  availabilityCache = { expires: now + AVAILABILITY_TTL_MS, value };
  return cloneAvailability(value);
}

/** @returns {{ available: boolean, engine: string, reason?: string, languages?: string[], detail?: object }} */
function probeAvailability() {
  if (process.platform !== 'win32') {
    return { available: false, engine: OCR_ENGINE, reason: OCR_WARNINGS.NOT_WINDOWS };
  }

  const probe = runOcrScript('probe', { timeoutMs: 60_000 });
  if (!probe.ok) {
    return { available: false, engine: OCR_ENGINE, reason: describeFailure(probe, OCR_WARNINGS.ENGINE_FAILED) };
  }

  const data = probe.data || {};
  const languages = toArray(data.languages)
    .map((tag) => String(tag || '').trim())
    .filter(Boolean);

  if (languages.length === 0) {
    return {
      available: false,
      engine: OCR_ENGINE,
      reason: OCR_WARNINGS.NO_LANGUAGE,
      languages: [],
      detail: { winrt: 'Windows.Media.Ocr', powershell: data.powershell || '' },
    };
  }

  return {
    available: true,
    engine: OCR_ENGINE,
    languages,
    detail: {
      winrt: 'Windows.Media.Ocr',
      powershell: String(data.powershell || ''),
      maxImageDimension: Number(data.maxImageDimension) || 0,
      os: String(data.os || ''),
      preferred: PREFERRED_OCR_LANGUAGES.filter((tag) => languages.includes(tag)),
    },
  };
}

function cloneAvailability(value) {
  return {
    ...value,
    languages: value.languages ? [...value.languages] : undefined,
    detail: value.detail ? { ...value.detail } : undefined,
  };
}

/* -------------------------------------------------------------------------- */
/* Public API — image OCR                                                     */
/* -------------------------------------------------------------------------- */

/**
 * Recognize text in one image buffer.
 *
 * @param {Buffer|Uint8Array} buffer Image bytes (PNG/JPEG/BMP/TIFF/WebP/GIF).
 *   The file extension is irrelevant: the format is sniffed from magic bytes.
 * @param {object} [options]
 * @param {number} [options.timeoutMs=120000] Subprocess budget.
 * @param {string[]} [options.languages] Preferred OCR language tags.
 * @returns {Promise<{ text: string, lines: string[], width?: number, height?: number, engine: string, warning?: string, recognizerLanguage?: string }>}
 *   `text` is the lines joined with `\n`; spacing artifacts between CJK
 *   characters are removed. Never rejects for bad data.
 * @throws {TypeError} When `buffer` is not a Buffer/Uint8Array.
 */
export async function ocrImage(buffer, options = {}) {
  const bytes = requireBuffer(buffer, 'ocrImage(buffer)');
  const opts = options && typeof options === 'object' ? options : {};
  const timeoutMs = clampInt(opts.timeoutMs, 1_000, 900_000, DEFAULT_OCR_TIMEOUT_MS);

  if (process.platform !== 'win32') {
    return { text: '', lines: [], engine: OCR_ENGINE, warning: OCR_WARNINGS.NOT_WINDOWS };
  }

  const workspace = createTempWorkspace();
  try {
    const target = path.join(workspace.dir, `image${sniffImageExtension(bytes)}`);
    await fs.promises.writeFile(target, bytes);

    const run = runOcrScript('image', {
      file: target,
      languages: normalizeLanguages(opts.languages),
      timeoutMs,
    });
    if (!run.ok) {
      return { text: '', lines: [], engine: OCR_ENGINE, warning: describeFailure(run, OCR_WARNINGS.ENGINE_FAILED) };
    }

    const data = run.data || {};
    const lines = normalizeLines(data.lines);
    const result = {
      text: lines.join('\n'),
      lines,
      width: toPositiveInt(data.width),
      height: toPositiveInt(data.height),
      engine: OCR_ENGINE,
    };
    if (data.language) result.recognizerLanguage = String(data.language);
    if (lines.length === 0) result.warning = OCR_WARNINGS.EMPTY_RESULT;
    return result;
  } catch (error) {
    return {
      text: '',
      lines: [],
      engine: OCR_ENGINE,
      warning: `${OCR_WARNINGS.ENGINE_FAILED}：${errorMessage(error)}`,
    };
  } finally {
    workspace.dispose();
  }
}

/* -------------------------------------------------------------------------- */
/* Public API — PDF OCR                                                       */
/* -------------------------------------------------------------------------- */

/**
 * Recognize text in a PDF, preferring its text layer and falling back to OCR of
 * rendered pages for scanned documents.
 *
 * @param {Buffer|Uint8Array} buffer PDF bytes.
 * @param {object} [options]
 * @param {number} [options.maxPages=5] Pages to rasterize and recognize (1..50).
 *   Ignored when the PDF has a usable text layer, which is returned whole.
 * @param {number} [options.renderScale=2] Rasterization scale (clamped 1..4).
 * @param {number} [options.timeoutMs=300000] Subprocess budget.
 * @param {string[]} [options.languages] Preferred OCR language tags.
 * @param {number} [options.minCharsPerPage=40] Text-layer density that counts
 *   as "already has a usable text layer".
 * @returns {Promise<{ text: string, pages: { index: number, text: string }[], pageCount: number, engine: string, warning?: string }>}
 *   `pages` holds per-page text when the pages were recognized individually.
 *   For the text-layer path the extractor does not expose page boundaries, so
 *   only single-page documents get a `pages` entry. Never rejects for bad data.
 * @throws {TypeError} When `buffer` is not a Buffer/Uint8Array.
 */
export async function ocrPdf(buffer, options = {}) {
  const bytes = requireBuffer(buffer, 'ocrPdf(buffer)');
  const opts = options && typeof options === 'object' ? options : {};
  const maxPages = clampInt(opts.maxPages, 1, MAX_PDF_OCR_PAGES, DEFAULT_PDF_MAX_PAGES);
  const renderScale = clampNumber(opts.renderScale, 1, 4, DEFAULT_PDF_RENDER_SCALE);
  const timeoutMs = clampInt(opts.timeoutMs, 5_000, 900_000, DEFAULT_PDF_TIMEOUT_MS);
  const minCharsPerPage = clampInt(opts.minCharsPerPage, 1, 100_000, TEXT_LAYER_MIN_CHARS_PER_PAGE);
  const languages = normalizeLanguages(opts.languages);

  const empty = (warning) => ({ text: '', pages: [], pageCount: 0, engine: OCR_ENGINE, warning });

  if (!looksLikePdf(bytes)) return empty(OCR_WARNINGS.PDF_UNREADABLE);

  // 1. Prefer the real text layer: a digital PDF needs no OCR at all.
  let layer = null;
  try {
    layer = extractPdfText(bytes);
  } catch {
    layer = null;
  }
  if (layer && typeof layer.text === 'string') {
    const pageCount = Math.max(1, Number(layer.pages) || 0);
    const nonWhitespace = layer.text.replace(/\s+/g, '').length;
    if (nonWhitespace >= minCharsPerPage * pageCount) {
      const result = {
        text: layer.text,
        pages: pageCount === 1 ? [{ index: 0, text: layer.text }] : [],
        pageCount,
        engine: PDF_TEXT_LAYER_ENGINE,
      };
      if (layer.warning) result.warning = layer.warning;
      else if (layer.truncated) result.warning = '该 PDF 页数较多，仅提取了前面部分页面的文本';
      return result;
    }
  }

  if (process.platform !== 'win32') return empty(OCR_WARNINGS.NOT_WINDOWS);

  // 2. No usable text layer: rasterize pages and recognize them.
  const workspace = createTempWorkspace();
  try {
    const target = path.join(workspace.dir, 'document.pdf');
    await fs.promises.writeFile(target, bytes);

    const run = runOcrScript('pdf', {
      file: target,
      languages,
      maxPages,
      renderScale,
      timeoutMs,
    });
    if (!run.ok) {
      return empty(describeFailure(run, OCR_WARNINGS.PDF_RENDER_FAILED));
    }

    const data = run.data || {};
    const rawPages = toArray(data.pages);
    const pageCount = Math.max(rawPages.length, Number(data.pageCount) || 0);
    if (rawPages.length === 0) return empty(OCR_WARNINGS.NO_IMAGE_PAGES);

    const pages = [];
    const warnings = [];
    let failedPages = 0;
    let firstPageError = '';
    for (const rawPage of rawPages) {
      const index = Number.isFinite(Number(rawPage && rawPage.index)) ? Number(rawPage.index) : pages.length;
      const lines = normalizeLines(rawPage && rawPage.lines);
      if (rawPage && rawPage.error) {
        failedPages++;
        if (!firstPageError) firstPageError = String(rawPage.error);
      }
      pages.push({ index, text: lines.join('\n') });
    }

    const text = pages
      .map((page) => page.text)
      .filter(Boolean)
      .join('\n\n');

    const result = { text, pages, pageCount, engine: OCR_ENGINE };
    if (text) {
      const emptyPages = pages.filter((page) => !page.text).length;
      if (pages.length < pageCount) warnings.push(`仅识别了前 ${pages.length} 页（共 ${pageCount} 页），其余页面未处理`);
      if (failedPages > 0) {
        warnings.push(`${failedPages} 页渲染失败，未识别${firstPageError ? `（${firstPageError}）` : ''}`);
      } else if (emptyPages > 0) warnings.push(`${emptyPages} 页未识别出文字`);
    } else {
      warnings.push(OCR_WARNINGS.EMPTY_RESULT);
    }
    if (warnings.length > 0) result.warning = warnings.join('；');
    return result;
  } catch (error) {
    return empty(`${OCR_WARNINGS.PDF_RENDER_FAILED}：${errorMessage(error)}`);
  } finally {
    workspace.dispose();
  }
}

/* -------------------------------------------------------------------------- */
/* Public API — small helpers                                                 */
/* -------------------------------------------------------------------------- */

/**
 * @param {string} name File name or path.
 * @returns {boolean} True for a known image extension (case-insensitive).
 */
export function isImageFile(name) {
  return IMAGE_EXTENSIONS.has(extensionOf(name));
}

/**
 * @param {string} name File name or path.
 * @returns {boolean} True for `.pdf` (case-insensitive).
 */
export function isPdfFile(name) {
  return PDF_EXTENSIONS.has(extensionOf(name));
}

/* -------------------------------------------------------------------------- */
/* Internals — input handling                                                 */
/* -------------------------------------------------------------------------- */

function requireBuffer(value, label) {
  if (Buffer.isBuffer(value)) return value;
  if (value instanceof Uint8Array) {
    return Buffer.from(value.buffer, value.byteOffset, value.byteLength);
  }
  if (value instanceof ArrayBuffer) return Buffer.from(value);
  throw new TypeError(`${label}: expected a Buffer or Uint8Array, got ${typeof value}`);
}

function extensionOf(name) {
  if (typeof name !== 'string') return '';
  return path.extname(name.trim()).toLowerCase();
}

function normalizeLanguages(value) {
  if (!Array.isArray(value)) return [];
  return value
    .map((tag) => String(tag || '').trim())
    .filter((tag) => tag.length > 0)
    .slice(0, 8);
}

/* -------------------------------------------------------------------------- */
/* Internals — temp workspace                                                 */
/* -------------------------------------------------------------------------- */

/**
 * Create a private temp directory for one recognition run.
 * @returns {{ dir: string, dispose: () => void }}
 */
function createTempWorkspace() {
  // mkdtemp adds six random characters, so concurrent runs never collide.
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `dsh-file-filling-ocr-${process.pid}-`));
  let disposed = false;
  return {
    dir,
    dispose() {
      if (disposed) return;
      disposed = true;
      try {
        fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
      } catch {
        // A leftover temp directory is harmless; never surface it as an error.
      }
    },
  };
}

/* -------------------------------------------------------------------------- */
/* Internals — content sniffing                                               */
/* -------------------------------------------------------------------------- */

/**
 * Guess the image extension from magic bytes. Windows decodes by content, so
 * the extension only has to be plausible; `.img` is used when nothing matches.
 * @param {Buffer} buf
 * @returns {string}
 */
function sniffImageExtension(buf) {
  if (!buf || buf.length < 2) return '.img';
  if (buf.length >= 8 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47 && buf[4] === 0x0d && buf[5] === 0x0a && buf[6] === 0x1a && buf[7] === 0x0a) {
    return '.png';
  }
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return '.jpg';
  if (buf[0] === 0x42 && buf[1] === 0x4d) return '.bmp';
  if (buf.length >= 6) {
    const head = buf.subarray(0, 6).toString('latin1');
    if (head === 'GIF87a' || head === 'GIF89a') return '.gif';
  }
  if (buf.length >= 4) {
    if (buf[0] === 0x49 && buf[1] === 0x49 && buf[2] === 0x2a && buf[3] === 0x00) return '.tif';
    if (buf[0] === 0x4d && buf[1] === 0x4d && buf[2] === 0x00 && buf[3] === 0x2a) return '.tif';
  }
  if (buf.length >= 12) {
    const riff = buf.subarray(0, 4).toString('latin1');
    const webp = buf.subarray(8, 12).toString('latin1');
    if (riff === 'RIFF' && webp === 'WEBP') return '.webp';
  }
  if (buf.length >= 4 && buf[0] === 0x00 && buf[1] === 0x00 && buf[2] === 0x01 && buf[3] === 0x00) return '.ico';
  return '.img';
}

/** @param {Buffer} buf */
function looksLikePdf(buf) {
  if (!buf || buf.length < 8) return false;
  const head = buf.subarray(0, Math.min(buf.length, 1024)).toString('latin1');
  return head.includes('%PDF');
}

/* -------------------------------------------------------------------------- */
/* Internals — text cleanup                                                   */
/* -------------------------------------------------------------------------- */

/**
 * CJK ranges whose characters must not be separated by OCR word spaces:
 * unified ideographs (+ ext A), hiragana/katakana, CJK symbols and punctuation,
 * compatibility ideographs and full-width forms.
 */
const CJK_CLASS = '\\u2E80-\\u2FFF\\u3000-\\u303F\\u3040-\\u30FF\\u3400-\\u4DBF\\u4E00-\\u9FFF\\uF900-\\uFAFF\\uFF00-\\uFFEF';
const CJK_SPACE_RE = new RegExp(`([${CJK_CLASS}])[ \\t\\u00A0\\u3000]+(?=[${CJK_CLASS}])`, 'g');

/**
 * CJK / full-width punctuation never carries a space on its Chinese side.
 * Windows OCR also sprinkles spaces around a full-width decimal separator, so
 * "1280．5" arrives as "1280 ． 5"; remove those too.
 */
const CJK_PUNCT_CLASS = '\\u3000-\\u303F\\uFF01-\\uFF0F\\uFF1A-\\uFF20\\uFF3B-\\uFF40\\uFF5B-\\uFF65';
const PUNCT_SPACE_BEFORE_RE = new RegExp(`[ \\t\\u00A0]+([${CJK_PUNCT_CLASS}])`, 'g');
const PUNCT_SPACE_AFTER_RE = new RegExp(`([${CJK_PUNCT_CLASS}])[ \\t\\u00A0]+`, 'g');
const EDGE_SPACE_RE = /^[ \t\u00A0\u3000]+|[ \t\u00A0\u3000]+$/g;

/**
 * A decimal point is sometimes recognized as a middle dot with spaces around
 * it ("960 · 2 万元" instead of "960.2 万元"). Only fix the digit-dot-digit
 * case, which is unambiguous in practice.
 */
const NUMERIC_DOT_RE = /(\d)[ \t\u00A0]*[·・][ \t\u00A0]*(?=\d)/g;

/**
 * WinRT returns one string per recognized line but puts a space between the
 * word boxes it found. For Chinese that yields "月 度 统 计 表", which must be
 * reassembled; Latin spacing is left untouched.
 * @param {string} line
 * @returns {string}
 */
function stripCjkSpacing(line) {
  if (!line) return '';
  let value = line;
  // A single pass suffices (the pattern consumes one character, the next
  // candidate starts on the following CJK character), but loop for safety.
  for (let i = 0; i < 3; i++) {
    const next = value.replace(CJK_SPACE_RE, '$1');
    if (next === value) break;
    value = next;
  }
  return value;
}

/**
 * Remove spaces glued to CJK punctuation: "（ 模板 ）" → "（模板）",
 * "1280 ． 5 万元" → "1280．5 万元".
 * @param {string} line
 * @returns {string}
 */
function stripPunctuationSpacing(line) {
  if (!line) return '';
  return line.replace(PUNCT_SPACE_BEFORE_RE, '$1').replace(PUNCT_SPACE_AFTER_RE, '$1');
}

/**
 * Restore decimal points that were recognized as spaced middle dots.
 * @param {string} line
 * @returns {string}
 */
function restoreDecimalDots(line) {
  if (!line) return '';
  return line.replace(NUMERIC_DOT_RE, '$1.');
}

/**
 * Turn the engine's raw line list into clean, ordered lines.
 * @param {any} rawLines
 * @returns {string[]}
 */
function normalizeLines(rawLines) {
  const out = [];
  for (const raw of toArray(rawLines)) {
    if (raw === null || raw === undefined) continue;
    const text = String(raw).replace(/\r\n?/g, '\n');
    for (const part of text.split('\n')) {
      const line = restoreDecimalDots(stripPunctuationSpacing(stripCjkSpacing(part))).replace(EDGE_SPACE_RE, '');
      if (line) out.push(line);
    }
  }
  return out;
}

/* -------------------------------------------------------------------------- */
/* Internals — misc                                                           */
/* -------------------------------------------------------------------------- */

function toArray(value) {
  if (value === null || value === undefined) return [];
  return Array.isArray(value) ? value : [value];
}

function toPositiveInt(value) {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? Math.trunc(n) : undefined;
}

function clampInt(value, min, max, fallback) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.trunc(n)));
}

function clampNumber(value, min, max, fallback) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

function errorMessage(error) {
  if (error instanceof Error) return error.message;
  return String(error);
}

export default { ocrAvailability, ocrImage, ocrPdf, isImageFile, isPdfFile };
