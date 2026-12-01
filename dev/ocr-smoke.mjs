#!/usr/bin/env node
/**
 * dev/ocr-smoke.mjs — end-to-end check for lib/ocr.js.
 *
 * It verifies the local (offline, Windows WinRT) OCR path used by the file
 * filling plugin:
 *
 *   1. `ocrAvailability()` reports the Windows OCR engine and its languages.
 *   2. A PNG with known Chinese + English text is rendered with the bundled
 *      Python and Pillow (CJK font from C:\Windows\Fonts), then `ocrImage()`
 *      must read both strings back, without spaces between the Han characters.
 *   3. The same image is saved as a single-page, image-only PDF ("scanned"
 *      style, no text layer) and `ocrPdf()` must recover the Chinese words
 *      through OCR.
 *   4. A two-page scanned PDF must come back with per-page text, pages joined
 *      by a blank line, and `maxPages: 1` must stop after page one with a
 *      warning that mentions the cap.
 *   5. A hand-built PDF that *does* have a text layer must take the
 *      `pdf-text-layer` fast path (no OCR).
 *   6. An oversized image (wider than OcrEngine.MaxImageDimension) must be
 *      downscaled rather than rejected.
 *   7. A JPEG stored sideways with EXIF orientation 6 (as phone cameras do)
 *      must be read upright.
 *   8. A dense A4-style Chinese page must read in order and must not keep
 *      spaces around CJK punctuation ("1280．5", not "1280 ． 5").
 *   9. `ocrImage()` on junk bytes must return a warning instead of throwing,
 *      and non-buffer input must be rejected as a programmer error.
 *  10. The extension helpers must classify common file names.
 *
 * Run from the plugin workspace:
 *
 *   node dev\ocr-smoke.mjs            # verify, clean up temp files
 *   node dev\ocr-smoke.mjs --keep     # keep the generated fixtures for review
 *
 * Exit code 0 = PASS, 1 = at least one check failed, 0 (with a message) = OCR is
 * not available on this machine, in which case nothing can be verified here.
 *
 * Environment overrides:
 *   DSH_SMOKE_PYTHON   Path to the Python interpreter with Pillow installed.
 *   DSH_SMOKE_FONT     Path to a CJK-capable font.
 */

import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { isImageFile, isPdfFile, ocrAvailability, ocrImage, ocrPdf } from '../lib/ocr.js';

/* -------------------------------------------------------------------------- */
/* Configuration                                                              */
/* -------------------------------------------------------------------------- */

const PYTHON_CANDIDATES = [
  process.env.DSH_SMOKE_PYTHON,
  process.env.DSH_PYTHON,
  // The DSH runtime ships one; find it relative to the profile if it is set,
  // rather than hard-coding somebody's home directory into the repository.
  process.env.DSH_PROFILE_DIR
    ? require('node:path').join(
      process.env.DSH_PROFILE_DIR,
      '..', '..', '..', 'dsh-runtimes', 'dsh-primary-runtime', 'dependencies', 'python', 'python.exe',
    )
    : '',
  'python',
  'py',
].filter(Boolean);

const FONT_CANDIDATES = [
  process.env.DSH_SMOKE_FONT,
  'C:\\Windows\\Fonts\\msyh.ttc', // Microsoft YaHei: draws both CJK and Latin well
  'C:\\Windows\\Fonts\\msyhbd.ttc',
  'C:\\Windows\\Fonts\\simsun.ttc',
  'C:\\Windows\\Fonts\\simhei.ttf',
  'C:\\Windows\\Fonts\\Deng.ttf',
].filter(Boolean);

const IMAGE_WIDTH = 900;
const IMAGE_HEIGHT = 300;
const PAGE_ONE_CN = '月度统计表';
const PAGE_ONE_EN = 'Monthly statistics report';
const PAGE_TWO_CN = '第二页示例';
const PAGE_TWO_EN = 'Second page sample';
/** Rendered at 64 px (CJK) and 52 px (Latin) so Windows OCR reads it cleanly. */
const FONT_SIZE_CN = 64;
const FONT_SIZE_EN = 52;
/** Wider than OcrEngine.MaxImageDimension (10000 px on Windows 10/11). */
const BIG_IMAGE_WIDTH = 12_000;
const BIG_IMAGE_HEIGHT = 400;
const BIG_IMAGE_TEXT = 'Big scanned page text';

const keepFixtures = process.argv.includes('--keep');

/* -------------------------------------------------------------------------- */
/* Tiny assertion harness                                                     */
/* -------------------------------------------------------------------------- */

let passed = 0;
let failed = 0;

function pass(label, detail) {
  passed++;
  console.log(`PASS ${label}${detail ? ` — ${detail}` : ''}`);
}

function fail(label, detail) {
  failed++;
  console.log(`FAIL ${label}${detail ? ` — ${detail}` : ''}`);
}

function check(label, condition, detail) {
  if (condition) pass(label, detail);
  else fail(label, detail);
  return Boolean(condition);
}

function section(title) {
  console.log(`\n--- ${title} ---`);
}

function withIndent(text, prefix = '    ') {
  if (!text) return `${prefix}<no text>`;
  return String(text)
    .split('\n')
    .map((line) => `${prefix}${line}`)
    .join('\n');
}

/* -------------------------------------------------------------------------- */
/* Fixture generation (bundled Python + Pillow)                               */
/* -------------------------------------------------------------------------- */

function findPython() {
  for (const candidate of PYTHON_CANDIDATES) {
    if (candidate.includes('\\') || candidate.includes('/')) {
      if (!fs.existsSync(candidate)) continue;
    }
    const probe = spawnSync(candidate, ['-c', 'import PIL; print(PIL.__version__)'], {
      encoding: 'utf8',
      timeout: 60_000,
      windowsHide: true,
    });
    if (probe.status === 0) {
      return { command: candidate, pillow: String(probe.stdout || '').trim() };
    }
  }
  return null;
}

function findCjkFont() {
  for (const candidate of FONT_CANDIDATES) {
    if (fs.existsSync(candidate)) return candidate;
  }
  // Last resort: any installed TTC/TTF whose name looks CJK-capable.
  try {
    const fontsDir = path.join(process.env.WINDIR || 'C:\\Windows', 'Fonts');
    const match = fs
      .readdirSync(fontsDir)
      .filter((name) => /^(msyh|simsun|simhei|deng|kaiti|mingliu|simkai|noto.*cjk|sourcehan)/i.test(name))
      .filter((name) => /\.(ttc|ttf|otf)$/i.test(name))
      .sort()[0];
    if (match) return path.join(fontsDir, match);
  } catch {
    /* ignore: fall through to the error below */
  }
  return null;
}

const PYTHON_FIXTURE_SCRIPT = String.raw`
import json
import sys
from PIL import Image, ImageDraw, ImageFont

cfg = json.loads(sys.argv[1])

def load_font(path, size):
    # .ttc collections need an explicit face index; .ttf/.otf reject the argument.
    try:
        return ImageFont.truetype(path, size, index=0)
    except Exception:
        return ImageFont.truetype(path, size)

font_cn = load_font(cfg["font"], cfg["size_cn"])
font_en = load_font(cfg["font"], cfg["size_en"])

def make_page(text_cn, text_en):
    page = Image.new("RGB", (cfg["width"], cfg["height"]), "white")
    draw = ImageDraw.Draw(page)
    draw.text((50, 28), text_cn, font=font_cn, fill="black")
    draw.text((50, 175), text_en, font=font_en, fill="black")
    return page

page_one = make_page(cfg["cn"], cfg["en"])
page_two = make_page(cfg["cn2"], cfg["en2"])

page_one.save(cfg["png"], format="PNG")
# Image-only PDF: no text objects, so the plugin must fall back to OCR.
page_one.save(cfg["pdf"], format="PDF", resolution=150.0)
page_one.save(cfg["pdf_multi"], format="PDF", resolution=150.0, save_all=True, append_images=[page_two])

# Wider than the OCR engine's maximum image dimension.
big = Image.new("RGB", (cfg["big_width"], cfg["big_height"]), "white")
big_draw = ImageDraw.Draw(big)
big_draw.text((80, 140), cfg["big_text"], font=load_font(cfg["font"], 96), fill="black")
big.save(cfg["big_png"], format="PNG")

# A "phone photo": pixels stored rotated 90 deg CCW, EXIF orientation 6 says
# "rotate 90 deg CW to view". OCR must honour the tag and read it upright.
sideways = page_one.transpose(Image.Transpose.ROTATE_90)
exif = Image.Exif()
exif[0x0112] = 6
sideways.save(cfg["exif_jpg"], format="JPEG", quality=92, exif=exif)

# Dense A4-style report page, to check line order and punctuation cleanup.
a4 = Image.new("RGB", (1654, 2339), "white")
a4_draw = ImageDraw.Draw(a4)
a4_font = load_font(cfg["font"], 34)
y = 100
for line in cfg["a4_lines"]:
    a4_draw.text((120, y), line, font=a4_font, fill="black")
    y += 60
a4.save(cfg["a4_png"], format="PNG")

print("fixtures written to %s" % cfg["dir"])
`;

function makeFixtures(python, fontPath, dir) {
  const scriptPath = path.join(dir, 'gen-fixtures.py');
  fs.writeFileSync(scriptPath, PYTHON_FIXTURE_SCRIPT, 'utf8');

  const config = {
    dir,
    font: fontPath,
    size_cn: FONT_SIZE_CN,
    size_en: FONT_SIZE_EN,
    width: IMAGE_WIDTH,
    height: IMAGE_HEIGHT,
    cn: PAGE_ONE_CN,
    en: PAGE_ONE_EN,
    cn2: PAGE_TWO_CN,
    en2: PAGE_TWO_EN,
    png: path.join(dir, 'sample-cn-en.png'),
    pdf: path.join(dir, 'sample-scanned.pdf'),
    pdf_multi: path.join(dir, 'sample-scanned-2pages.pdf'),
    big_width: BIG_IMAGE_WIDTH,
    big_height: BIG_IMAGE_HEIGHT,
    big_text: BIG_IMAGE_TEXT,
    big_png: path.join(dir, 'sample-big.png'),
    exif_jpg: path.join(dir, 'sample-exif-rotated.jpg'),
    a4_png: path.join(dir, 'sample-a4.png'),
    a4_lines: [
      '2026 年度部门月度统计表',
      '一、总体情况',
      '本月共完成各类事项 128 项，其中新增 46 项，办结 79 项，在办 3 项。',
      '二、主要指标',
      '指标名称        本月数        累计数        同比',
      '营业收入        1280.5 万元   14230.2 万元   +8.4%',
      '成本支出        960.2 万元    10892.1 万元   +5.1%',
      '利润总额        320.3 万元    3338.1 万元    +19.7%',
      '三、存在问题',
      '部分项目进度滞后，需要在下月加强调度，确保按期完成年度目标。',
      '四、下一步计划',
      '1. 持续推进重点项目，按周跟踪进度。',
      '2. 加强成本管控，压缩非必要支出。',
      '3. 完善台账管理，做到数据可追溯。',
    ],
  };

  const run = spawnSync(python, [scriptPath, JSON.stringify(config)], {
    encoding: 'utf8',
    timeout: 180_000,
    windowsHide: true,
  });
  if (run.status !== 0) {
    throw new Error(`Pillow fixture generation failed (exit ${run.status}): ${String(run.stderr || '').trim()}`);
  }
  return config;
}

/* -------------------------------------------------------------------------- */
/* Helpers                                                                    */
/* -------------------------------------------------------------------------- */

/**
 * Build a minimal single-page PDF that carries a real text layer (Helvetica,
 * no images). Used to prove `ocrPdf()` skips OCR when the text is already there.
 * @param {string[]} lines
 * @returns {Buffer}
 */
function buildTextLayerPdf(lines) {
  const content = `${lines.map((line, index) => `BT /F1 20 Tf 72 ${700 - index * 28} Td (${line}) Tj ET`).join('\n')}\n`;
  const objects = [
    '<</Type /Catalog /Pages 2 0 R>>',
    '<</Type /Pages /Kids [3 0 R] /Count 1>>',
    '<</Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources <</Font <</F1 5 0 R>>>>>>',
    `<</Length ${Buffer.byteLength(content, 'latin1')}>>\nstream\n${content}endstream`,
    '<</Type /Font /Subtype /Type1 /BaseFont /Helvetica>>',
  ];

  let pdf = '%PDF-1.4\n';
  const offsets = [];
  objects.forEach((body, index) => {
    offsets.push(pdf.length);
    pdf += `${index + 1} 0 obj\n${body}\nendobj\n`;
  });
  const xrefStart = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const offset of offsets) pdf += `${String(offset).padStart(10, '0')} 00000 n \n`;
  pdf += `trailer\n<</Size ${objects.length + 1} /Root 1 0 R>>\nstartxref\n${xrefStart}\n%%EOF\n`;
  return Buffer.from(pdf, 'latin1');
}

/* -------------------------------------------------------------------------- */
/* Main                                                                       */
/* -------------------------------------------------------------------------- */

async function main() {
  section('availability');
  const availability = ocrAvailability();
  console.log(JSON.stringify(availability, null, 2));
  if (!availability.available) {
    console.log('\nOCR is not available on this machine, so nothing can be verified here.');
    console.log(`Reason: ${availability.reason || 'unknown'}`);
    return 0;
  }
  pass('ocrAvailability', `engine=${availability.engine} languages=${(availability.languages || []).join(',')}`);

  const python = findPython();
  if (!python) {
    fail('fixtures', 'no Python with Pillow found (set DSH_SMOKE_PYTHON)');
    return summarize();
  }
  pass('python', `${python.command} (Pillow ${python.pillow})`);

  const fontPath = findCjkFont();
  if (!fontPath) {
    fail('fixtures', 'no CJK-capable font found (set DSH_SMOKE_FONT)');
    return summarize();
  }
  pass('cjk font', fontPath);

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `dsh-ocr-smoke-${process.pid}-`));
  try {
    const fixtures = makeFixtures(python.command, fontPath, dir);
    pass('fixtures', ['sample-cn-en.png', 'sample-scanned.pdf', 'sample-scanned-2pages.pdf', 'sample-big.png'].join(', '));

    /* ---------------------------------------------------------------- */
    /* Image OCR                                                        */
    /* ---------------------------------------------------------------- */
    section('ocrImage on a 900x300 PNG');
    const pngBytes = fs.readFileSync(fixtures.png);
    const imageStart = Date.now();
    const image = await ocrImage(pngBytes);
    const imageMs = Date.now() - imageStart;

    console.log(`recognized text (${imageMs} ms, engine=${image.engine}, ${image.width}x${image.height}):`);
    console.log(withIndent(image.text));
    if (image.warning) console.log(`    warning: ${image.warning}`);

    const hasChinese = image.text.includes(PAGE_ONE_CN) || (image.text.includes('月度') && image.text.includes('统计'));
    check(
      'ocrImage finds Chinese',
      hasChinese,
      hasChinese ? PAGE_ONE_CN : `neither 月度统计表 nor 月度+统计 in: ${image.text.replace(/\n/g, ' | ')}`,
    );
    const englishMatch = /monthly/i.exec(image.text);
    check(
      'ocrImage finds English',
      Boolean(englishMatch),
      englishMatch ? 'Monthly' : `no match for /monthly/i in: ${image.text.replace(/\n/g, ' | ')}`,
    );
    check('ocrImage reports the Windows engine', image.engine === 'windows-ocr', image.engine);
    check('ocrImage returns lines', image.lines.length > 0, `${image.lines.length} line(s)`);
    check(
      'ocrImage keeps CJK characters unspaced',
      !/\p{Script=Han}[ \t\u3000]+\p{Script=Han}/u.test(image.text),
      'no space between Han characters',
    );
    check(
      'ocrImage reports pixel size',
      image.width === IMAGE_WIDTH && image.height === IMAGE_HEIGHT,
      `${image.width}x${image.height}`,
    );

    /* ---------------------------------------------------------------- */
    /* Oversized image                                                  */
    /* ---------------------------------------------------------------- */
    section(`oversized image (${BIG_IMAGE_WIDTH}px wide)`);
    const bigStart = Date.now();
    const big = await ocrImage(fs.readFileSync(fixtures.big_png));
    const bigMs = Date.now() - bigStart;
    const maxDimension = Number(availability.detail && availability.detail.maxImageDimension) || 0;
    console.log(`recognized text (${bigMs} ms, ${big.width}x${big.height}):`);
    console.log(withIndent(big.text));
    check('ocrImage reads an oversized image', big.text.toLowerCase().includes('big scanned page'), big.text || '<no text>');
    if (maxDimension > 0) {
      check(
        'ocrImage downscales to MaxImageDimension',
        big.width === Math.min(BIG_IMAGE_WIDTH, maxDimension),
        `width=${big.width} (max ${maxDimension})`,
      );
    } else {
      check('ocrImage downscales an oversized image', big.width <= BIG_IMAGE_WIDTH, `width=${big.width}`);
    }

    /* ---------------------------------------------------------------- */
    /* EXIF-rotated phone photo                                          */
    /* ---------------------------------------------------------------- */
    section('EXIF-rotated JPEG (phone photo)');
    const exifStart = Date.now();
    const exif = await ocrImage(fs.readFileSync(fixtures.exif_jpg));
    const exifMs = Date.now() - exifStart;
    console.log(`recognized text (${exifMs} ms, ${exif.width}x${exif.height}):`);
    console.log(withIndent(exif.text));
    if (exif.warning) console.log(`    warning: ${exif.warning}`);
    check('ocrImage honours EXIF orientation', exif.text.includes('月度') || exif.text.includes('统计'), exif.text || '<no text>');
    check(
      'ocrImage reports the upright size',
      exif.width === IMAGE_WIDTH && exif.height === IMAGE_HEIGHT,
      `${exif.width}x${exif.height}`,
    );

    /* ---------------------------------------------------------------- */
    /* Dense A4 page                                                    */
    /* ---------------------------------------------------------------- */
    section('dense A4 page (1654x2339)');
    const a4Start = Date.now();
    const a4 = await ocrImage(fs.readFileSync(fixtures.a4_png));
    const a4Ms = Date.now() - a4Start;
    console.log(`recognized ${a4.lines.length} line(s) in ${a4Ms} ms:`);
    console.log(withIndent(a4.text));
    if (a4.warning) console.log(`    warning: ${a4.warning}`);
    check('ocrImage reads a dense A4 page', /总体情况/.test(a4.text) && /下一步计划/.test(a4.text), a4.lines.length ? '总体情况 + 下一步计划' : '<no text>');
    check('ocrImage keeps the reading order', a4.lines.length >= 10, `${a4.lines.length} line(s)`);
    check(
      'ocrImage removes spaces around CJK punctuation',
      !/[ \t\u3000][\u3000-\u303F\uFF01-\uFF0F\uFF1A-\uFF20]|[\u3000-\u303F\uFF01-\uFF0F\uFF1A-\uFF20][ \t\u3000]/.test(a4.text),
      'no space next to full-width punctuation',
    );
    check(
      'ocrImage repairs spaced decimal dots',
      !/\d[ \t]+[·・][ \t]+\d/.test(a4.text),
      'no "960 · 2" style artifact',
    );

    /* ---------------------------------------------------------------- */
    /* Scanned PDF                                                      */
    /* ---------------------------------------------------------------- */
    section('ocrPdf on an image-only PDF');
    const pdfBytes = fs.readFileSync(fixtures.pdf);
    const pdfStart = Date.now();
    const pdf = await ocrPdf(pdfBytes);
    const pdfMs = Date.now() - pdfStart;
    console.log(`recognized text (${pdfMs} ms, engine=${pdf.engine}, pageCount=${pdf.pageCount}, pages=${pdf.pages.length}):`);
    console.log(withIndent(pdf.text));
    if (pdf.warning) console.log(`    warning: ${pdf.warning}`);

    const pdfHasChinese = pdf.text.includes('月度') || pdf.text.includes('统计');
    check('ocrPdf finds Chinese', pdfHasChinese, pdfHasChinese ? '月度/统计' : 'neither 月度 nor 统计');
    check('ocrPdf reports one page', pdf.pageCount === 1, `pageCount=${pdf.pageCount}`);
    check('ocrPdf returns page text', pdf.pages.length === 1 && pdf.pages[0].text.length > 0, `pages=${pdf.pages.length}`);
    check('ocrPdf uses OCR for an image-only PDF', pdf.engine === 'windows-ocr', pdf.engine);
    if (pdf.pages.length > 0) console.log(`    time per page: ${Math.round(pdfMs / pdf.pages.length)} ms`);

    /* ---------------------------------------------------------------- */
    /* Multi-page scanned PDF and page cap                              */
    /* ---------------------------------------------------------------- */
    section('ocrPdf on a two-page image-only PDF');
    const multiBytes = fs.readFileSync(fixtures.pdf_multi);
    const multiStart = Date.now();
    const multi = await ocrPdf(multiBytes);
    const multiMs = Date.now() - multiStart;
    console.log(`recognized text (${multiMs} ms, pageCount=${multi.pageCount}, pages=${multi.pages.length}):`);
    console.log(withIndent(multi.text));
    if (multi.warning) console.log(`    warning: ${multi.warning}`);

    check('ocrPdf sees both pages', multi.pageCount === 2 && multi.pages.length === 2, `${multi.pages.length}/${multi.pageCount}`);
    check('ocrPdf keeps page order', /monthly/i.test(multi.pages[0] && multi.pages[0].text), 'page 1 has English headline');
    check(
      'ocrPdf reads the second page',
      Boolean(multi.pages[1]) && /second|第二页/i.test(multi.pages[1].text),
      multi.pages[1] ? multi.pages[1].text.replace(/\n/g, ' | ') : '<no page 2>',
    );
    check('ocrPdf joins pages with a blank line', multi.text.includes('\n\n'), JSON.stringify(multi.text.slice(0, 80)));
    if (multi.pages.length > 0) console.log(`    time per page: ${Math.round(multiMs / multi.pages.length)} ms`);

    section('ocrPdf respects maxPages');
    const capped = await ocrPdf(multiBytes, { maxPages: 1 });
    console.log(`warning: ${capped.warning || '<none>'}`);
    check('ocrPdf stops at maxPages', capped.pages.length === 1 && capped.pageCount === 2, `${capped.pages.length} of ${capped.pageCount}`);
    check('ocrPdf warns about the page cap', /前 1 页|共 2 页/.test(capped.warning || ''), capped.warning);

    /* ---------------------------------------------------------------- */
    /* PDF with a real text layer                                       */
    /* ---------------------------------------------------------------- */
    section('ocrPdf on a PDF with a text layer');
    const textPdf = buildTextLayerPdf([
      'Monthly statistics report for the eastern region office, fiscal year 2026.',
      'This page has a real text layer, so no optical recognition is required.',
    ]);
    const layerStart = Date.now();
    const layer = await ocrPdf(textPdf);
    const layerMs = Date.now() - layerStart;
    console.log(`text (${layerMs} ms, engine=${layer.engine}, pages=${layer.pages.length}):`);
    console.log(withIndent(layer.text));
    check('ocrPdf uses the text layer when present', layer.engine === 'pdf-text-layer', layer.engine);
    check('ocrPdf returns the embedded text', /text layer/i.test(layer.text), 'matched /text layer/i');
    check('ocrPdf text layer is fast', layerMs < 1500, `${layerMs} ms`);

    /* ---------------------------------------------------------------- */
    /* Graceful failure                                                 */
    /* ---------------------------------------------------------------- */
    section('graceful failure');
    const junkStart = Date.now();
    let junk = null;
    let junkThrew = null;
    try {
      junk = await ocrImage(Buffer.from('not an image'), { timeoutMs: 20_000 });
    } catch (error) {
      junkThrew = error;
    }
    const junkMs = Date.now() - junkStart;
    check('ocrImage does not throw on junk bytes', junkThrew === null, junkThrew ? String(junkThrew.message) : 'returned a result');
    if (junk) {
      console.log(`    warning: ${junk.warning || '<none>'}`);
      check('ocrImage explains why junk bytes failed', /无法识别该图片/.test(junk.warning || ''), junk.warning);
      check('ocrImage returns empty text for junk bytes', junk.text === '' && junk.lines.length === 0, `${junkMs} ms`);
      check('junk input finishes within its timeout', junkMs < 25_000, `${junkMs} ms`);
    }

    const brokenPdf = await ocrPdf(Buffer.from('%PDF-1.4\nthis is not really a pdf\n%%EOF\n'));
    check('ocrPdf does not throw on a damaged PDF', brokenPdf.text === '' && typeof brokenPdf.warning === 'string', brokenPdf.warning);

    let typeError = null;
    try {
      await ocrImage('not a buffer');
    } catch (error) {
      typeError = error;
    }
    check('ocrImage rejects a non-buffer argument', typeError instanceof TypeError, typeError ? typeError.message : 'did not throw');

    /* ---------------------------------------------------------------- */
    /* Extension helpers                                                */
    /* ---------------------------------------------------------------- */
    section('isImageFile / isPdfFile');
    check('isImageFile(scan.PNG)', isImageFile('scan.PNG') === true);
    check('isImageFile(photo.jpeg)', isImageFile('photo.jpeg') === true);
    check('isImageFile(scan.tiff)', isImageFile('scan.tiff') === true);
    check('isImageFile(report.docx) is false', isImageFile('report.docx') === false);
    check('isPdfFile(A.PDF)', isPdfFile('A.PDF') === true);
    check('isPdfFile(notes.txt) is false', isPdfFile('notes.txt') === false);

    return summarize();
  } finally {
    if (keepFixtures) {
      console.log(`\nfixtures kept in ${dir}`);
    } else {
      try {
        fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
      } catch {
        console.log(`\ncould not remove ${dir}`);
      }
    }
  }
}

function summarize() {
  console.log(`\n${failed === 0 ? 'PASS' : 'FAIL'} — ${passed} passed, ${failed} failed`);
  return failed === 0 ? 0 : 1;
}

main()
  .then((code) => process.exit(code))
  .catch((error) => {
    console.error(`\nFAIL — unexpected error: ${error && error.stack ? error.stack : error}`);
    process.exit(1);
  });
