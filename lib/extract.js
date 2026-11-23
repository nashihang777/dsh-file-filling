/**
 * Text and structure extraction for templates, requirements and references.
 *
 * DOCX/XLSX use the plugin's own parsers; PDF uses the bundled lightweight
 * extractor. Legacy `.doc`/`.rtf` and images get a best-effort fallback with an
 * explicit warning instead of silently pretending the file was understood.
 */
import { readDocx } from './docx.js'
import { readXlsx } from './xlsx.js'
import { extractPdfText } from './pdf-text.js'
import { extensionOf } from './constants.js'

const TEXT_LIMIT = 400_000

function decodeText(buffer) {
  let text = Buffer.from(buffer).toString('utf8')
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1)
  return text
}

function stripHtml(html) {
  return String(html)
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|h[1-6]|li|tr)>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

function decodeRtf(rtf) {
  return String(rtf)
    .replace(/\\'([0-9a-fA-F]{2})/g, (_, hex) => Buffer.from([parseInt(hex, 16)]).toString('latin1'))
    .replace(/\\u(-?\d+)\??/g, (_, code) => String.fromCharCode(Number(code) < 0 ? Number(code) + 65536 : Number(code)))
    .replace(/\\par[d]?/g, '\n')
    .replace(/\\[a-zA-Z]+-?\d* ?/g, '')
    .replace(/[{}]/g, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

/** Best-effort text from a legacy binary .doc (Word 97-2003). */
function extractLegacyDoc(buffer) {
  const bytes = Buffer.from(buffer)
  const chunks = []
  let current = []
  const flush = () => {
    if (current.length >= 2) {
      const text = current.join('').trim()
      if (text.length >= 2) chunks.push(text)
    }
    current = []
  }
  // UTF-16LE runs: printable CJK / Latin / punctuation.
  for (let index = 0; index + 1 < bytes.length; index += 2) {
    const code = bytes[index] | (bytes[index + 1] << 8)
    const printable = code === 0x09 || code === 0x0a || code === 0x0d
      || (code >= 0x20 && code <= 0x7e)
      || (code >= 0x4e00 && code <= 0x9fff)
      || (code >= 0x3000 && code <= 0x303f)
      || (code >= 0xff00 && code <= 0xffef)
    if (printable) current.push(String.fromCharCode(code))
    else flush()
  }
  flush()
  const text = chunks
    .filter(chunk => /[\u4e00-\u9fffA-Za-z]{2}/.test(chunk))
    .join('\n')
    .slice(0, TEXT_LIMIT)
  return text
}

/**
 * Extract text from an uploaded file.
 * @returns {{ text: string, warning?: string, extractor: string }}
 */
export function extractText(buffer, fileName) {
  const ext = extensionOf(fileName)
  const data = Buffer.from(buffer)
  try {
    if (ext === 'docx' || ext === 'docm') {
      const parsed = readDocx(data)
      return { text: parsed.text.slice(0, TEXT_LIMIT), warning: parsed.warning, extractor: 'docx' }
    }
    if (ext === 'xlsx' || ext === 'xlsm') {
      const parsed = readXlsx(data)
      return { text: parsed.text.slice(0, TEXT_LIMIT), warning: parsed.warning, extractor: 'xlsx' }
    }
    if (ext === 'pdf') {
      const parsed = extractPdfText(data)
      const text = String(parsed.text ?? '').slice(0, TEXT_LIMIT)
      let warning = parsed.warning
      if (text.trim() === '' && warning === undefined) warning = 'PDF 中没有可提取的文本（可能是扫描件），请粘贴关键内容作为补充'
      return { text, warning, extractor: 'pdf' }
    }
    if (ext === 'txt' || ext === 'md' || ext === 'csv' || ext === 'json' || ext === 'log' || ext === 'yaml' || ext === 'yml') {
      return { text: decodeText(data).slice(0, TEXT_LIMIT), extractor: 'text' }
    }
    if (ext === 'html' || ext === 'htm') {
      return { text: stripHtml(decodeText(data)).slice(0, TEXT_LIMIT), extractor: 'html' }
    }
    if (ext === 'rtf') {
      return { text: decodeRtf(decodeText(data)).slice(0, TEXT_LIMIT), warning: 'RTF 文本为简化提取，复杂格式可能丢失', extractor: 'rtf' }
    }
    if (ext === 'doc') {
      const text = extractLegacyDoc(data)
      return {
        text,
        warning: text.trim() === ''
          ? '旧版 .doc 无法可靠提取文本，请另存为 .docx 后重新上传'
          : '旧版 .doc 为近似提取，建议另存为 .docx 后重新上传',
        extractor: 'doc-legacy',
      }
    }
    if (['png', 'jpg', 'jpeg', 'webp', 'bmp', 'tif', 'tiff', 'gif'].includes(ext)) {
      return { text: '', warning: '图片文件暂不做本地 OCR，请把图中的关键内容粘贴为参考信息', extractor: 'image' }
    }
    return { text: decodeText(data).slice(0, 100_000), warning: `未识别的文件类型 .${ext}，按纯文本读取`, extractor: 'raw' }
  } catch (error) {
    return { text: '', warning: `解析失败：${String(error?.message ?? error)}`, extractor: 'failed' }
  }
}

const PLACEHOLDER_PATTERNS = [
  /\{\{[^{}\n]{1,80}\}\}/g,
  /\$\{[^{}\n]{1,80}\}/g,
  /<<[^<>\n]{1,80}>>/g,
  /【[^【】\n]{1,40}】/g,
]

/** Detect likely placeholders in extracted text. */
export function detectPlaceholders(text) {
  const found = new Set()
  const value = String(text ?? '')
  for (const pattern of PLACEHOLDER_PATTERNS) {
    pattern.lastIndex = 0
    for (const match of value.matchAll(pattern)) found.add(match[0])
  }
  return [...found].slice(0, 200)
}

function capBlocks(blocks, max = 1200) {
  if (!Array.isArray(blocks)) return []
  return blocks.slice(0, max)
}

/**
 * Parse a template file into the structure the model and preview need.
 * @returns {{
 *   kind: 'docx'|'xlsx'|'other',
 *   text: string,
 *   blocks: any[],
 *   sheets: any[],
 *   placeholders: string[],
 *   warning?: string,
 * }}
 */
export function analyzeTemplate(buffer, fileName) {
  const ext = extensionOf(fileName)
  const data = Buffer.from(buffer)
  if (ext === 'docx' || ext === 'docm') {
    const parsed = readDocx(data)
    return {
      kind: 'docx',
      text: parsed.text.slice(0, TEXT_LIMIT),
      blocks: capBlocks(parsed.blocks),
      sheets: [],
      placeholders: detectPlaceholders(parsed.text),
      warning: parsed.warning,
    }
  }
  if (ext === 'xlsx' || ext === 'xlsm') {
    const parsed = readXlsx(data)
    const texts = []
    for (const sheet of parsed.sheets ?? []) {
      for (const row of sheet.rows ?? []) {
        if (!Array.isArray(row)) continue
        for (const cell of row) {
          if (cell !== null && cell !== undefined && String(cell.value ?? '').trim() !== '') texts.push(String(cell.value))
        }
      }
    }
    return {
      kind: 'xlsx',
      text: parsed.text.slice(0, TEXT_LIMIT),
      blocks: [],
      sheets: parsed.sheets ?? [],
      placeholders: detectPlaceholders(texts.join('\n')),
      warning: parsed.warning,
    }
  }
  const extracted = extractText(data, fileName)
  return {
    kind: 'other',
    text: extracted.text,
    blocks: [],
    sheets: [],
    placeholders: detectPlaceholders(extracted.text),
    warning: extracted.warning,
  }
}

/** Read a generated DOCX/XLSX back into a preview model stored with the version. */
export function buildPreviewModel(filePath, format, readFile) {
  const ext = extensionOf(filePath)
  const buffer = readFile(filePath)
  if (ext === 'docx' || ext === 'doc' || format === 'docx') {
    if (ext === 'doc') {
      const extracted = extractText(buffer, 'file.doc')
      return { kind: 'text', blocks: [], text: extracted.text, warning: extracted.warning }
    }
    const parsed = readDocx(buffer)
    return { kind: 'docx', blocks: parsed.blocks, text: parsed.text, warning: parsed.warning }
  }
  if (ext === 'xlsx' || format === 'xlsx') {
    const parsed = readXlsx(buffer)
    return { kind: 'xlsx', blocks: [], sheets: parsed.sheets, text: parsed.text, warning: parsed.warning }
  }
  return { kind: 'none', blocks: [], text: '', warning: '该格式暂不支持页内预览，请下载查看' }
}
