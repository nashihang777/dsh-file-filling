/** Shared constants for the file-filling workbench. */

export const MARK_CATEGORIES = [
  { id: 'info-error', zh: '信息错误', en: 'Wrong fact', tone: 'error' },
  { id: 'needs-work', zh: '需要改进', en: 'Needs work', tone: 'warn' },
  { id: 'delete', zh: '需要删除', en: 'Remove', tone: 'error' },
  { id: 'format', zh: '格式问题', en: 'Formatting', tone: 'warn' },
  { id: 'table', zh: '表格错误', en: 'Table', tone: 'warn' },
  { id: 'image', zh: '图片错误', en: 'Image', tone: 'warn' },
  { id: 'missing', zh: '内容缺失', en: 'Missing', tone: 'info' },
  { id: 'other', zh: '其他', en: 'Other', tone: 'idle' },
]

export const MARK_CATEGORY_IDS = new Set(MARK_CATEGORIES.map(item => item.id))

export const FORMAT_META = {
  docx: { ext: 'docx', mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', zh: 'Word 文档', en: 'Word document' },
  xlsx: { ext: 'xlsx', mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', zh: 'Excel 表格', en: 'Excel workbook' },
  doc: { ext: 'doc', mime: 'application/msword', zh: 'Word 97-2003', en: 'Word 97-2003' },
  pdf: { ext: 'pdf', mime: 'application/pdf', zh: 'PDF', en: 'PDF' },
}

export const INPUT_KINDS = new Set(['template', 'requirement', 'reference'])

export const MAX_BODY_BYTES = 200 * 1024 * 1024

export function sanitizeFileName(name, fallback = 'file') {
  const base = String(name ?? '')
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_')
    .replace(/\s+/g, ' ')
    .trim()
  const cleaned = base.replace(/^\.+/, '').slice(0, 120)
  return cleaned === '' ? fallback : cleaned
}

export function extensionOf(name) {
  const match = /\.([A-Za-z0-9]{1,8})$/.exec(String(name ?? ''))
  return match === null ? '' : match[1].toLowerCase()
}

export function mimeOf(ext) {
  const meta = FORMAT_META[ext]
  if (meta !== undefined) return meta.mime
  if (ext === 'txt' || ext === 'md' || ext === 'csv') return 'text/plain; charset=utf-8'
  if (ext === 'json') return 'application/json; charset=utf-8'
  if (ext === 'html' || ext === 'htm') return 'text/html; charset=utf-8'
  return 'application/octet-stream'
}

export function clampText(value, max) {
  const text = String(value ?? '')
  return text.length > max ? `${text.slice(0, max)}…` : text
}
