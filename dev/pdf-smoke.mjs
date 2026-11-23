#!/usr/bin/env node
/**
 * pdf-smoke.mjs — smoke test for `lib/pdf-text.js`.
 *
 * What it does
 * ------------
 * 1. Builds a real Word-generated PDF fixture (`dev/out/pdf-smoke.pdf`):
 *      - bundled Python + python-docx create a .docx with Chinese and English
 *        paragraphs plus a table,
 *      - Word COM (through Windows PowerShell) exports it to PDF.
 *    If Word COM is unavailable the same content is rendered through headless
 *    Edge/Chrome `--print-to-pdf` instead.
 * 2. Runs `extractPdfText()` on that PDF and asserts the English phrase, the
 *    Chinese phrase and `pages >= 1` survive extraction.
 * 3. Also exercises the feature set on a hand-built synthetic PDF that does not
 *    depend on Word: ToUnicode `bfchar`/`bfrange`, Identity-H 2-byte CID codes,
 *    `TJ` kerning spaces, UTF-16BE hex strings, `FlateDecode`, `ASCIIHexDecode`
 *    and multi-page ordering.
 * 4. Verifies the damaged-input contract (`not a pdf`, empty buffer, truncated
 *    header) returns a warning instead of throwing.
 * 5. Prints the first 300 characters of the extracted text and a PASS/FAIL
 *    summary; exits non-zero on failure.
 *
 * Run from the workspace root:
 *     node dev/pdf-smoke.mjs
 */

import { spawnSync } from 'node:child_process';
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import zlib from 'node:zlib';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const OUT_DIR = path.join(HERE, 'out');
const PDF_PATH = path.join(OUT_DIR, 'pdf-smoke.pdf');
const DOCX_PATH = path.join(OUT_DIR, 'pdf-smoke.docx');
const HTML_PATH = path.join(OUT_DIR, 'pdf-smoke.html');

/** Bundled Python shipped with this DSH runtime (overridable for other setups). */
const PYTHON =
  process.env.DSH_PDF_SMOKE_PYTHON ||
  'C:\\Users\\19134\\.dsh\\dsh-runtimes\\dsh-primary-runtime\\dependencies\\python\\python.exe';

const EN_PHRASE = 'PDF extraction smoke test';
const ZH_PHRASE = '这是中文段落';

/** Word/Edge fixtures share the same visible content. */
const PARAGRAPHS = [
  'PDF text extraction smoke fixture',
  `English line: ${EN_PHRASE} works.`,
  `中文行：${ZH_PHRASE}，用于验证 PDF 文本提取是否正确。`,
  'Table:',
];
const TABLE_ROWS = [
  ['Table cell EN', '表格单元中文'],
  ['Row 2 EN', '第二行中文'],
];

const failures = [];
const notes = [];

/* -------------------------------------------------------------------------- */
/* Helpers                                                                    */
/* -------------------------------------------------------------------------- */

function check(name, condition, detail) {
  if (condition) {
    console.log(`  ok   ${name}`);
    return true;
  }
  console.log(`  FAIL ${name}${detail ? ` — ${detail}` : ''}`);
  failures.push(name);
  return false;
}

function section(title) {
  console.log(`\n== ${title} ==`);
}

/** Run a command synchronously; never throws, returns a result descriptor. */
function run(command, args, options = {}) {
  const res = spawnSync(command, args, {
    encoding: 'utf8',
    timeout: options.timeout ?? 120_000,
    windowsHide: true,
    ...options,
  });
  const timedOut = Boolean(res.error && res.error.code === 'ETIMEDOUT');
  return {
    ok: res.status === 0 && !res.error,
    status: res.status,
    timedOut,
    error: res.error,
    stdout: res.stdout || '',
    stderr: res.stderr || '',
  };
}

/** Collapse every whitespace run to one space (PDF line breaks between words). */
function squashSpaces(text) {
  return text.replace(/\s+/g, ' ');
}

/** Remove all whitespace (Chinese phrases may be split by positioning ops). */
function squashAll(text) {
  return text.replace(/\s+/g, '');
}

/**
 * Load the extractor. Node >= 20.19 auto-detects ESM in `.js` files; on older
 * Node (or a `"type": "commonjs"` package) the module is copied to a temporary
 * `.mjs` so the smoke test can run either way.
 */
async function loadExtractor() {
  const target = path.join(ROOT, 'lib', 'pdf-text.js');
  try {
    return await import(pathToFileURL(target).href);
  } catch (err) {
    const dir = mkdtempSync(path.join(tmpdir(), 'pdf-text-esm-'));
    const copy = path.join(dir, 'pdf-text.mjs');
    try {
      copyFileSync(target, copy);
      return await import(pathToFileURL(copy).href);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }
}

/* -------------------------------------------------------------------------- */
/* Fixture A: Word-generated PDF (python-docx + Word COM)                     */
/* -------------------------------------------------------------------------- */

function pythonPath() {
  if (existsSync(PYTHON)) return PYTHON;
  const fallback = run('python', ['--version'], { timeout: 20_000 });
  if (fallback.ok) {
    notes.push('bundled Python missing, falling back to `python` on PATH');
    return 'python';
  }
  return null;
}

/** Create the .docx with python-docx. Returns true on success. */
function makeDocx() {
  const python = pythonPath();
  if (!python) {
    notes.push('Python not found, skipping the docx route');
    return false;
  }

  const scriptPath = path.join(mkdtempSync(path.join(tmpdir(), 'pdf-smoke-py-')), 'make_docx.py');
  const script = `
import sys
from docx import Document

doc = Document()
doc.add_heading('PDF text extraction smoke fixture', level=1)
doc.add_paragraph('English line: PDF extraction smoke test works.')
doc.add_paragraph('中文行：这是中文段落，用于验证 PDF 文本提取是否正确。')
doc.add_paragraph('Table:')
table = doc.add_table(rows=2, cols=2)
cells = [['Table cell EN', '表格单元中文'], ['Row 2 EN', '第二行中文']]
for r, row in enumerate(cells):
    for c, value in enumerate(row):
        table.cell(r, c).text = value
doc.add_paragraph('Hello World 12345 — end of fixture.')
doc.save(sys.argv[1])
print('docx-ok')
`;
  writeFileSync(scriptPath, script, 'utf8');
  try {
    const res = run(python, [scriptPath, DOCX_PATH], { timeout: 120_000 });
    if (!res.ok || !existsSync(DOCX_PATH)) {
      notes.push(`python-docx failed: ${(res.stderr || res.error || '').toString().slice(0, 300)}`);
      return false;
    }
    return true;
  } finally {
    rmSync(path.dirname(scriptPath), { recursive: true, force: true });
  }
}

/**
 * Word COM export, run from Windows PowerShell.
 *
 * The script records the PID of the Word process it created so a timeout can
 * kill exactly that process and never the user's own Word windows.
 */
function wordComExport() {
  const dir = mkdtempSync(path.join(tmpdir(), 'pdf-smoke-word-'));
  const psPath = path.join(dir, 'convert.ps1');
  const pidPath = path.join(dir, 'word.pid');

  const ps = `
param([string]$Docx, [string]$Pdf, [string]$PidFile)
$ErrorActionPreference = 'Stop'
try {
  $before = @(Get-Process -Name WINWORD -ErrorAction SilentlyContinue | ForEach-Object { $_.Id })
} catch { $before = @() }
$word = New-Object -ComObject Word.Application
$word.Visible = $false
$word.DisplayAlerts = 0
try {
  $after = @(Get-Process -Name WINWORD -ErrorAction SilentlyContinue | ForEach-Object { $_.Id })
  $ours = @($after | Where-Object { $before -notcontains $_ })
  if ($ours.Count -gt 0) { Set-Content -Path $PidFile -Value ($ours -join ',') -Encoding ASCII }
  $doc = $word.Documents.Open($Docx, $false, $true)
  if (Test-Path -LiteralPath $Pdf) { Remove-Item -LiteralPath $Pdf -Force }
  # 17 = wdExportFormatPDF
  $doc.ExportAsFixedFormat($Pdf, 17)
  $doc.Close(0)
  Write-Output 'converted'
} finally {
  try { $word.Quit() } catch {}
  try { [void][System.Runtime.InteropServices.Marshal]::ReleaseComObject($word) } catch {}
}
`;
  writeFileSync(psPath, ps, 'utf8');

  let result;
  try {
    result = run(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', psPath, '-Docx', DOCX_PATH, '-Pdf', PDF_PATH, '-PidFile', pidPath],
      { timeout: 90_000 },
    );
  } finally {
    if (result && result.timedOut) killWordPids(pidPath);
    rmSync(pidPath, { force: true });
    rmSync(dir, { recursive: true, force: true });
  }

  if (!result || !result.ok) {
    if (result && result.timedOut) killWordPids(pidPath);
    notes.push(`Word COM export failed: ${((result && (result.stderr || result.error)) || '').toString().slice(0, 300)}`);
    return false;
  }
  if (!isPdfFile(PDF_PATH)) {
    notes.push('Word COM reported success but produced no usable PDF');
    return false;
  }
  return true;
}

/** Kill only the Word PIDs recorded by the COM script (never the user's Word). */
function killWordPids(pidPath) {
  let raw = '';
  try {
    raw = readFileSync(pidPath, 'utf8').trim();
  } catch {
    return;
  }
  for (const part of raw.split(',')) {
    const pid = Number(part.trim());
    if (!Number.isInteger(pid) || pid <= 0) continue;
    run('taskkill', ['/PID', String(pid), '/F', '/T'], { timeout: 20_000 });
  }
}

function isPdfFile(file) {
  try {
    if (!existsSync(file) || statSync(file).size < 64) return false;
    const head = readFileSync(file, { encoding: 'latin1' }).slice(0, 5);
    return head === '%PDF-';
  } catch {
    return false;
  }
}

/* -------------------------------------------------------------------------- */
/* Fixture A fallback: headless Edge / Chrome print-to-PDF                     */
/* -------------------------------------------------------------------------- */

function findBrowsers() {
  return [
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  ].filter((p) => existsSync(p));
}

function browserPrintExport() {
  const browsers = findBrowsers();
  if (browsers.length === 0) {
    notes.push('no Word COM and no Edge/Chrome available for the fixture');
    return false;
  }

  const rows = TABLE_ROWS.map(
    (row) => `<tr>${row.map((cell) => `<td>${escapeHtml(cell)}</td>`).join('')}</tr>`,
  ).join('');
  const body = PARAGRAPHS.map((p) => `<p>${escapeHtml(p)}</p>`).join('');
  const html = `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8"><title>pdf-smoke</title></head>
<body style="font-family:'Microsoft YaHei',Arial,sans-serif;font-size:12pt">
${body}
<table border="1" cellspacing="0" cellpadding="4">${rows}</table>
</body></html>`;
  writeFileSync(HTML_PATH, html, 'utf8');

  // Some Chromium builds silently skip --print-to-pdf (Edge 158 does), so try
  // every installed browser until one actually writes a PDF.
  try {
    for (const browser of browsers) {
      const profile = mkdtempSync(path.join(tmpdir(), 'pdf-smoke-browser-'));
      try {
        const res = run(
          browser,
          [
            '--headless=new',
            '--disable-gpu',
            '--no-first-run',
            '--no-default-browser-check',
            `--user-data-dir=${profile}`,
            `--print-to-pdf=${PDF_PATH}`,
            '--print-to-pdf-no-header',
            '--no-pdf-header-footer',
            pathToFileURL(HTML_PATH).href,
          ],
          { timeout: 60_000 },
        );
        if (res.ok && isPdfFile(PDF_PATH)) {
          notes.push(`fixture rendered by ${path.basename(browser)}`);
          return true;
        }
        notes.push(`${path.basename(browser)} print-to-pdf produced no PDF`);
      } finally {
        rmSync(profile, { recursive: true, force: true });
      }
    }
    return false;
  } finally {
    rmSync(HTML_PATH, { force: true });
  }
}

function escapeHtml(s) {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/* -------------------------------------------------------------------------- */
/* Fixture B: synthetic PDF exercising every required decoding path           */
/* -------------------------------------------------------------------------- */

/**
 * Build a small, structurally valid PDF by hand. It exists so the test does not
 * depend on Word: every interesting code path gets an explicit input.
 *
 * Page 1 (FlateDecode):
 *   - `<0001 0002>` with an Identity-H Type0 font whose ToUnicode gives 中文
 *     (2-byte CID + bfchar).
 *   - `[(Hello) -300 (World)]` with a simple font whose ToUnicode is a bfrange
 *     covering A-Z / a-z → the kerning gap must become a space.
 *   - `[(AB) -20 (CD)]` → small kerning must NOT become a space.
 *   - `<FEFF65876863>` with a font that has no ToUnicode → UTF-16BE fallback → 文档.
 *   - A literal string with escapes `\( \) \101 \102 \103 \t`.
 *   - The `'` and `"` operators (next line + show).
 * Page 2 (ASCIIHexDecode, indirect `/Length`): `<0003 0005 0004>` → 第二页.
 *
 * @param {{ type0WithoutToUnicode?: boolean }} [options] When
 *   `type0WithoutToUnicode` is set the CID font loses its `/ToUnicode` entry,
 *   which is the untagged-CJK case that must produce a warning.
 */
function buildSyntheticPdf(options = {}) {
  const latin1 = (s) => Buffer.from(s, 'latin1');

  const page1Content =
    [
      'BT /F1 12 Tf 72 720 Td <00010002> Tj ET',
      'BT /F2 12 Tf 72 700 Td [(Hello) -300 (World)] TJ ET',
      'BT /F2 12 Tf 72 680 Td [(AB) -20 (CD)] TJ ET',
      'BT /F3 12 Tf 72 660 Td <FEFF65876863> Tj ET',
      'BT /F2 12 Tf 72 640 Td (Caf\\(e\\) \\101\\102\\103 \\tTAB) Tj ET',
      "BT /F2 12 Tf 72 620 Td (Apostrophe line) ' ET",
      'BT /F2 12 Tf 72 600 Td 1 0 (Quoted line) " ET',
      // UTF-8 bytes in a font without a ToUnicode map: Latin-1 would be mojibake.
      'BT /F3 12 Tf 72 580 Td <55544638E4B8ADE69687> Tj ET',
    ].join('\n') + '\n';
  const page2Content = 'BT /F1 12 Tf 72 720 Td <000300050004> Tj ET\n';

  const flate = zlib.deflateSync(latin1(page1Content));
  const hex2 = Buffer.from(page2Content, 'latin1').toString('hex') + '>';

  const cmapF1 = `/CIDInit /ProcSet findresource begin
12 dict begin
begincmap
/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def
/CMapName /Adobe-Identity-UCS def
/CMapType 2 def
1 begincodespacerange
<0000> <FFFF>
endcodespacerange
5 beginbfchar
<0001> <4E2D>
<0002> <6587>
<0003> <7B2C>
<0004> <9875>
<0005> <4E8C>
endbfchar
endcmap
CMapName currentdict /CMap defineresource pop
end
end`;

  const cmapF2 = `/CIDInit /ProcSet findresource begin
12 dict begin
begincmap
1 begincodespacerange
<00> <FF>
endcodespacerange
2 beginbfrange
<41> <5A> <41>
<61> <7A> <61>
endbfrange
endcmap
CMapName currentdict /CMap defineresource pop
end
end`;

  // Object bodies, index = object number - 1.
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R 4 0 R] /Count 2 /MediaBox [0 0 612 792] >>',
    '<< /Type /Page /Parent 2 0 R /Contents 5 0 R /MediaBox [0 0 612 792] ' +
      '/Resources << /Font << /F1 7 0 R /F2 8 0 R /F3 11 0 R >> >> >>',
    '<< /Type /Page /Parent 2 0 R /Contents 6 0 R /MediaBox [0 0 612 792] ' +
      '/Resources << /Font << /F1 7 0 R /F2 8 0 R /F3 11 0 R >> >> >>',
    {
      dict: `<< /Length ${flate.length} /Filter /FlateDecode >>`,
      stream: flate,
    },
    {
      // Indirect /Length: exercises the second-pass length resolution.
      dict: `<< /Length 13 0 R /Filter /ASCIIHexDecode >>`,
      stream: latin1(hex2),
    },
    '<< /Type /Font /Subtype /Type0 /BaseFont /TestCJK-Identity-H /Encoding /Identity-H ' +
      '/DescendantFonts [12 0 R]' +
      (options.type0WithoutToUnicode ? '' : ' /ToUnicode 9 0 R') +
      ' >>',
    '<< /Type /Font /Subtype /TrueType /BaseFont /TestLatin /FirstChar 0 /LastChar 255 ' +
      '/ToUnicode 10 0 R >>',
    { dict: `<< /Length ${latin1(cmapF1).length} >>`, stream: latin1(cmapF1) },
    { dict: `<< /Length ${latin1(cmapF2).length} >>`, stream: latin1(cmapF2) },
    '<< /Type /Font /Subtype /TrueType /BaseFont /TestNoToUnicode /FirstChar 0 /LastChar 255 >>',
    '<< /Type /Font /Subtype /CIDFontType2 /BaseFont /TestCJK ' +
      '/CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >> >>',
    // Indirect /Length for the page-2 stream (object 6 references this object).
    `${hex2.length}`,
  ];

  const chunks = [];
  chunks.push(latin1('%PDF-1.7\n%\u00E2\u00E3\u00CF\u00D3\n'));
  let offset = chunks[0].length;

  const offsets = [];
  for (let i = 0; i < objects.length; i++) {
    const num = i + 1;
    const body = objects[i];
    offsets.push(offset);

    let objBuf;
    if (typeof body === 'string') {
      objBuf = latin1(`${num} 0 obj\n${body}\nendobj\n`);
    } else {
      objBuf = Buffer.concat([
        latin1(`${num} 0 obj\n${body.dict}\nstream\n`),
        body.stream,
        latin1('\nendstream\nendobj\n'),
      ]);
    }
    chunks.push(objBuf);
    offset += objBuf.length;
  }

  const xrefOffset = offset;
  let xref = `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const off of offsets) xref += `${String(off).padStart(10, '0')} 00000 n \n`;
  xref += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
  chunks.push(latin1(xref));

  return Buffer.concat(chunks);
}

/* -------------------------------------------------------------------------- */
/* Test steps                                                                 */
/* -------------------------------------------------------------------------- */

/** Extract the Word/browser fixture and check phrases and page count. */
function testRealFixture(extractPdfText) {
  section('Fixture A: real generated PDF (Word or browser)');
  console.log(`  file: ${PDF_PATH} (${statSync(PDF_PATH).size} bytes)`);

  const result = extractPdfText(readFileSync(PDF_PATH));
  const text = typeof result.text === 'string' ? result.text : '';

  check('pages >= 1', result.pages >= 1, `pages=${result.pages}`);
  check('English phrase extracted', squashSpaces(text).includes(EN_PHRASE), `first 300: ${JSON.stringify(text.slice(0, 300))}`);
  check('Chinese phrase extracted', squashAll(text).includes(ZH_PHRASE));
  if (result.warning) notes.push(`fixture A warning: ${result.warning}`);

  console.log('\n  --- first 300 characters of extracted text ---');
  console.log(
    text
      .slice(0, 300)
      .split('\n')
      .map((line) => `  | ${line}`)
      .join('\n'),
  );
  console.log('  --- end ---');
  return result;
}

function testSynthetic(extractPdfText, PDF_TEXT_WARNINGS) {
  section('Fixture B: synthetic PDF (ToUnicode / TJ / hex / filters)');
  const pdf = buildSyntheticPdf();
  const result = extractPdfText(pdf);
  const text = result.text;

  check('pages === 2', result.pages === 2, `pages=${result.pages}`);
  check('2-byte CID via bfchar → 中文', text.includes('中文'), JSON.stringify(text.slice(0, 160)));
  check('TJ large kerning → "Hello World"', text.includes('Hello World'), JSON.stringify(text.slice(0, 160)));
  check('TJ small kerning keeps "ABCD"', text.includes('ABCD'));
  check('UTF-16BE hex string → 文档', text.includes('文档'));
  check('UTF-8 fallback → 中文', text.includes('UTF8中文'), JSON.stringify(text.slice(0, 240)));
  check('literal string escapes → "Caf(e) ABC TAB"', text.includes('Caf(e) ABC TAB'), JSON.stringify(text.slice(0, 240)));
  check("' operator → next line + show", text.includes('Apostrophe line'));
  check('" operator → next line + show', text.includes('Quoted line'));
  check('ASCIIHexDecode page 2 → 第二页', text.includes('第二页'));
  check('no warning for fully mapped text', !result.warning, result.warning);

  // Untagged CJK: the CID font has no ToUnicode. Text must not be invented and
  // a warning must explain the gap, while the other fonts still decode.
  const untagged = extractPdfText(buildSyntheticPdf({ type0WithoutToUnicode: true }));
  check(
    'missing ToUnicode → CJK warning',
    untagged.warning === PDF_TEXT_WARNINGS.MISSING_TOUNICODE,
    JSON.stringify(untagged.warning),
  );
  // The CID text itself must stay undecoded (no Latin-1 mojibake, no guessing);
  // the page-2 CID string is the cleanest marker for that.
  check('missing ToUnicode → no fabricated CID text', !untagged.text.includes('第二页'), JSON.stringify(untagged.text.slice(0, 240)));
  check(
    'missing ToUnicode → other fonts still decode',
    untagged.text.includes('Hello World') && untagged.text.includes('文档'),
    JSON.stringify(untagged.text.slice(0, 160)),
  );

  const capped = extractPdfText(pdf, { maxPages: 1 });
  check('maxPages caps page count', capped.pages === 1, `pages=${capped.pages}`);
  check('truncated flag set when capped', capped.truncated === true);

  const zero = extractPdfText(pdf, { maxChars: 3 });
  check('maxChars truncates text', zero.text.length <= 3, `len=${zero.text.length}`);
  check('maxChars sets truncated', zero.truncated === true);
}

function testDamaged(extractPdfText, PDF_TEXT_WARNINGS) {
  section('Damaged input contract');
  const cases = [
    ['not a pdf', Buffer.from('not a pdf')],
    ['empty buffer', Buffer.alloc(0)],
    ['header only', Buffer.from('%PDF-1.7\n')],
    ['truncated pdf', Buffer.from('%PDF-1.7\n1 0 obj\n<< /Type /Catalog')],
    ['null input', null],
  ];

  for (const [label, input] of cases) {
    let res;
    let threw = false;
    try {
      res = extractPdfText(input);
    } catch (err) {
      threw = true;
      notes.push(`${label} threw: ${err && err.message}`);
    }
    check(`${label}: does not throw`, !threw);
    if (!res) continue;
    const hasWarning = typeof res.warning === 'string' && res.warning.length > 0;
    check(`${label}: warning instead of garbage`, hasWarning, `warning=${JSON.stringify(res.warning)}`);
    if (label === 'not a pdf') {
      check('not a pdf: exact warning text', res.warning === PDF_TEXT_WARNINGS.UNPARSEABLE);
      check('not a pdf: empty text and zero pages', res.text === '' && res.pages === 0);
    }
  }
}

/* -------------------------------------------------------------------------- */
/* Main                                                                       */
/* -------------------------------------------------------------------------- */

async function main() {
  console.log('pdf-smoke: extracting text from a generated PDF');
  mkdirSync(OUT_DIR, { recursive: true });

  const mod = await loadExtractor();
  const { extractPdfText, PDF_TEXT_WARNINGS } = mod;
  if (typeof extractPdfText !== 'function') {
    console.error('FATAL: lib/pdf-text.js does not export extractPdfText');
    process.exit(1);
  }

  // 1. Build the fixture: Word COM first, headless browser as a fallback.
  //    Set DSH_PDF_SMOKE_NO_WORD=1 to exercise the browser route on purpose.
  section('Building fixture');
  let produced = false;
  const skipWord = process.env.DSH_PDF_SMOKE_NO_WORD === '1';
  if (skipWord) notes.push('DSH_PDF_SMOKE_NO_WORD=1: skipping the Word COM route');
  if (!skipWord && makeDocx()) {
    produced = wordComExport();
    if (!produced) notes.push('falling back to headless browser print-to-pdf');
  }
  if (!produced) produced = browserPrintExport();
  if (produced) {
    // Keep only the PDF; the docx is an intermediate artefact.
    rmSync(DOCX_PATH, { force: true });
  }
  check('real PDF fixture created', produced, notes.join(' | '));
  if (!produced) {
    // Still run the remaining checks so a failing Word/browser does not hide
    // extractor regressions.
    testSynthetic(extractPdfText, PDF_TEXT_WARNINGS);
    testDamaged(extractPdfText, PDF_TEXT_WARNINGS);
    finish(notes);
    return;
  }

  // 2. Real fixture assertions.
  testRealFixture(extractPdfText);
  // 3. Deterministic synthetic coverage.
  testSynthetic(extractPdfText, PDF_TEXT_WARNINGS);
  // 4. Damaged input contract.
  testDamaged(extractPdfText, PDF_TEXT_WARNINGS);

  finish(notes);
}

function finish(notes) {
  section('Summary');
  if (notes.length > 0) {
    for (const note of notes) console.log(`  note: ${note}`);
  }
  if (failures.length === 0) {
    console.log('PASS — all pdf-text smoke checks passed');
    process.exit(0);
  }
  console.log(`FAIL — ${failures.length} check(s) failed:`);
  for (const failure of failures) console.log(`  - ${failure}`);
  process.exit(1);
}

main().catch((err) => {
  console.error('FATAL:', err && err.stack ? err.stack : err);
  process.exit(1);
});
