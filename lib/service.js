/**
 * Host service behind the file-filling workbench.
 *
 * One place implements every operation the Client page and the agent tool can
 * call: profiles, template library, filling tasks and their inputs, document
 * generation, review marks, skill maintenance, and local file history.
 */
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs'
import { homedir } from 'node:os'
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path'
import { createHash } from 'node:crypto'
import { openStore, newId, nowIso, snapshotProfile } from './store.js'
import { buildGenerationPrompt, buildParsePrompt, buildRecognitionPrompt, buildSkillProposalPrompt } from './prompts.js'
import { addNode, branchLeaf, chooseBranch, emptyHistory, isAncestor, nodeOf, timelineView, tipOf } from './history.js'

/** Loaded lazily so a host without the OCR helper still fails only on use. */
async function loadOcr() {
  try {
    return await import('./ocr.js')
  } catch (error) {
    throw new Error(`本地 OCR 模块不可用：${String(error?.message ?? error)}`)
  }
}
import { analyzeTemplate, extractText } from './extract.js'
import { buildDocx, fillDocxTemplate, readDocx } from './docx.js'
import { applyDocxEdits } from './docx-edit.js'
import { PICK_TITLES, dialogAvailability, normalizePickKind, openDirectoryInFileManager, pickFileWithDialog } from './dialog.js'
import { fillXlsxTemplate, readXlsx } from './xlsx.js'
import { convertDocument, converterAvailability, writeHtmlDoc } from './convert.js'
import {
  FORMAT_META,
  MARK_CATEGORIES,
  MARK_CATEGORY_IDS,
  MAX_BODY_BYTES,
  clampText,
  extensionOf,
  mimeOf,
  sanitizeFileName,
} from './constants.js'

const APP_VERSION = '0.11.5'

/** Portable profile file identity; bump PROFILE_FORMAT_VERSION on a breaking change. */
const PROFILE_FORMAT_ID = 'dsh-file-filling-profile'
const PROFILE_FORMAT_VERSION = 1
const MAX_TEXT_STORE = 180_000
const MAX_PREVIEW_TEXT = 150_000
const MAX_PREVIEW_BLOCKS = 1400

function asString(value, max = 20_000) {
  return String(value ?? '').replace(/\u0000/g, '').slice(0, max)
}

function asStringArray(value, max = 60, itemMax = 500) {
  if (!Array.isArray(value)) return []
  return value
    .slice(0, max)
    .map(item => asString(item, itemMax).trim())
    .filter(item => item !== '')
}

function numberOr(value, fallback, min, max) {
  const parsed = Number(value)
  if (!Number.isFinite(parsed)) return fallback
  return Math.max(min, Math.min(max, parsed))
}

function sha256(buffer) {
  return createHash('sha256').update(buffer).digest('hex')
}

function relativeTo(root, target) {
  return relative(root, target).split(sep).join('/')
}

function inside(root, target) {
  const base = resolve(root)
  const value = resolve(target)
  return value === base || value.startsWith(base + sep)
}

function formatList(value) {
  const allowed = new Set(['docx', 'doc', 'pdf', 'xlsx'])
  const input = Array.isArray(value)
    ? value
    : (value !== null && typeof value === 'object' ? Object.entries(value).filter(([, on]) => on === true).map(([key]) => key) : [])
  return [...new Set(input.map(item => String(item)).filter(item => allowed.has(item)))]
}

function markLabel(category) {
  return MARK_CATEGORIES.find(item => item.id === category)?.zh ?? category
}

function stripFences(text) {
  const value = String(text ?? '').trim()
  if (!value.startsWith('```')) return value
  return value.replace(/^```[a-zA-Z]*\s*/, '').replace(/```\s*$/, '').trim()
}

export function parseModelJson(raw) {
  const text = stripFences(raw)
  const attempts = [text]
  const first = text.indexOf('{')
  const last = text.lastIndexOf('}')
  if (first >= 0 && last > first) attempts.push(text.slice(first, last + 1))
  for (const attempt of attempts) {
    const cleaned = attempt.replace(/,\s*([}\]])/g, '$1')
    try {
      const parsed = JSON.parse(cleaned)
      if (parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed
    } catch { /* try the next shape */ }
  }
  throw new Error(`模型没有返回可解析的 JSON。原始输出开头：${text.slice(0, 300)}`)
}

function localParse(text, kind) {
  const lines = String(text ?? '')
    .split(/\n+/)
    .map(line => line.replace(/\s+/g, ' ').trim())
    .filter(line => line.length >= 4)
  const summary = lines.slice(0, 3).join(' ').slice(0, 260) || '（没有可提取的文本）'
  const keyPoints = lines.filter(line => line.length >= 8 && line.length <= 240).slice(0, 18)
  const dataPoints = lines.filter(line => /\d/.test(line) && line.length <= 240).slice(0, 14)
  return {
    status: 'local',
    summary,
    keyPoints,
    requirements: kind === 'requirement' ? keyPoints.slice(0, 10) : [],
    dataPoints,
    style: [],
    constraints: [],
    risks: ['未调用模型解析：以下内容由本地规则粗略提取，请核对'],
    textExcerpt: clampText(text, 1200),
  }
}

/** Build a preview from a generated file. */
function previewFromBuffer(buffer, ext) {
  try {
    if (ext === 'docx') {
      const parsed = readDocx(buffer)
      return {
        kind: 'docx',
        blocks: parsed.blocks.slice(0, MAX_PREVIEW_BLOCKS),
        text: clampText(parsed.text, MAX_PREVIEW_TEXT),
        warning: parsed.warning,
      }
    }
    if (ext === 'xlsx') {
      const parsed = readXlsx(buffer)
      return {
        kind: 'xlsx',
        blocks: [],
        sheets: (parsed.sheets ?? []).slice(0, 12),
        text: clampText(parsed.text, MAX_PREVIEW_TEXT),
        warning: parsed.warning,
      }
    }
    if (ext === 'pdf') {
      const parsed = extractText(buffer, 'preview.pdf')
      return { kind: 'text', blocks: [], text: clampText(parsed.text, MAX_PREVIEW_TEXT), warning: parsed.warning }
    }
  } catch (error) {
    return { kind: 'none', blocks: [], text: '', warning: `预览解析失败：${String(error?.message ?? error)}` }
  }
  return { kind: 'none', blocks: [], text: '', warning: '该格式暂不支持页内预览' }
}

function findPreviewBlock(preview, blockId) {
  if (preview === null || preview === undefined) return null
  const visit = (node) => {
    if (node === null || typeof node !== 'object') return null
    if (Array.isArray(node)) {
      for (const item of node) {
        const found = visit(item)
        if (found !== null) return found
      }
      return null
    }
    if (node.id === blockId && typeof node.text === 'string') return node
    for (const value of Object.values(node)) {
      const found = visit(value)
      if (found !== null) return found
    }
    return null
  }
  return visit(preview)
}

function normalizePreview(preview) {
  if (preview === null || typeof preview !== 'object') return { kind: 'none', blocks: [], text: '' }
  const sheets = Array.isArray(preview.sheets) ? preview.sheets.slice(0, 12) : []
  const blocks = Array.isArray(preview.blocks) ? preview.blocks.slice(0, MAX_PREVIEW_BLOCKS) : []
  // Lose `kind` and the client silently falls back to a flat text dump of every
  // sheet, which reads as one table with no borders. Infer it from the payload so a
  // caller that forgets the field cannot degrade the preview.
  const kind = preview.kind ?? (sheets.length > 0 ? 'xlsx' : (blocks.length > 0 ? 'docx' : 'none'))
  return {
    kind,
    blocks,
    sheets,
    text: clampText(preview.text, MAX_PREVIEW_TEXT),
    warning: preview.warning,
  }
}

function normalizeDocument(raw) {
  const container = raw?.document ?? raw
  const blocks = []
  const pushBlock = (block) => {
    if (blocks.length >= 500 || block === null || typeof block !== 'object') return
    const type = String(block.type ?? '')
    if (type === 'table') {
      const header = Array.isArray(block.header) ? block.header.map(cell => asString(cell, 2000)) : null
      const rows = (Array.isArray(block.rows) ? block.rows : [])
        .slice(0, 200)
        .map(row => (Array.isArray(row) ? row.slice(0, 30).map(cell => asString(cell, 2000)) : []))
      if ((header !== null && header.length > 0) || rows.length > 0) blocks.push({ type: 'table', header, rows })
      return
    }
    if (type === 'bullet' || type === 'number') {
      const items = asStringArray(block.items, 200, 2000)
      if (items.length > 0) blocks.push({ type, items })
      return
    }
    if (type === 'pageBreak') {
      blocks.push({ type: 'pageBreak' })
      return
    }
    const text = asString(block.text, 20_000).trim()
    if (text === '') return
    if (type === 'title') blocks.push({ type: 'title', text })
    else if (type === 'heading') blocks.push({ type: 'heading', level: Math.max(1, Math.min(3, Number(block.level) || 1)), text })
    else if (type === 'quote') blocks.push({ type: 'quote', text })
    else if (type === 'note') blocks.push({ type: 'note', text })
    else blocks.push({ type: 'p', text })
  }
  for (const block of Array.isArray(container?.blocks) ? container.blocks : []) pushBlock(block)
  const title = asString(container?.title ?? '', 500).trim()
  if (title !== '' && (blocks.length === 0 || blocks[0].type !== 'title')) blocks.unshift({ type: 'title', text: title })
  if (blocks.length === 0) throw new Error('模型返回的文档没有可写入的内容')
  return { title: title !== '' ? title : '文档', blocks }
}

export class FileFillingService {
  constructor({ dataDir, config = {}, getLlm, getDefaultSelection, onSkillsChanged }) {
    this.store = openStore(dataDir)
    this.config = config
    this.dataDir = dataDir
    this.getLlm = getLlm
    this.getDefaultSelection = getDefaultSelection
    this.onSkillsChanged = onSkillsChanged
    this.jobs = new Map()
    this.modelTimeoutMs = numberOr(config.modelTimeoutMs, 600_000, 30_000, 1_800_000)
    this.removeLegacyCopies()
  }

  /**
   * v1 stored template copies and input copies inside the data directory. v2
   * keeps only the user's own paths, so those copies are removed once on upgrade
   * (generated output files are untouched).
   */
  removeLegacyCopies() {
    const migration = this.store.migration
    if (migration?.changed !== true) return
    const templateCopies = migration.templateCopies ?? []
    const inputCopies = migration.inputCopies ?? []
    // Only touch what v1 actually copied; a cleanup that found nothing must not
    // delete directories a v2 database never uses.
    if (templateCopies.length > 0) {
      try {
        const templatesDir = join(this.dataDir, 'templates')
        if (existsSync(templatesDir)) rmSync(templatesDir, { recursive: true, force: true })
      } catch { /* keep going: a locked file must not block activation */ }
    }
    if (inputCopies.length > 0) {
      try {
        const tasksDir = join(this.dataDir, 'tasks')
        if (existsSync(tasksDir)) {
          for (const entry of readdirSync(tasksDir, { withFileTypes: true })) {
            if (!entry.isDirectory()) continue
            const inputsDir = join(tasksDir, entry.name, 'inputs')
            if (existsSync(inputsDir)) rmSync(inputsDir, { recursive: true, force: true })
          }
        }
      } catch { /* keep going */ }
    }
    if (templateCopies.length === 0 && inputCopies.length === 0) return
    this.store.audit('store.migrate.v2', `已删除 v1 遗留的模板与输入文件副本（${templateCopies.length + inputCopies.length} 个）；插件现在只按你指定的位置读取文件`)
    this.save()
  }

  get db() {
    return this.store.db
  }

  save() {
    this.store.save()
  }

  // ---------------------------------------------------------------- profiles

  listProfiles() {
    return Object.values(this.db.profiles)
      .sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)))
      .map(profile => snapshotProfile(profile))
  }

  createProfile(payload = {}) {
    const name = asString(payload.name, 120).trim()
    if (name === '') throw new Error('请填写档案名称')
    const at = nowIso()
    const profile = {
      id: newId('p'),
      name,
      role: asString(payload.role, 200).trim(),
      organization: asString(payload.organization, 200).trim(),
      background: asString(payload.background, 4000).trim(),
      responsibilities: asString(payload.responsibilities, 2000).trim(),
      style: asString(payload.style, 2000).trim(),
      constraints: asStringArray(payload.constraints, 40, 400),
      version: 1,
      history: [],
      createdAt: at,
      updatedAt: at,
    }
    this.db.profiles[profile.id] = profile
    this.store.audit('profile.create', `${profile.id} ${profile.name}`)
    this.save()
    return { ok: true, profileId: profile.id, snapshot: this.snapshot() }
  }

  updateProfile(profileId, payload = {}) {
    const profile = this.db.profiles[profileId]
    if (profile === undefined) throw new Error('档案不存在')
    const previous = snapshotProfile(profile)
    if (payload.name !== undefined) {
      const name = asString(payload.name, 120).trim()
      if (name === '') throw new Error('档案名称不能为空')
      profile.name = name
    }
    if (payload.role !== undefined) profile.role = asString(payload.role, 200).trim()
    if (payload.organization !== undefined) profile.organization = asString(payload.organization, 200).trim()
    if (payload.background !== undefined) profile.background = asString(payload.background, 4000).trim()
    if (payload.responsibilities !== undefined) profile.responsibilities = asString(payload.responsibilities, 2000).trim()
    if (payload.style !== undefined) profile.style = asString(payload.style, 2000).trim()
    if (payload.constraints !== undefined) profile.constraints = asStringArray(payload.constraints, 40, 400)
    profile.version = (profile.version ?? 1) + 1
    profile.updatedAt = nowIso()
    profile.history = Array.isArray(profile.history) ? profile.history : []
    profile.history.push({ at: profile.updatedAt, version: previous.version, snapshot: previous })
    if (profile.history.length > 30) profile.history.splice(0, profile.history.length - 30)
    this.store.audit('profile.update', `${profile.id} v${profile.version}`)
    this.save()
    return { ok: true, profileId, version: profile.version, snapshot: this.snapshot() }
  }

  deleteProfile(profileId) {
    const profile = this.db.profiles[profileId]
    if (profile === undefined) throw new Error('档案不存在')
    const used = Object.values(this.db.tasks).filter(task => task.profileId === profileId)
    if (used.length > 0) throw new Error(`该档案正被 ${used.length} 个填写任务使用，请先在这些任务中更换档案`)
    delete this.db.profiles[profileId]
    this.store.audit('profile.delete', `${profileId} ${profile.name}`)
    this.save()
    return { ok: true, snapshot: this.snapshot() }
  }

  /**
   * The portable profile format.
   *
   * A profile file is plain JSON so it can be moved between machines, pasted
   * into a ticket, or kept in version control. It carries only the fields the
   * user typed: no ids, no timestamps, no version counters.
   */
  static get PROFILE_FORMAT() {
    return { format: PROFILE_FORMAT_ID, version: PROFILE_FORMAT_VERSION }
  }

  /** Build the portable document for one profile. */
  profileDocument(profile) {
    return {
      format: PROFILE_FORMAT_ID,
      version: PROFILE_FORMAT_VERSION,
      profile: {
        name: profile.name,
        role: profile.role ?? '',
        organization: profile.organization ?? '',
        background: profile.background ?? '',
        responsibilities: profile.responsibilities ?? '',
        style: profile.style ?? '',
        constraints: Array.isArray(profile.constraints) ? [...profile.constraints] : [],
      },
    }
  }

  exportProfile(profileId) {
    const profile = this.db.profiles[profileId]
    if (profile === undefined) throw new Error('档案不存在')
    const document = this.profileDocument(profile)
    this.store.audit('profile.export', `${profileId} ${profile.name}`)
    this.save()
    return {
      ok: true,
      fileName: `${sanitizeFileName(profile.name, 'profile')}.profile.json`,
      json: JSON.stringify(document, null, 2),
      document,
    }
  }

  /** Export every profile as one bundle, for moving a whole machine. */
  exportAllProfiles() {
    const profiles = Object.values(this.db.profiles).map(profile => this.profileDocument(profile).profile)
    return {
      ok: true,
      fileName: 'profiles.json',
      json: JSON.stringify({ format: PROFILE_FORMAT_ID, version: PROFILE_FORMAT_VERSION, profiles }, null, 2),
      count: profiles.length,
    }
  }

  /**
   * Parse one profile file into a normalized payload.
   * Accepts the documented wrapper, a bare profile object, or a bundle with
   * `profiles: [...]`; validates and reports what it found.
   */
  parseProfileDocument(raw) {
    let value = raw
    if (typeof raw === 'string') {
      const text = raw.trim()
      if (text === '') throw new Error('文件内容为空')
      try {
        value = JSON.parse(text)
      } catch (error) {
        throw new Error(`不是有效的 JSON：${String(error?.message ?? error)}`)
      }
    }
    if (value === null || typeof value !== 'object' || Array.isArray(value)) {
      throw new Error('档案文件必须是 JSON 对象')
    }
    if (value.format !== undefined && value.format !== PROFILE_FORMAT_ID) {
      throw new Error(`不是本插件的档案文件（format=${String(value.format)}）`)
    }
    if (value.version !== undefined) {
      const version = Number(value.version)
      if (!Number.isFinite(version) || version < 1) throw new Error('档案文件的 version 字段不合法')
      if (version > PROFILE_FORMAT_VERSION) {
        throw new Error(`档案文件版本 ${version} 高于本插件支持的 ${PROFILE_FORMAT_VERSION}，请升级插件`)
      }
    }
    const entries = Array.isArray(value.profiles)
      ? value.profiles
      : (value.profile !== undefined ? [value.profile] : [value])
    if (entries.length === 0) throw new Error('档案文件里没有档案')
    if (entries.length > 50) throw new Error('一次最多导入 50 个档案')
    return entries.map((entry, index) => {
      if (entry === null || typeof entry !== 'object' || Array.isArray(entry)) {
        throw new Error(`第 ${index + 1} 个档案不是 JSON 对象`)
      }
      const name = asString(entry.name, 120).trim()
      if (name === '') throw new Error(`第 ${index + 1} 个档案缺少 name（档案名称）`)
      const constraints = Array.isArray(entry.constraints)
        ? asStringArray(entry.constraints, 40, 400)
        : (typeof entry.constraints === 'string' ? asStringArray(entry.constraints.split(/\n+/), 40, 400) : [])
      return {
        name,
        role: asString(entry.role, 200).trim(),
        organization: asString(entry.organization, 200).trim(),
        background: asString(entry.background, 4000).trim(),
        responsibilities: asString(entry.responsibilities, 2000).trim(),
        style: asString(entry.style, 2000).trim(),
        constraints,
      }
    })
  }

  /** A name that does not collide with an existing profile. */
  uniqueProfileName(name) {
    const taken = new Set(Object.values(this.db.profiles).map(profile => String(profile.name)))
    if (!taken.has(name)) return name
    for (let index = 2; index < 100; index += 1) {
      const candidate = `${name} (${index})`
      if (!taken.has(candidate)) return candidate
    }
    return `${name} ${Date.now()}`
  }

  createProfileFrom(entry, { source = 'import', rename = true } = {}) {
    const at = nowIso()
    const name = rename ? this.uniqueProfileName(entry.name) : entry.name
    const profile = {
      id: newId('p'),
      name,
      role: entry.role ?? '',
      organization: entry.organization ?? '',
      background: entry.background ?? '',
      responsibilities: entry.responsibilities ?? '',
      style: entry.style ?? '',
      constraints: Array.isArray(entry.constraints) ? [...entry.constraints] : [],
      version: 1,
      history: [],
      source,
      createdAt: at,
      updatedAt: at,
    }
    this.db.profiles[profile.id] = profile
    return profile
  }

  /**
   * Import profiles from a JSON file path or from pasted JSON text.
   * Files are read where they live; nothing is copied into the plugin.
   */
  importProfiles(payload = {}) {
    let text
    let sourceLabel = '粘贴内容'
    if (typeof payload.path === 'string' && payload.path.trim() !== '') {
      const file = this.resolveLocalFile(payload.path, { allowedExt: ['json'] })
      text = this.readLocalFile(file.path).toString('utf8')
      sourceLabel = file.path
    } else if (typeof payload.json === 'string' && payload.json.trim() !== '') {
      text = payload.json
    } else if (payload.profile !== undefined || payload.profiles !== undefined) {
      text = JSON.stringify(payload)
      sourceLabel = '请求体'
    } else {
      throw new Error('没有收到档案内容：请指定 .json 文件或粘贴 JSON')
    }
    const entries = this.parseProfileDocument(text)
    if (payload.dryRun === true) {
      return { ok: true, dryRun: true, profiles: entries, count: entries.length, source: sourceLabel }
    }
    const imported = entries.map(entry => this.createProfileFrom(entry, { source: sourceLabel }))
    this.store.audit('profile.import', `${imported.length} 个档案 <- ${sourceLabel}`)
    this.save()
    return {
      ok: true,
      imported: imported.map(profile => ({ id: profile.id, name: profile.name })),
      count: imported.length,
      renamed: imported.some((profile, index) => profile.name !== entries[index].name),
      snapshot: this.snapshot(),
    }
  }

  /** Copy a profile so it can be tweaked without touching the original. */
  duplicateProfile(profileId, payload = {}) {
    const profile = this.db.profiles[profileId]
    if (profile === undefined) throw new Error('档案不存在')
    const requested = asString(payload.name, 120).trim()
    const base = requested !== '' ? requested : `${profile.name} 副本`
    const copy = this.createProfileFrom({
      name: base,
      role: profile.role,
      organization: profile.organization,
      background: profile.background,
      responsibilities: profile.responsibilities,
      style: profile.style,
      constraints: profile.constraints,
    }, { source: `copy:${profileId}` })
    copy.copiedFrom = profileId
    this.store.audit('profile.duplicate', `${profile.id} -> ${copy.id} ${copy.name}`)
    this.save()
    return { ok: true, profileId: copy.id, name: copy.name, snapshot: this.snapshot() }
  }

  // ------------------------------------------------------------- local files

  /**
   * Resolve one path the user chose on this machine.
   *
   * Nothing here is ever copied into the plugin data directory: templates,
   * requirement files and reference files are read from where they live, at the
   * moment they are used.
   */
  resolveLocalFile(inputPath, { allowedExt } = {}) {
    const raw = asString(inputPath, 4096).trim()
    if (raw === '') throw new Error('请提供文件的绝对路径')
    if (!isAbsolute(raw)) throw new Error('请提供绝对路径，例如 C:\\资料\\月报模板.docx')
    let info
    try {
      info = statSync(raw)
    } catch {
      throw new Error(`文件不存在或无法访问：${raw}`)
    }
    if (!info.isFile()) throw new Error(`这不是一个文件：${raw}`)
    if (info.size === 0) throw new Error(`文件是空的：${raw}`)
    if (info.size > MAX_BODY_BYTES) throw new Error('文件超过 200 MB 限制')
    const ext = extensionOf(raw)
    if (Array.isArray(allowedExt) && allowedExt.length > 0 && !allowedExt.includes(ext)) {
      throw new Error(`不支持的文件类型 .${ext}；可用：${allowedExt.map(item => `.${item}`).join('、')}`)
    }
    return { path: raw, name: basename(raw), ext, size: info.size, mtimeMs: info.mtimeMs }
  }

  /**
   * Ask the operating system for one file and return its absolute path. The
   * dialog is the user's own choice, so the path needs no further confirmation;
   * `kind` only selects the filter shown.
   */
  async pickFile({ kind = 'input', title } = {}) {
    const chosen = normalizePickKind(kind)
    const result = await pickFileWithDialog({
      kind: chosen,
      title: typeof title === 'string' && title.trim() !== '' ? title.trim() : PICK_TITLES[chosen],
    })
    if (result.ok === true) {
      this.store.audit('dialog.pickFile', `${chosen} ${basename(result.path)}`)
      this.save()
      return { ok: true, path: result.path, kind: chosen }
    }
    if (result.canceled === true) return { ok: false, canceled: true }
    return { ok: false, error: result.error, unavailable: result.unavailable === true }
  }

  /**
   * Open a task's generated-files folder in the OS file manager.
   *
   * The path is derived from the task id inside the data directory, never from
   * caller input, so this cannot be used to browse arbitrary locations. The
   * folder holds the working copy (`work/current.*`) and every historical
   * snapshot (`history/<node>.*`).
   */
  openTaskDirectory(taskId) {
    const task = this.getTask(taskId)
    const paths = this.workPaths(task)
    mkdirSync(paths.dir, { recursive: true })
    const opened = openDirectoryInFileManager(paths.dir)
    this.store.audit('task.openDir', `${taskId} ${task.name}`)
    this.save()
    return { ...opened, kind: 'task', label: task.name }
  }

  /** Open the plugin's whole data directory, for the Settings card. */
  openDataDirectory() {
    mkdirSync(this.dataDir, { recursive: true })
    const opened = openDirectoryInFileManager(this.dataDir)
    return { ...opened, kind: 'data', label: 'dataDir' }
  }

  /** Read a template from the user's own location and describe it, without storing anything. */
  inspectTemplatePath(inputPath) {
    const file = this.resolveLocalFile(inputPath, { allowedExt: ['docx', 'xlsx'] })
    let analyzed
    try {
      analyzed = analyzeTemplate(readFileSync(file.path), file.name)
    } catch (error) {
      throw new Error(`无法读取模板：${String(error?.message ?? error)}`)
    }
    return {
      ok: true,
      path: file.path,
      name: file.name,
      kind: analyzed.kind,
      size: file.size,
      updatedAt: new Date(file.mtimeMs).toISOString(),
      placeholders: analyzed.placeholders,
      preview: clampText(analyzed.text, 4000),
      warnings: analyzed.warning ? [analyzed.warning] : [],
    }
  }

  /** One directory level for the in-page file picker (absolute local paths only). */
  listDirectory(inputPath) {
    const home = homedir()
    const raw = asString(inputPath, 4096).trim()
    const target = raw === '' ? home : (isAbsolute(raw) ? raw : resolve(raw))
    let info
    try {
      info = statSync(target)
    } catch {
      throw new Error(`目录不存在：${target}`)
    }
    if (!info.isDirectory()) throw new Error(`不是目录：${target}`)
    const entries = []
    for (const item of readdirSync(target, { withFileTypes: true })) {
      if (item.name.startsWith('.') || item.name === 'node_modules') continue
      const child = join(target, item.name)
      let size = 0
      if (item.isFile()) {
        try { size = statSync(child).size } catch { continue }
      }
      entries.push({
        name: item.name,
        path: child,
        isDir: item.isDirectory(),
        size,
        ext: item.isFile() ? extensionOf(item.name) : '',
      })
    }
    entries.sort((a, b) => (a.isDir === b.isDir ? a.name.localeCompare(b.name, 'zh-CN') : a.isDir ? -1 : 1))
    const parent = dirname(target)
    return {
      ok: true,
      path: target,
      parent: parent === target ? '' : parent,
      home,
      entries: entries.slice(0, 500),
      truncated: entries.length > 500,
    }
  }

  // ------------------------------------------------------------------- tasks

  createTask(payload = {}) {
    const name = asString(payload.name, 160).trim()
    if (name === '') throw new Error('请填写任务名称')
    const categoryId = asString(payload.categoryId, 80) || 'general'
    const category = this.db.categories.find(item => item.id === categoryId)
    if (category === undefined) throw new Error('任务类别不存在')
    const profileId = asString(payload.profileId, 80)
    if (profileId !== '' && this.db.profiles[profileId] === undefined) throw new Error('档案不存在')
    const at = nowIso()
    const task = {
      id: newId('task'),
      name,
      categoryId,
      profileId,
      status: 'draft',
      intent: { text: '', principles: '', notes: '' },
      // The file the agent edits: a working copy materialized from the selected
      // timeline node. `tree` is the version DAG; `history` stays the audit log.
      work: null,
      tree: emptyHistory(),
      inputs: [],
      marks: [],
      proposals: [],
      history: [],
      lastJob: null,
      archived: false,
      formats: ['docx', 'pdf', 'doc'],
      createdAt: at,
      updatedAt: at,
    }
    this.db.tasks[task.id] = task
    task.history.push({ at, action: 'task.create', detail: `创建任务「${name}」` })
    this.store.audit('task.create', `${task.id} ${name}`)
    this.save()
    return { ok: true, taskId: task.id, snapshot: this.snapshot(task.id) }
  }

  updateTask(taskId, payload = {}) {
    const task = this.getTask(taskId)
    if (payload.name !== undefined) {
      const name = asString(payload.name, 160).trim()
      if (name === '') throw new Error('任务名称不能为空')
      task.name = name
    }
    if (payload.categoryId !== undefined) {
      const categoryId = asString(payload.categoryId, 80)
      if (!this.db.categories.some(item => item.id === categoryId)) throw new Error('任务类别不存在')
      task.categoryId = categoryId
    }
    if (payload.profileId !== undefined) {
      const profileId = asString(payload.profileId, 80)
      if (profileId !== '' && this.db.profiles[profileId] === undefined) throw new Error('档案不存在')
      task.profileId = profileId
    }
    if (payload.intent !== undefined && payload.intent !== null && typeof payload.intent === 'object') {
      task.intent = {
        text: asString(payload.intent.text, 20_000),
        principles: asString(payload.intent.principles, 10_000),
        notes: asString(payload.intent.notes, 10_000),
      }
    }
    if (payload.formats !== undefined) task.formats = formatList(payload.formats)
    if (payload.status !== undefined) {
      const status = asString(payload.status, 30)
      if (['draft', 'generated', 'reviewed'].includes(status)) task.status = status
    }
    task.updatedAt = nowIso()
    this.store.audit('task.update', taskId)
    this.save()
    return { ok: true, snapshot: this.snapshot(taskId) }
  }

  deleteTask(taskId) {
    const task = this.getTask(taskId)
    const active = [...this.jobs.values()].find(job => job.taskId === taskId && job.status === 'running')
    if (active !== undefined) throw new Error('任务正在生成中，请先取消当前作业')
    delete this.db.tasks[taskId]
    // Files stay on disk on purpose: history is never silently destroyed.
    this.store.audit('task.delete', `${taskId} ${task.name}（输出文件保留在本地）`)
    this.save()
    return { ok: true, snapshot: this.snapshot() }
  }

  /**
   * Archive or restore several tasks at once.
   *
   * Archiving only hides a task from the default list: data, versions and files
   * all stay exactly where they are, so restoring brings it back unchanged.
   */
  archiveTasks(taskIds, archived = true) {
    const ids = Array.isArray(taskIds) ? [...new Set(taskIds.map(String))] : []
    if (ids.length === 0) throw new Error('请先选择任务')
    if (ids.length > 500) throw new Error('一次最多处理 500 个任务')
    const updated = []
    const failed = []
    const at = nowIso()
    for (const id of ids) {
      const task = this.db.tasks[id]
      if (task === undefined) { failed.push({ id, error: '任务不存在' }); continue }
      const running = [...this.jobs.values()].find(job => job.taskId === id && job.status === 'running')
      if (running !== undefined) { failed.push({ id, name: task.name, error: '任务正在生成中，请先取消当前作业' }); continue }
      if (archived === true) {
        task.archived = true
        task.archivedAt = at
      } else {
        task.archived = false
        delete task.archivedAt
      }
      task.updatedAt = at
      task.history.push({
        at,
        action: archived === true ? 'task.archive' : 'task.unarchive',
        detail: archived === true ? '任务已归档' : '任务已取消归档',
      })
      updated.push({ id, name: task.name })
    }
    this.store.audit(archived === true ? 'task.archive' : 'task.unarchive', `${updated.length} 个任务${failed.length > 0 ? `，${failed.length} 个失败` : ''}`)
    this.save()
    return { ok: true, updated, failed, snapshot: this.snapshot() }
  }

  /** Delete several tasks at once, reporting per-task failures instead of aborting. */
  deleteTasks(taskIds) {
    const ids = Array.isArray(taskIds) ? [...new Set(taskIds.map(String))] : []
    if (ids.length === 0) throw new Error('请先选择任务')
    if (ids.length > 500) throw new Error('一次最多处理 500 个任务')
    const deleted = []
    const failed = []
    for (const id of ids) {
      const task = this.db.tasks[id]
      if (task === undefined) { failed.push({ id, error: '任务不存在' }); continue }
      const running = [...this.jobs.values()].find(job => job.taskId === id && job.status === 'running')
      if (running !== undefined) { failed.push({ id, name: task.name, error: '任务正在生成中，请先取消当前作业' }); continue }
      delete this.db.tasks[id]
      deleted.push({ id, name: task.name })
      // Files stay on disk on purpose: history is never silently destroyed.
      this.store.audit('task.delete', `${id} ${task.name}（输出文件保留在本地）`)
    }
    if (deleted.length > 0) this.save()
    return { ok: true, deleted, failed, snapshot: this.snapshot() }
  }

  addTaskTemplate(taskId, payload = {}) {
    const task = this.getTask(taskId)
    const file = this.resolveLocalFile(payload.path, { allowedExt: ['docx', 'xlsx'] })
    if (!Array.isArray(task.templates)) task.templates = []
    if (task.templates.some(item => item.path.toLowerCase() === file.path.toLowerCase())) {
      throw new Error('这个模板已经在任务中了')
    }
    let analyzed
    try {
      analyzed = analyzeTemplate(readFileSync(file.path), file.name)
    } catch (error) {
      throw new Error(`无法读取模板：${String(error?.message ?? error)}`)
    }
    const template = {
      id: newId('tpl'),
      path: file.path,
      name: file.name,
      ext: file.ext,
      primary: task.templates.length === 0,
      addedAt: nowIso(),
    }
    task.templates.push(template)
    // The original template is always the start of the timeline; a template
    // added later becomes a new node on whatever version is checked out.
    const isFirst = task.tree.rootId === null || task.tree.rootId === undefined
    const node = this.commitNode(task, {
      buffer: readFileSync(file.path),
      ext: file.ext,
      parentId: isFirst ? null : (task.tree.selectedId ?? task.tree.rootId),
      kind: isFirst ? 'template' : 'template-switch',
      summary: isFirst ? `初始模板：${file.name}` : `改用模板：${file.name}`,
      changes: [],
      notes: [],
      meta: { originPath: file.path, templateId: template.id },
    })
    if (isFirst) task.status = 'draft'
    if (!Array.isArray(task.formats) || task.formats.length === 0) {
      task.formats = file.ext === 'xlsx' ? ['xlsx', 'pdf'] : ['docx', 'pdf', 'doc']
    }
    if (file.ext === 'xlsx') task.formats = (task.formats ?? []).filter(item => item !== 'docx' && item !== 'doc')
    task.work = { ...(task.work ?? {}), kind: file.ext, originPath: file.path }
    task.updatedAt = nowIso()
    task.history.push({ at: task.updatedAt, action: 'task.template.add', detail: `指定模板 ${file.name}（${file.path}）` })
    this.store.audit('task.template.add', `${taskId} ${file.name}`)
    this.save()
    return {
      ok: true,
      template,
      nodeId: node.id,
      placeholders: analyzed.placeholders,
      warning: analyzed.warning,
      snapshot: this.snapshot(taskId),
    }
  }

  removeTaskTemplate(taskId, templateRefId) {
    const task = this.getTask(taskId)
    const removed = (task.templates ?? []).find(item => item.id === templateRefId)
    if (removed === undefined) throw new Error('模板不在任务中')
    task.templates = task.templates.filter(item => item.id !== templateRefId)
    if (removed.primary === true && task.templates.length > 0) task.templates[0].primary = true
    task.updatedAt = nowIso()
    task.history.push({ at: task.updatedAt, action: 'task.template.remove', detail: `不再使用模板 ${removed.name}` })
    this.save()
    return { ok: true, snapshot: this.snapshot(taskId) }
  }

  setPrimaryTemplate(taskId, templateRefId) {
    const task = this.getTask(taskId)
    if (!(task.templates ?? []).some(item => item.id === templateRefId)) throw new Error('该模板不在任务中')
    for (const item of task.templates) item.primary = item.id === templateRefId
    task.updatedAt = nowIso()
    this.save()
    return { ok: true, snapshot: this.snapshot(taskId) }
  }

  /** Describe one template the task points at, on demand. */
  inspectTaskTemplate(taskId, templateRefId) {
    const task = this.getTask(taskId)
    const template = (task.templates ?? []).find(item => item.id === templateRefId)
    if (template === undefined) throw new Error('模板不在任务中')
    return this.inspectTemplatePath(template.path)
  }

  addTaskInput(taskId, payload = {}) {
    const task = this.getTask(taskId)
    const kind = asString(payload.kind, 20)
    if (!['requirement', 'reference'].includes(kind)) throw new Error('输入类型必须是 requirement 或 reference')
    const file = this.resolveLocalFile(payload.path, {
      allowedExt: ['docx', 'xlsx', 'pdf', 'txt', 'md', 'csv', 'json', 'html', 'htm', 'rtf', 'doc', 'log', 'yaml', 'yml'],
    })
    let warning
    try {
      const extracted = extractText(readFileSync(file.path), file.name)
      warning = extracted.warning
    } catch (error) {
      warning = `读取文件失败：${String(error?.message ?? error)}`
    }
    const at = nowIso()
    const input = {
      id: newId('in'),
      kind,
      name: asString(payload.name, 200).trim() || file.name,
      path: file.path,
      hasFile: true,
      manual: false,
      ext: file.ext,
      size: file.size,
      addedAt: at,
      warning,
      parsed: null,
    }
    task.inputs.push(input)
    task.updatedAt = at
    task.history.push({ at, action: 'task.input.add', detail: `指定${kind === 'requirement' ? '填写要求' : '参考信息'} ${file.name}（${file.path}）` })
    this.store.audit('task.input.add', `${taskId} ${file.name}`)
    this.save()
    return { ok: true, inputId: input.id, warning, snapshot: this.snapshot(taskId) }
  }

  addTaskText(taskId, payload = {}) {
    const task = this.getTask(taskId)
    const kind = asString(payload.kind, 20)
    if (!['requirement', 'reference'].includes(kind)) throw new Error('输入类型必须是 requirement 或 reference')
    const text = asString(payload.text, 200_000).trim()
    if (text === '') throw new Error('内容为空')
    const at = nowIso()
    const input = {
      id: newId('in'),
      kind,
      name: asString(payload.name, 200).trim() || (kind === 'requirement' ? '粘贴的填写要求' : '粘贴的参考内容'),
      path: '',
      hasFile: false,
      manual: true,
      ext: 'txt',
      size: Buffer.byteLength(text, 'utf8'),
      addedAt: at,
      text: clampText(text, MAX_TEXT_STORE),
      warning: undefined,
      parsed: null,
    }
    task.inputs.push(input)
    task.updatedAt = at
    task.history.push({ at, action: 'task.input.add', detail: `粘贴${kind === 'requirement' ? '填写要求' : '参考内容'}「${input.name}」` })
    this.save()
    return { ok: true, inputId: input.id, snapshot: this.snapshot(taskId) }
  }

  removeTaskInput(taskId, inputId) {
    const task = this.getTask(taskId)
    const input = task.inputs.find(item => item.id === inputId)
    if (input === undefined) throw new Error('输入不存在')
    task.inputs = task.inputs.filter(item => item.id !== inputId)
    task.updatedAt = nowIso()
    task.history.push({ at: task.updatedAt, action: 'task.input.remove', detail: `移除「${input.name}」` })
    this.save()
    return { ok: true, snapshot: this.snapshot(taskId) }
  }

  /** Extract the text one input currently contributes, reading the file from its own location. */
  inputText(input) {
    if (input.manual === true) return String(input.text ?? '')
    if (typeof input.path !== 'string' || input.path === '') {
      throw new Error(`「${input.name}」没有指定文件位置，请重新选择文件`)
    }
    const extracted = extractText(this.readLocalFile(input.path), input.name)
    input.warning = extracted.warning
    return String(extracted.text ?? '')
  }

  readLocalFile(inputPath) {
    this.resolveLocalFile(inputPath)
    return readFileSync(inputPath)
  }

  async parseInput(taskId, inputId, options = {}) {
    const task = this.getTask(taskId)
    const input = task.inputs.find(item => item.id === inputId)
    if (input === undefined) throw new Error('输入不存在')
    const text = this.inputText(input).trim()
    if (text === '') throw new Error('这个文件没有可解析的文本，请粘贴关键内容')
    const category = this.db.categories.find(item => item.id === task.categoryId)
    const profile = this.db.profiles[task.profileId] ?? null
    const prompt = buildParsePrompt({
      fileName: input.manual === true ? input.name : basename(input.path || input.name),
      kind: input.kind,
      text,
      task: { name: task.name, categoryName: category?.name ?? '' },
      profile,
    })
    let parsed
    try {
      const model = await this.callModel({
        system: prompt.system,
        user: prompt.user,
        maxTokens: 4000,
        temperature: 0.1,
        timeoutMs: Math.min(this.modelTimeoutMs, 240_000),
        purpose: 'file-filling-parse',
      })
      const json = parseModelJson(model.text)
      parsed = {
        status: 'parsed',
        summary: asString(json.summary, 2000),
        keyPoints: asStringArray(json.keyPoints, 60),
        requirements: asStringArray(json.requirements, 60),
        dataPoints: asStringArray(json.dataPoints, 80, 800),
        style: asStringArray(json.style, 30),
        constraints: asStringArray(json.constraints, 30),
        risks: asStringArray(json.risks, 30),
        textExcerpt: asString(json.textExcerpt, 2000),
        provider: model.provider,
        model: model.model,
        at: nowIso(),
      }
    } catch (error) {
      parsed = { ...localParse(text, input.kind), warning: String(error?.message ?? error) }
    }
    if (options.persist !== false) {
      input.parsed = parsed
      task.updatedAt = nowIso()
      task.history.push({ at: task.updatedAt, action: 'task.input.parse', detail: `解析「${input.name}」（${parsed.status}）` })
      this.save()
    }
    return { ok: true, parsed, snapshot: this.snapshot(taskId) }
  }

  async parseAllInputs(taskId) {
    const task = this.getTask(taskId)
    const results = []
    for (const input of task.inputs) {
      try {
        const result = await this.parseInput(taskId, input.id)
        results.push({ inputId: input.id, ok: true, status: result.parsed?.status })
      } catch (error) {
        results.push({ inputId: input.id, ok: false, error: String(error?.message ?? error) })
      }
    }
    return { ok: true, results, snapshot: this.snapshot(taskId) }
  }

  // -------------------------------------------------------------- generation

  startGeneration(taskId, payload = {}) {
    const task = this.getTask(taskId)
    if (task.profileId === '' || this.db.profiles[task.profileId] === undefined) throw new Error('请先为任务选择填写人档案（Profile）')
    const category = this.db.categories.find(item => item.id === task.categoryId)
    if (category === undefined) throw new Error('任务类别已被删除，请重新选择')
    if (this.currentSkill(category.skillId) === null) throw new Error('该任务类别没有可用的 Skill')
    const parent = this.selectedNode(task)
    if (parent === null) throw new Error('请先指定模板文件：时间轴需要一个起点')
    const active = [...this.jobs.values()].find(job => job.taskId === taskId && job.status === 'running')
    if (active !== undefined) throw new Error('这个任务已经在生成中')
    const primaryFormat = (parent.files ?? []).find(file => file.primary === true)?.format === 'xlsx' ? 'xlsx' : 'docx'
    const requested = payload.formats !== undefined ? formatList(payload.formats) : (Array.isArray(task.formats) ? task.formats : [])
    const formats = new Set(requested.length > 0 ? requested : ['docx', 'pdf', 'doc'])
    formats.add(primaryFormat)
    if (primaryFormat === 'xlsx') {
      // An Excel workbook has no legacy Word equivalent; PDF is the printable form.
      formats.delete('docx')
      formats.delete('doc')
    } else {
      formats.delete('xlsx')
    }
    const job = {
      id: newId('job'),
      type: 'generate',
      taskId,
      parentNodeId: parent.id,
      status: 'running',
      stage: '准备材料',
      progress: 4,
      startedAt: nowIso(),
      finishedAt: null,
      error: null,
      result: null,
      cancelRequested: false,
      controller: new AbortController(),
    }
    this.jobs.set(job.id, job)
    task.lastJob = { id: job.id, type: 'generate', status: 'running', stage: job.stage, at: job.startedAt }
    task.updatedAt = job.startedAt
    this.save()
    this.runGeneration(job, task, { formats: [...formats], note: asString(payload.note, 4000) }).catch(error => {
      const cancelled = job.cancelRequested === true || job.status === 'cancelled'
      job.status = cancelled ? 'cancelled' : 'error'
      job.stage = cancelled ? '已取消' : '失败'
      job.error = cancelled ? null : String(error?.message ?? error)
      job.finishedAt = nowIso()
      task.lastJob = { id: job.id, type: 'generate', status: job.status, stage: job.stage, error: job.error, at: job.finishedAt }
      task.history.push({ at: job.finishedAt, action: cancelled ? 'task.generate.cancelled' : 'task.generate.failed', detail: cancelled ? '用户取消生成' : job.error })
      this.store.audit(cancelled ? 'task.generate.cancelled' : 'task.generate.failed', `${taskId} ${job.error ?? ''}`)
      this.save()
    })
    return { ok: true, jobId: job.id, snapshot: this.snapshot(taskId) }
  }

    /**
   * One editing session: read the working file, let the agent rewrite it, write
   * the result back into the same working file, and snapshot that as a new node
   * whose parent is the version that was checked out.
   */
  async runGeneration(job, task, { formats, note }) {
    const category = this.db.categories.find(item => item.id === task.categoryId)
    if (category === undefined) throw new Error('任务类别已不存在，请重新选择类别')
    const skill = this.currentSkill(category.skillId)
    if (skill === null) throw new Error('该任务类别没有可用的 Skill')
    const profile = this.db.profiles[task.profileId] ?? null
    const parent = this.selectedNode(task)
    if (parent === null) throw new Error('请先指定模板文件：时间轴需要一个起点')

    job.stage = '打开工作文件'
    job.progress = 8
    const paths = this.workPaths(task)
    const workPath = this.materializeWork(task, parent)

    let analyzed
    try {
      analyzed = analyzeTemplate(readFileSync(workPath), basename(workPath))
    } catch (error) {
      throw new Error(`工作文件不可读：${workPath}（${String(error?.message ?? error)}）`)
    }
    const primaryTemplate = {
      id: parent.id,
      name: parent.files?.find(file => file.primary === true)?.name ?? basename(workPath),
      kind: analyzed.kind,
      fileName: basename(workPath),
      placeholders: analyzed.placeholders,
      blocks: analyzed.blocks,
      sheets: analyzed.sheets,
      text: analyzed.text,
    }
    const requirements = (task.inputs ?? []).filter(item => item.kind === 'requirement')
    const references = (task.inputs ?? []).filter(item => item.kind === 'reference')
    const marks = (task.marks ?? []).filter(mark => mark.nodeId === parent.id)
    const sequence = Object.keys(task.tree?.nodes ?? {}).length + 1
    const parentSequence = parent.meta?.sequence ?? 1

    const materialOf = (item) => {
      if (item.parsed !== null && item.parsed !== undefined) {
        return { name: item.name, kind: item.kind, parsed: item.parsed }
      }
      let excerpt = ''
      if (item.manual === true) excerpt = String(item.text ?? '')
      else {
        try { excerpt = this.inputText(item) } catch { excerpt = '' }
      }
      return {
        name: item.name,
        kind: item.kind,
        parsed: { status: 'raw', summary: '', textExcerpt: clampText(excerpt, 4000) },
      }
    }

    job.stage = '组织填写材料'
    job.progress = 14
    const prompt = buildGenerationPrompt({
      task,
      category,
      skill,
      profile,
      primaryTemplate,
      otherTemplates: [],
      requirements: requirements.map(materialOf),
      references: references.map(materialOf),
      previous: {
        number: parentSequence,
        at: parent.at,
        summary: parent.summary,
        changes: parent.changes ?? [],
        docText: parent.preview?.text ?? '',
      },
      marks: marks.map(mark => ({ ...mark, categoryLabel: markLabel(mark.category) })),
      formats,
      versionNumber: sequence,
    })

    job.stage = '模型正在填写（这可能需要一会儿）'
    job.progress = 30
    const model = await this.callModel({
      system: prompt.system,
      user: prompt.user,
      maxTokens: numberOr(this.db.settings.maxOutputTokens, 16000, 1000, 64000),
      temperature: 0.2,
      purpose: 'file-filling-generate',
      signal: job.controller?.signal,
    })
    if (job.cancelRequested === true) throw new Error('已取消')

    job.stage = '写回工作文件'
    job.progress = 66
    const json = parseModelJson(model.text)
    const summary = asString(json.summary, 4000).trim() || `在版本 ${parentSequence} 上完成一次填写`
    const changes = asStringArray(json.changes, 50, 1000)
    const notes = asStringArray(json.notes, 50, 1000)
    const requestedMode = asString(json.mode, 30).trim()
    const hasPlaceholders = (primaryTemplate.placeholders ?? []).length > 0
    const hasEdits = Array.isArray(json.edits) && json.edits.length > 0
    const mode = primaryTemplate.kind === 'xlsx' || requestedMode === 'xlsx-fill'
      ? 'xlsx-fill'
      : requestedMode === 'docx-edit'
        ? 'docx-edit'
        : hasEdits && !hasPlaceholders
          ? 'docx-edit'
          : requestedMode === 'docx-fill' || (hasPlaceholders && Array.isArray(json.fills) && json.fills.length > 0)
            ? 'docx-fill'
            : 'document'
    if (primaryTemplate.kind === 'xlsx' && mode !== 'xlsx-fill') {
      throw new Error('工作文件是 Excel，但模型没有返回单元格填写值；请重试')
    }

    const warnings = []
    let buffer = readFileSync(workPath)
    let primaryFormat = paths.kind
    if (mode === 'xlsx-fill') {
      const cells = (Array.isArray(json.cells) ? json.cells : [])
        .slice(0, 2000)
        .map(cell => ({ sheet: Math.max(0, Number(cell?.sheet) || 0), cell: String(cell?.cell ?? '').trim(), value: cell?.value ?? '' }))
        .filter(cell => /^[A-Za-z]{1,3}[1-9]\d{0,4}$/.test(cell.cell))
      if (cells.length === 0) throw new Error('模型没有返回任何单元格填写值')
      const bySheet = new Map()
      for (const cell of cells) {
        if (!bySheet.has(cell.sheet)) bySheet.set(cell.sheet, [])
        bySheet.get(cell.sheet).push(cell)
      }
      let filledBuffer = buffer
      for (const [sheetIndex, group] of [...bySheet.entries()].sort((a, b) => a[0] - b[0])) {
        const filled = fillXlsxTemplate(filledBuffer, sheetIndex, group.map(cell => ({ cell: cell.cell, value: cell.value })))
        filledBuffer = filled.buffer
        if (Array.isArray(filled.missed) && filled.missed.length > 0) {
          warnings.push(`工作表 ${sheetIndex + 1} 有 ${filled.missed.length} 个单元格没有写入：${filled.missed.slice(0, 10).join('、')}`)
        }
      }
      buffer = filledBuffer
      primaryFormat = 'xlsx'
    } else if (mode === 'docx-fill') {
      const fills = (Array.isArray(json.fills) ? json.fills : [])
        .slice(0, 500)
        .map(item => ({ find: asString(item?.find, 500), replace: asString(item?.replace, 20_000) }))
        .filter(item => item.find !== '')
      if (fills.length === 0) throw new Error('模型没有返回任何占位符替换值')
      const filled = fillDocxTemplate(buffer, fills)
      if (filled.total === 0) {
        if (Array.isArray(json.document?.blocks) && json.document.blocks.length > 0) {
          warnings.push('工作文件里没有匹配到占位符，已改用模型输出的完整文档结构')
          buffer = buildDocx(normalizeDocument(json))
        } else {
          throw new Error('工作文件里没有匹配到任何占位符，请检查模板占位符或重试')
        }
      } else {
        buffer = filled.buffer
        if (filled.missed.length > 0) warnings.push(`以下占位符没有匹配到：${filled.missed.slice(0, 12).join('、')}`)
      }
    } else if (mode === 'docx-edit') {
      job.stage = '按模板位置填写'
      job.progress = 72
      const edits = (Array.isArray(json.edits) ? json.edits : [])
        .slice(0, 400)
        .map(edit => ({
          target: asString(edit?.target, 40).trim(),
          action: ['set', 'append', 'addRow', 'insertAfter'].includes(asString(edit?.action, 20).trim())
            ? asString(edit?.action, 20).trim()
            : 'set',
          text: asString(edit?.text, 40_000),
          cells: Array.isArray(edit?.cells) ? edit.cells.slice(0, 40).map(cell => asString(cell, 4000)) : undefined,
        }))
        .filter(edit => edit.target !== '')
      if (edits.length === 0) throw new Error('模型没有返回任何可定位的填写项；请重试')
      const edited = applyDocxEdits(buffer, edits)
      if (edited.applied.length === 0) {
        if (Array.isArray(json.document?.blocks) && json.document.blocks.length > 0) {
          warnings.push('没有一项编辑能定位到模板位置，已改用模型输出的完整文档结构（请检查模型返回的 target）')
          buffer = buildDocx(normalizeDocument(json))
        } else {
          throw new Error('没有一项编辑能定位到模板位置，请重试或换一个模板')
        }
      } else {
        buffer = edited.buffer
        if (edited.warning) warnings.push(edited.warning)
        if (edited.missed.length > 0) {
          warnings.push(`以下位置没有写入成功：${edited.missed.slice(0, 12).join('、')}`)
        }
        primaryFormat = 'docx'
      }
    } else {
      job.stage = '生成 Word 文档'
      buffer = buildDocx(normalizeDocument(json))
      primaryFormat = 'docx'
    }
    if (job.cancelRequested === true) throw new Error('已取消')

    job.stage = '保存版本快照'
    job.progress = 82
    const node = this.commitNode(task, {
      buffer,
      ext: primaryFormat,
      parentId: parent.id,
      kind: 'fill',
      summary,
      changes,
      notes,
      meta: {
        mode,
        provider: model.provider,
        model: model.model,
        jobId: job.id,
        note: note ?? '',
        sequence,
        edits: mode === 'docx-edit' ? (Array.isArray(json.edits) ? json.edits.length : 0) : undefined,
      },
    })
    const converted = this.attachConvertedFiles(task, node, [...formats].filter(format => format !== primaryFormat))
    warnings.push(...converted.warnings)

    task.updatedAt = nowIso()
    task.lastJob = { id: job.id, type: 'generate', status: 'done', stage: '完成', at: task.updatedAt, nodeId: node.id, sequence }
    task.history.push({
      at: task.updatedAt,
      action: 'task.generate',
      detail: `版本 ${sequence}（${node.files.map(file => file.format).join('、')}）基于版本 ${parentSequence}`,
    })
    this.store.audit('task.generate', `${task.id} node ${node.id} seq ${sequence} from ${parent.id}`)
    job.status = 'done'
    job.stage = '完成'
    job.progress = 100
    job.finishedAt = task.updatedAt
    job.result = {
      nodeId: node.id,
      sequence,
      parentNodeId: parent.id,
      mode,
      formats: node.files.map(file => file.format),
      warnings,
      provider: model.provider,
      model: model.model,
    }
    this.save()
  }

  retryConversion(taskId, nodeId) {
    const task = this.getTask(taskId)
    const node = nodeOf(task.tree, nodeId)
    if (node === null) throw new Error('这个版本不存在')
    const primary = (node.files ?? []).find(file => file.primary === true)
    if (primary === undefined) throw new Error('这个版本没有可转换的主文件')
    const wanted = formatList(task.formats ?? ['docx', 'pdf', 'doc'])
    const have = new Set(node.files.map(file => file.format))
    const missing = []
    if (wanted.includes('pdf') && !have.has('pdf')) missing.push('pdf')
    if (primary.format === 'docx' && wanted.includes('doc') && !have.has('doc')) missing.push('doc')
    if (missing.length === 0) return { ok: true, warnings: [], snapshot: this.snapshot(taskId) }
    const converted = this.attachConvertedFiles(task, node, missing)
    task.updatedAt = nowIso()
    task.history.push({ at: task.updatedAt, action: 'task.convert', detail: `重试转换版本 ${node.meta?.sequence ?? ''}：${missing.join('、')}` })
    this.save()
    return { ok: true, warnings: converted.warnings, snapshot: this.snapshot(taskId) }
  }

  // ------------------------------------------------------------------ review

  addMark(taskId, payload = {}) {
    const task = this.getTask(taskId)
    const targetId = asString(payload.nodeId, 120) || (task.tree.selectedId ?? task.tree.rootId)
    const node = nodeOf(task.tree, targetId)
    if (node === null) throw new Error('请先生成一个版本再批改')
    const blockId = asString(payload.blockId, 120)
    if (blockId === '') throw new Error('缺少标记位置')
    const block = findPreviewBlock(node.preview, blockId)
    if (block === null) throw new Error('标记位置不在当前版本的预览中，请刷新后重试')
    const category = asString(payload.category, 40)
    if (!MARK_CATEGORY_IDS.has(category)) throw new Error('未知的批改类型')
    const text = String(block.text ?? '')
    let start = Math.max(0, Math.min(text.length, Number(payload.start) || 0))
    let end = Math.max(start, Math.min(text.length, Number(payload.end) || text.length))
    let quote = asString(payload.quote, 4000).trim()
    if (quote !== '' && text.includes(quote)) {
      start = text.indexOf(quote)
      end = start + quote.length
    } else if (quote === '') {
      quote = text.slice(start, end)
    }
    const at = nowIso()
    const mark = {
      id: newId('mk'),
      taskId,
      nodeId: node.id,
      blockId,
      start,
      end,
      quote: clampText(quote, 4000),
      category,
      note: asString(payload.note, 4000).trim(),
      status: 'open',
      at,
      proposalId: null,
    }
    task.marks.push(mark)
    task.updatedAt = at
    task.history.push({ at, action: 'review.mark.add', detail: `版本 ${node.meta?.sequence ?? ''} 标记：${markLabel(category)}` })
    this.save()
    return { ok: true, mark, snapshot: this.snapshot(taskId) }
  }

  updateMark(taskId, markId, payload = {}) {
    const task = this.getTask(taskId)
    const mark = task.marks.find(item => item.id === markId)
    if (mark === undefined) throw new Error('标记不存在')
    if (payload.category !== undefined) {
      const category = asString(payload.category, 40)
      if (!MARK_CATEGORY_IDS.has(category)) throw new Error('未知的批改类型')
      mark.category = category
    }
    if (payload.note !== undefined) mark.note = asString(payload.note, 4000).trim()
    mark.at = nowIso()
    task.updatedAt = mark.at
    this.save()
    return { ok: true, snapshot: this.snapshot(taskId) }
  }

  deleteMark(taskId, markId) {
    const task = this.getTask(taskId)
    const mark = task.marks.find(item => item.id === markId)
    if (mark === undefined) throw new Error('标记不存在')
    task.marks = task.marks.filter(item => item.id !== markId)
    task.updatedAt = nowIso()
    task.history.push({ at: task.updatedAt, action: 'review.mark.delete', detail: `删除标记 ${markId}` })
    this.save()
    return { ok: true, snapshot: this.snapshot(taskId) }
  }

  async proposeSkill(taskId, payload = {}) {
    const task = this.getTask(taskId)
    const category = this.db.categories.find(item => item.id === task.categoryId)
    if (category === undefined) throw new Error('任务类别不存在')
    const skill = this.currentSkill(category.skillId)
    if (skill === null) throw new Error('该类别没有可维护的 Skill')
    const targetId = asString(payload.nodeId, 120) || (task.tree.selectedId ?? task.tree.rootId)
    const node = nodeOf(task.tree, targetId)
    if (node === null) throw new Error('没有可批改的版本')
    const selectedIds = new Set(Array.isArray(payload.markIds) ? payload.markIds : [])
    const marks = task.marks.filter(mark => mark.nodeId === node.id
      && (selectedIds.size === 0 || selectedIds.has(mark.id))
      && mark.status !== 'absorbed')
    if (marks.length === 0) throw new Error('当前版本还没有待沉淀的批改标记')
    const existing = task.proposals.filter(item => item.status === 'pending').slice(-1)[0]
    const prompt = buildSkillProposalPrompt({
      skill: { name: this.skillName(category.skillId), content: skill.content, version: skill.version },
      category,
      marks: marks.map(mark => ({ ...mark, categoryLabel: markLabel(mark.category) })),
      task: { name: task.name },
      version: { number: node.meta?.sequence ?? 1, summary: node.summary },
      existingProposal: existing?.content,
    })
    const model = await this.callModel({
      system: prompt.system,
      user: prompt.user,
      maxTokens: 8000,
      temperature: 0.2,
      timeoutMs: Math.min(this.modelTimeoutMs, 300_000),
      purpose: 'file-filling-skill',
    })
    const json = parseModelJson(model.text)
    const content = asString(json.content, 60_000).trim()
    if (content.length < 200) throw new Error('模型返回的 Skill 内容太短，未保存')
    const at = nowIso()
    const proposal = {
      id: newId('sp'),
      taskId,
      categoryId: category.id,
      skillId: category.skillId,
      nodeId: node.id,
      markIds: marks.map(mark => mark.id),
      summary: asString(json.summary, 2000).trim() || '根据批改标记更新技能',
      content,
      at,
      status: 'pending',
      provider: model.provider,
      model: model.model,
    }
    task.proposals.push(proposal)
    task.updatedAt = at
    task.history.push({ at, action: 'review.propose', detail: `生成 Skill 改进建议（${marks.length} 条标记）` })
    this.save()
    return { ok: true, proposal, snapshot: this.snapshot(taskId) }
  }

  applySkillProposal(taskId, proposalId, payload = {}) {
    const task = this.getTask(taskId)
    const proposal = task.proposals.find(item => item.id === proposalId)
    if (proposal === undefined) throw new Error('改进建议不存在')
    if (proposal.status === 'applied') throw new Error('这条建议已经应用过了')
    const skill = this.db.skills[proposal.skillId]
    if (skill === undefined) throw new Error('目标 Skill 不存在')
    const content = asString(payload.content ?? proposal.content, 60_000).trim()
    if (content.length < 100) throw new Error('Skill 内容太短')
    const changelog = asString(payload.changelog, 4000).trim()
      || `根据任务「${task.name}」的 ${proposal.markIds.length} 条批改标记沉淀（${proposal.summary}）`
    const versionNumber = (skill.versions[skill.versions.length - 1]?.version ?? 0) + 1
    const at = nowIso()
    skill.versions.push({
      version: versionNumber,
      content,
      changelog,
      at,
      source: 'review',
      proposalId,
    })
    if (skill.versions.length > 60) skill.versions.splice(0, skill.versions.length - 60)
    skill.updatedAt = at
    proposal.status = 'applied'
    proposal.appliedAt = at
    proposal.appliedVersion = versionNumber
    for (const mark of task.marks) {
      if (proposal.markIds.includes(mark.id)) {
        mark.status = 'absorbed'
        mark.proposalId = proposal.id
      }
    }
    task.updatedAt = at
    task.history.push({ at, action: 'skill.apply', detail: `Skill「${skill.name}」升级到 v${versionNumber}` })
    this.store.audit('skill.apply', `${skill.id} v${versionNumber} from ${taskId}`)
    this.save()
    this.refreshSkills()
    return { ok: true, skillVersion: versionNumber, snapshot: this.snapshot(taskId) }
  }

  // -------------------------------------------------------------- skills/cats

  currentSkill(skillId) {
    return this.store.currentSkill(skillId)
  }

  skillName(skillId) {
    return this.db.skills[skillId]?.name ?? skillId
  }

  refreshSkills() {
    if (typeof this.onSkillsChanged === 'function') {
      try { this.onSkillsChanged() } catch { /* registration is refreshed by the host */ }
    }
  }

  listSkillsForRegistration() {
    return Object.values(this.db.skills).map(skill => {
      const current = this.currentSkill(skill.id)
      return {
        id: skill.id,
        key: skill.key,
        name: skill.name,
        description: skill.description,
        whenToUse: skill.whenToUse,
        version: current?.version ?? 1,
        content: current?.content ?? '',
      }
    })
  }

  updateSkill(skillId, payload = {}) {
    const skill = this.db.skills[skillId]
    if (skill === undefined) throw new Error('Skill 不存在')
    const content = asString(payload.content, 60_000).trim()
    if (content.length < 50) throw new Error('Skill 内容太短')
    if (payload.name !== undefined) {
      const name = asString(payload.name, 160).trim()
      if (name === '') throw new Error('Skill 名称不能为空')
      skill.name = name
    }
    if (payload.description !== undefined) skill.description = asString(payload.description, 2000).trim()
    if (payload.whenToUse !== undefined) skill.whenToUse = asString(payload.whenToUse, 2000).trim()
    const versionNumber = (skill.versions[skill.versions.length - 1]?.version ?? 0) + 1
    const at = nowIso()
    skill.versions.push({
      version: versionNumber,
      content,
      changelog: asString(payload.changelog, 4000).trim() || '手工编辑',
      at,
      source: 'manual',
    })
    if (skill.versions.length > 60) skill.versions.splice(0, skill.versions.length - 60)
    skill.updatedAt = at
    this.store.audit('skill.update', `${skillId} v${versionNumber}`)
    this.save()
    this.refreshSkills()
    return { ok: true, skillVersion: versionNumber, snapshot: this.snapshot() }
  }

  restoreSkill(skillId, version) {
    const skill = this.db.skills[skillId]
    if (skill === undefined) throw new Error('Skill 不存在')
    const target = skill.versions.find(item => item.version === Number(version))
    if (target === undefined) throw new Error('Skill 版本不存在')
    const versionNumber = (skill.versions[skill.versions.length - 1]?.version ?? 0) + 1
    const at = nowIso()
    skill.versions.push({
      version: versionNumber,
      content: target.content,
      changelog: `回溯自 v${target.version}`,
      at,
      source: 'restore',
    })
    skill.updatedAt = at
    this.store.audit('skill.restore', `${skillId} v${versionNumber} <- v${target.version}`)
    this.save()
    this.refreshSkills()
    return { ok: true, skillVersion: versionNumber, snapshot: this.snapshot() }
  }

  createSkill(payload = {}) {
    const name = asString(payload.name, 160).trim()
    if (name === '') throw new Error('请填写技能名称')
    const content = asString(payload.content, 60_000).trim()
    if (content.length < 50) throw new Error('请填写至少 50 字的技能内容')
    const id = `custom-${newId('sk').slice(3)}`
    const at = nowIso()
    const skill = {
      id,
      key: `file-filling-${id}`,
      name,
      description: asString(payload.description, 2000).trim() || `${name}的填写规范`,
      whenToUse: asString(payload.whenToUse, 2000).trim() || `填写${name}类任务时使用`,
      versions: [{ version: 1, content, changelog: '新建技能', at, source: 'manual' }],
      createdAt: at,
      updatedAt: at,
    }
    this.db.skills[id] = skill
    const categoryId = asString(payload.categoryId, 80)
    if (categoryId !== '' && this.db.categories.some(item => item.id === categoryId)) {
      const category = this.db.categories.find(item => item.id === categoryId)
      category.skillId = id
    } else {
      this.db.categories.push({
        id,
        name,
        skillId: id,
        description: skill.description,
        builtin: false,
        createdAt: at,
      })
    }
    this.store.audit('skill.create', `${id} ${name}`)
    this.save()
    this.refreshSkills()
    return { ok: true, skillId: id, snapshot: this.snapshot() }
  }

  createCategory(payload = {}) {
    const name = asString(payload.name, 120).trim()
    if (name === '') throw new Error('请填写类别名称')
    const skillId = asString(payload.skillId, 80)
    if (this.db.skills[skillId] === undefined) throw new Error('请选择一个已有的 Skill')
    const id = asString(payload.id, 80).trim() || `cat-${newId('c').slice(2)}`
    if (this.db.categories.some(item => item.id === id)) throw new Error('类别 id 已存在')
    const at = nowIso()
    this.db.categories.push({
      id,
      name,
      skillId,
      description: asString(payload.description, 1000).trim(),
      builtin: false,
      createdAt: at,
    })
    this.store.audit('category.create', `${id} ${name}`)
    this.save()
    return { ok: true, categoryId: id, snapshot: this.snapshot() }
  }

  deleteCategory(categoryId) {
    const category = this.db.categories.find(item => item.id === categoryId)
    if (category === undefined) throw new Error('类别不存在')
    if (category.builtin === true) throw new Error('内置类别不能删除')
    const used = Object.values(this.db.tasks).filter(task => task.categoryId === categoryId)
    if (used.length > 0) throw new Error(`类别正被 ${used.length} 个任务使用`)
    this.db.categories = this.db.categories.filter(item => item.id !== categoryId)
    this.store.audit('category.delete', categoryId)
    this.save()
    return { ok: true, snapshot: this.snapshot() }
  }

  // ---------------------------------------------------------------- settings

  updateSettings(payload = {}) {
    const settings = this.db.settings
    if (payload.defaultFormats !== undefined) settings.defaultFormats = { ...settings.defaultFormats, ...formatListObject(payload.defaultFormats) }
    if (payload.pdfConverter !== undefined) {
      const value = asString(payload.pdfConverter, 20)
      if (!['auto', 'word', 'soffice', 'off'].includes(value)) throw new Error('未知的转换器设置')
      settings.pdfConverter = value
    }
    if (payload.modelRoute !== undefined && payload.modelRoute !== null) {
      settings.modelRoute = {
        provider: asString(payload.modelRoute.provider, 80),
        model: asString(payload.modelRoute.model, 160),
      }
    }
    if (payload.maxOutputTokens !== undefined) settings.maxOutputTokens = numberOr(payload.maxOutputTokens, 16000, 1000, 64000)
    if (payload.autoParse !== undefined) settings.autoParse = payload.autoParse === true
    this.store.audit('settings.update', JSON.stringify(payload).slice(0, 500))
    this.save()
    return { ok: true, snapshot: this.snapshot() }
  }

  // -------------------------------------------------------------------- jobs

  getJob(jobId) {
    const job = this.jobs.get(jobId)
    if (job === undefined) return { ok: false, error: '作业不存在或已过期' }
    return { ok: true, job: this.publicJob(job) }
  }

  publicJob(job) {
    if (job === null || job === undefined) return null
    const { controller, ...rest } = job
    return { ...rest }
  }

  cancelJob(jobId) {
    const job = this.jobs.get(jobId)
    if (job === undefined) throw new Error('作业不存在')
    if (job.status !== 'running') return { ok: true, job: { ...job } }
    job.cancelRequested = true
    job.status = 'cancelled'
    job.stage = '已取消'
    job.finishedAt = nowIso()
    try { job.controller?.abort(new Error('用户取消生成')) } catch { /* already aborted */ }
    if (job.taskId !== undefined && this.db.tasks[job.taskId] !== undefined) {
      const task = this.db.tasks[job.taskId]
      task.lastJob = { id: job.id, type: job.type, status: 'cancelled', stage: job.stage, at: job.finishedAt }
      task.history.push({ at: job.finishedAt, action: 'task.generate.cancelled', detail: '用户取消生成' })
      this.save()
    }
    return { ok: true, job: { ...job, controller: undefined } }
  }

  activeJobsFor(taskId) {
    return [...this.jobs.values()].filter(job => job.taskId === taskId).map(job => this.publicJob(job))
  }

  // --------------------------------------------------------------- snapshots

    /** Cheap existence probe for a path a task points at (no read, no copy). */
  pathState(target) {
    if (typeof target !== 'string' || target === '') return { exists: false, size: 0 }
    try {
      const info = statSync(target)
      return { exists: info.isFile(), size: info.size }
    } catch {
      return { exists: false, size: 0 }
    }
  }

  snapshot(taskId) {
    const profiles = this.listProfiles()
    const skills = Object.values(this.db.skills).map(skill => {
      const current = this.currentSkill(skill.id)
      return {
        id: skill.id,
        key: skill.key,
        name: skill.name,
        description: skill.description,
        whenToUse: skill.whenToUse,
        categoryIds: this.db.categories.filter(category => category.skillId === skill.id).map(category => category.id),
        current: current === null ? null : {
          version: current.version,
          content: current.content,
          changelog: current.changelog,
          at: current.at,
          source: current.source,
        },
        versions: skill.versions.map(item => ({
          version: item.version,
          at: item.at,
          source: item.source,
          changelog: item.changelog,
        })),
        updatedAt: skill.updatedAt,
      }
    })
    const categories = this.db.categories.map(category => ({
      id: category.id,
      name: category.name,
      skillId: category.skillId,
      skillName: this.skillName(category.skillId),
      description: category.description,
      builtin: category.builtin === true,
      taskCount: Object.values(this.db.tasks).filter(task => task.categoryId === category.id).length,
    }))
    const tasks = Object.values(this.db.tasks)
      .sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)))
      .map(task => this.taskSummary(task))
    const task = taskId !== undefined && this.db.tasks[taskId] !== undefined ? this.taskDetail(this.db.tasks[taskId]) : null
    return {
      ok: true,
      version: APP_VERSION,
      dataDir: this.dataDir,
      settings: this.db.settings,
      profiles,
      categories,
      skills,
      tasks,
      task,
      recognitions: this.listRecognitions(),
      converters: converterAvailability(),
      dialog: dialogAvailability(),
      markCategories: MARK_CATEGORIES,
      activeJob: [...this.jobs.values()].filter(job => job.status === 'running').map(job => this.publicJob(job)),
      serverTime: nowIso(),
    }
  }

  // ------------------------------------------------------------------- files

  getTask(taskId) {
    const task = this.db.tasks[taskId]
    if (task === undefined) throw new Error('任务不存在')
    return task
  }

  /** Resolve a version file by id, refusing anything outside the data directory. */
  resolveNodeFile(fileId) {
    for (const task of Object.values(this.db.tasks)) {
      for (const node of Object.values(task.tree?.nodes ?? {})) {
        const file = (node.files ?? []).find(item => item.id === fileId)
        if (file !== undefined) {
          const absolute = join(this.dataDir, ...file.relPath.split('/'))
          if (!inside(this.dataDir, absolute) || !existsSync(absolute)) throw new Error('文件已不在本地')
          return { absolute, name: file.name, mime: file.mime ?? mimeOf(file.format), size: file.size }
        }
      }
    }
    for (const recognition of Object.values(this.db.recognitions ?? {})) {
      for (const attempt of recognition.attempts ?? []) {
        const file = (attempt.files ?? []).find(item => item.id === fileId)
        if (file !== undefined) {
          const absolute = join(this.dataDir, ...file.relPath.split('/'))
          if (!inside(this.dataDir, absolute) || !existsSync(absolute)) throw new Error('文件已不在本地')
          return { absolute, name: file.name, mime: file.mime ?? mimeOf(file.format), size: file.size }
        }
      }
    }
    throw new Error('文件不存在')
  }

  // -------------------------------------------------------------------- model

  resolveRoute() {
    const configured = this.db.settings.modelRoute ?? {}
    if (configured.provider !== '' && configured.model !== '') return { provider: configured.provider, model: configured.model }
    try {
      const selection = this.getDefaultSelection?.()
      if (selection?.provider && selection?.model) return { provider: selection.provider, model: selection.model }
    } catch { /* no selection */ }
    return null
  }

  async callModel({ system, user, maxTokens = 8000, temperature = 0.2, timeoutMs = this.modelTimeoutMs, purpose = 'file-filling', signal }) {
    const llm = this.getLlm?.()
    if (llm === undefined || llm === null || typeof llm.stream !== 'function') {
      throw new Error('当前 DSH profile 没有提供 llm 服务，无法调用填写模型')
    }
    const route = this.resolveRoute()
    if (route === null) throw new Error('没有可用的默认模型路由，请先在 DSH 设置中选择模型')
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(new Error('模型调用超时')), timeoutMs)
    const onAbort = () => controller.abort(signal?.reason)
    if (signal !== undefined) {
      if (signal.aborted === true) controller.abort(signal.reason)
      else signal.addEventListener('abort', onAbort, { once: true })
    }
    try {
      let text = ''
      let failure = null
      let finishKind = null
      const stream = llm.stream({
        provider: route.provider,
        model: route.model,
        system,
        messages: [{ role: 'user', content: [{ type: 'text', text: user }] }],
        temperature,
        maxTokens,
        purpose,
        signal: controller.signal,
      })
      for await (const chunk of stream) {
        if (chunk.type === 'text-delta') text += chunk.text
        else if (chunk.type === 'finish') {
          finishKind = chunk.reason?.kind ?? null
          if (chunk.reason?.kind === 'error' || chunk.reason?.kind === 'aborted') failure = chunk.reason.failure
        }
      }
      if (failure !== null && failure !== undefined) throw new Error(String(failure.message ?? '模型调用失败'))
      if (finishKind === 'max-tokens') throw new Error('模型输出达到上限被截断，请在设置中提高输出上限或减少材料后重试')
      if (text.trim() === '') throw new Error('模型没有返回内容')
      return { text, provider: route.provider, model: route.model }
    } finally {
      clearTimeout(timer)
      if (signal !== undefined) signal.removeEventListener('abort', onAbort)
    }
  }

  // --------------------------------------------------------------------- tool

  toolOverview() {
    const templateCount = Object.values(this.db.tasks).reduce((total, task) => total + (task.templates ?? []).length, 0)
    return {
      ok: true,
      summary: `文件填写工作台：${Object.keys(this.db.profiles).length} 个档案、${Object.keys(this.db.tasks).length} 个任务、${templateCount} 个模板引用、${Object.keys(this.db.skills).length} 个技能。数据目录：${this.dataDir}`,
      dataDir: this.dataDir,
      profiles: this.listProfiles().map(profile => ({ id: profile.id, name: profile.name, role: profile.role })),
      categories: this.db.categories.map(category => ({ id: category.id, name: category.name, skillId: category.skillId })),
      tasks: Object.values(this.db.tasks).map(task => this.taskSummary(task)),
    }
  }

  toolGetTask(taskId) {
    const task = this.getTask(taskId)
    const category = this.db.categories.find(item => item.id === task.categoryId)
    const profile = this.db.profiles[task.profileId] ?? null
    const skill = category === undefined ? null : this.currentSkill(category.skillId)
    const node = this.selectedNode(task)
    const nodePath = node?.files?.find(file => file.primary === true)
    const workPath = nodePath === undefined ? '' : join(this.dataDir, ...nodePath.relPath.split('/'))
    const previous = node
    const marks = previous === null ? [] : (task.marks ?? []).filter(mark => mark.nodeId === previous.id)
    const brief = [
      `# 填写任务：${task.name}`,
      `类别：${category?.name ?? ''}（${category?.id ?? ''}）`,
      '',
      '## 填写人档案（Profile）',
      profile === null ? '（未选择档案）' : [
        `角色：${profile.role}`,
        `单位/部门：${profile.organization}`,
        `背景：${profile.background}`,
        `职责：${profile.responsibilities}`,
        `风格：${profile.style}`,
        `约束：${(profile.constraints ?? []).join('；')}`,
      ].join('\n'),
      '',
      `## 任务类型规范（Skill v${skill?.version ?? ''}）`,
      skill?.content ?? '（无）',
      '',
      '## 当前工作文件（时间轴上选中的版本）',
      node === null
        ? '（还没有模板，插件无法开始编辑）'
        : `版本序号：${node.meta?.sequence ?? 1}\n版本说明：${node.summary}\n工作文件：${workPath}`,
      '',
      '## 已解析的填写要求与参考信息',
      ...(task.inputs ?? []).map(input => [
        `### ${input.name}（${input.kind}）`,
        input.manual === true ? '' : `路径：${input.path || '（未指定）'}`,
        input.parsed?.summary ?? '',
        ...(input.parsed?.requirements ?? []).map(item => `- ${item}`),
        ...(input.parsed?.dataPoints ?? []).map(item => `- 数据：${item}`),
        ...(input.parsed === null || input.parsed === undefined
          ? (input.manual === true ? [clampText(input.text, 4000)] : ['（尚未解析，生成时插件会读取该文件）'])
          : []),
      ].filter(line => line !== '').join('\n')),
      '',
      '## 用户意向与原则',
      task.intent?.text || '（无）',
      task.intent?.principles ? `原则：${task.intent.principles}` : '',
      '',
      '## 当前版本的批改标记',
      marks.length === 0 ? '（无）' : marks.map(mark => `- [${markLabel(mark.category)}]「${mark.quote}」${mark.note}`).join('\n'),
      '',
      '## 交付方式',
      '直接改写上面的工作文件（覆盖保存），不要另存为其他文件；时间轴会以它为起点生成新版本。',
      `保存后调用 file_filling 工具的 action="submit_edit"，taskId="${task.id}"；也可以把改好的文件绝对路径放进 files 参数。`,
    ].filter(line => line !== '').join('\n')
    return {
      ok: true,
      task: this.taskSummary(task),
      brief,
      workPath,
      nodeId: node?.id ?? null,
      tree: this.timelineOf(task),
      profile: snapshotProfile(profile),
      skill: skill === null ? null : { id: category.skillId, name: this.skillName(category.skillId), version: skill.version, content: skill.content },
      previousNode: node === null ? null : { id: node.id, sequence: node.meta?.sequence ?? 1, summary: node.summary, marks },
    }
  }

    /**
   * Register an edit the main agent made. The agent may hand over a file path or
   * have written the working file in place; either way the result becomes a new
   * node on the timeline, parented to the version that was checked out.
   */
  submitEdit(taskId, payload = {}) {
    const task = this.getTask(taskId)
    const parent = this.selectedNode(task)
    if (parent === null) throw new Error('请先为任务指定模板文件')
    const rawFiles = Array.isArray(payload.files) ? payload.files : []
    const paths = rawFiles
      .map(item => (typeof item === 'string' ? item : item?.path))
      .filter(value => typeof value === 'string' && value.trim() !== '')
    let source = null
    if (paths.length > 0) {
      const primaryPath = paths.find(path => /\.(docx|xlsx)$/i.test(path)) ?? paths[0]
      const file = this.resolveLocalFile(primaryPath, { allowedExt: ['docx', 'xlsx'] })
      source = file
    } else {
      const existing = this.selectedNode(task)?.files?.find(file => file.primary === true)
      if (existing === undefined) throw new Error('没有可提交的工作文件：请先指定模板')
      source = { path: join(this.dataDir, ...existing.relPath.split('/')), ext: extensionOf(existing.relPath), name: existing.name }
    }
    const buffer = readFileSync(source.path)
    const node = this.commitNode(task, {
      buffer,
      ext: source.ext === 'xlsx' ? 'xlsx' : 'docx',
      parentId: parent.id,
      kind: 'agent-edit',
      summary: asString(payload.summary, 4000).trim() || `智能体在版本 ${parent.meta?.sequence ?? 1} 上修改`,
      changes: asStringArray(payload.changes, 50, 1000),
      notes: asStringArray(payload.notes, 50, 1000),
      meta: { mode: 'agent', sourcePath: source.path },
    })
    const wanted = formatList(task.formats ?? ['docx', 'pdf', 'doc'])
    const converted = this.attachConvertedFiles(task, node, wanted.filter(format => format !== node.files[0].format))
    task.updatedAt = nowIso()
    task.history.push({ at: task.updatedAt, action: 'task.agent.edit', detail: `智能体提交版本 ${node.meta?.sequence ?? ''}` })
    this.store.audit('task.agent.edit', `${task.id} node ${node.id}`)
    this.save()
    return {
      ok: true,
      nodeId: node.id,
      sequence: node.meta?.sequence ?? 0,
      files: node.files,
      warnings: converted.warnings,
      snapshot: this.snapshot(taskId),
    }
  }
  /** Where a task's working copy and immutable snapshots live. */
  workPaths(task) {
    const dir = join(this.dataDir, 'tasks', task.id)
    const kind = task.work?.kind === 'xlsx' ? 'xlsx' : 'docx'
    return {
      dir,
      kind,
      workDir: join(dir, 'work'),
      workPath: join(dir, 'work', `current.${kind}`),
      historyDir: join(dir, 'history'),
    }
  }

  /** Copy one node's snapshot over the working file, so edits start from it. */
  materializeWork(task, node) {
    const paths = this.workPaths(task)
    mkdirSync(paths.workDir, { recursive: true })
    const primary = (node.files ?? []).find(file => file.primary === true) ?? (node.files ?? [])[0]
    if (primary === undefined) throw new Error('这个版本没有可编辑的主文件')
    const source = join(this.dataDir, ...primary.relPath.split('/'))
    if (!existsSync(source)) throw new Error(`版本快照丢失：${source}`)
    const targetExt = primary.format === 'xlsx' ? 'xlsx' : 'docx'
    const target = join(paths.workDir, `current.${targetExt}`)
    if (paths.workPath !== target && existsSync(paths.workPath)) rmSync(paths.workPath, { force: true })
    copyFileSync(source, target)
    task.work = { ...(task.work ?? {}), kind: targetExt, path: relativeTo(this.dataDir, target) }
    return target
  }

  selectedNode(task) {
    const tree = task.tree ?? emptyHistory()
    const id = tree.selectedId ?? tree.rootId
    if (id === null || id === undefined) return null
    return tree.nodes[id] ?? null
  }

  /** Write a buffer to the working file and record an immutable snapshot node. */
  /**
   * What the task was filled with at one moment: requirement/reference names and
   * the user's intent. Stored per node so a fork can show why each branch looks
   * the way it does.
   */
  materialsSnapshot(task) {
    const inputs = Array.isArray(task.inputs) ? task.inputs : []
    const describe = (item) => ({
      id: item.id,
      name: item.name,
      kind: item.kind,
      ext: item.ext ?? '',
      manual: item.manual === true,
      parsed: item.parsed !== null && item.parsed !== undefined,
      summary: clampText(item.parsed?.summary ?? '', 400),
    })
    const intent = task.intent ?? {}
    return {
      requirements: inputs.filter(item => item.kind === 'requirement').map(describe),
      references: inputs.filter(item => item.kind === 'reference').map(describe),
      intent: {
        text: clampText(intent.text ?? '', 2000),
        principles: clampText(intent.principles ?? '', 2000),
        notes: clampText(intent.notes ?? '', 2000),
      },
    }
  }

  commitNode(task, { buffer, ext, parentId, kind, summary, changes, notes, meta, at }) {
    const paths = this.workPaths(task)
    mkdirSync(paths.workDir, { recursive: true })
    mkdirSync(paths.historyDir, { recursive: true })
    const nodeId = newId('n')
    const format = ext === 'xlsx' ? 'xlsx' : 'docx'
    const workPath = join(paths.workDir, `current.${format}`)
    writeFileSync(workPath, buffer)
    const snapshotPath = join(paths.historyDir, `${nodeId}.${format}`)
    writeFileSync(snapshotPath, buffer)
    const preview = previewFromBuffer(buffer, format)
    const sequence = Object.keys(task.tree?.nodes ?? {}).length + 1
    const files = [{
      id: newId('f'),
      format,
      primary: true,
      name: `${sanitizeFileName(task.name, 'document')}_${sequence}.${format}`,
      relPath: relativeTo(this.dataDir, snapshotPath),
      size: buffer.length,
      sha256: sha256(buffer),
      mime: mimeOf(format),
    }]
    const node = addNode(task.tree, {
      id: nodeId,
      parentId,
      kind,
      at: at ?? nowIso(),
      summary,
      changes,
      notes,
      files,
      preview: normalizePreview(preview),
      meta: { ...(meta ?? {}), sequence, materials: this.materialsSnapshot(task) },
    })
    task.work = { ...(task.work ?? {}), kind: format, path: relativeTo(this.dataDir, workPath) }
    // The new node is where the line now ends; branching from an older node
    // keeps the old node as a fork point and moves the tip to this new child.
    task.tree.tipId = node.id
    if (task.tree.preferred?.[parentId ?? ''] !== undefined) delete task.tree.preferred[parentId]
    task.status = 'generated'
    task.updatedAt = node.at
    return node
  }

  /** Attach derived formats (PDF/DOC) to an existing node. */
  attachConvertedFiles(task, node, formats) {
    const paths = this.workPaths(task)
    const primary = (node.files ?? []).find(file => file.primary === true)
    if (primary === undefined) return { node, warnings: ['没有可转换的主文件'] }
    const inputPath = join(this.dataDir, ...primary.relPath.split('/'))
    const baseName = sanitizeFileName(task.name, 'document')
    const sequence = node.meta?.sequence ?? 1
    const warnings = []
    for (const format of formats) {
      if (format === primary.format) continue
      if (format === 'docx' || format === 'xlsx') {
        warnings.push(`主文件是 ${primary.format.toUpperCase()}，已忽略 ${format.toUpperCase()} 输出`)
        continue
      }
      const target = join(paths.historyDir, `${node.id}.${format}`)
      const result = convertDocument({
        inputPath,
        outputPath: target,
        format,
        kind: primary.format === 'xlsx' ? 'xlsx' : 'docx',
        converter: this.db.settings.pdfConverter ?? 'auto',
      })
      if (result.ok) {
        node.files.push({
          id: newId('f'),
          format,
          primary: false,
          name: `${baseName}_${sequence}.${format}`,
          relPath: relativeTo(this.dataDir, target),
          size: statSync(target).size,
          sha256: sha256(readFileSync(target)),
          mime: mimeOf(format),
        })
      } else if (format === 'doc' && primary.format === 'docx') {
        try {
          writeHtmlDoc({ blocks: node.preview?.blocks ?? [], title: baseName }, target)
          node.files.push({
            id: newId('f'),
            format: 'doc',
            primary: false,
            name: `${baseName}_${sequence}.doc`,
            relPath: relativeTo(this.dataDir, target),
            size: statSync(target).size,
            sha256: sha256(readFileSync(target)),
            mime: mimeOf('doc'),
          })
          warnings.push(`DOC 未能通过 Office 转换（${clampText(result.error, 300)}），已生成 Word 可打开的 HTML 版本 .doc`)
        } catch (error) {
          warnings.push(`DOC 生成失败：${clampText(String(error?.message ?? error), 300)}`)
        }
      } else {
        warnings.push(`${format.toUpperCase()} 生成失败：${clampText(result.error, 300)}`)
      }
    }
    return { node, warnings }
  }

  /**
   * Select a version for viewing. The working copy follows, so that a later
   * generation continues from this version (and creates a fork).
   *
   * `branch` decides what the timeline shows:
   *   - a version on the visible line keeps the line as it is, so the newer
   *     versions stay on screen while the user browses history;
   *   - a version on another branch moves the line to that branch's tip.
   */
  checkoutNode(taskId, nodeId) {
    const task = this.getTask(taskId)
    const node = nodeOf(task.tree, nodeId)
    if (node === null) throw new Error('这个版本不存在')
    this.materializeWork(task, node)
    const tree = task.tree
    const tip = tree.tipId ?? tipOf(tree, tree.selectedId ?? tree.rootId)
    tree.selectedId = nodeId
    if (!isAncestor(tree, nodeId, tip)) {
      // Jumped into a different branch: the visible line follows it.
      tree.tipId = tipOf(tree, nodeId)
    } else {
      tree.tipId = tip
    }
    task.updatedAt = nowIso()
    task.history.push({ at: task.updatedAt, action: 'task.checkout', detail: `查看版本 ${node.meta?.sequence ?? ''}（${node.id}）` })
    this.save()
    return { ok: true, nodeId, tipId: task.tree.tipId, snapshot: this.snapshot(taskId) }
  }

  /** Switch to another branch at a fork point: the line follows that branch. */
  switchBranch(taskId, forkId, childId) {
    const task = this.getTask(taskId)
    chooseBranch(task.tree, forkId, childId)
    const leafId = branchLeaf(task.tree, childId)
    return this.checkoutNode(taskId, leafId)
  }

  /** One node as the render pane needs it. */
  /**
   * The preview for one node, re-read from disk when the file is still there.
   *
   * Previews are snapshotted at commit time, which is right for the history but
   * wrong for the render column: it kept showing whatever the reader produced when
   * the version was made, even after the reader learned to show computed formula
   * values. Reading the snapshot again is cheap (these are report-sized files) and
   * makes the column reflect the file that is actually on disk.
   */
  previewOf(node) {
    const primary = (node.files ?? []).find(file => file.primary === true) ?? (node.files ?? [])[0]
    if (primary !== undefined && typeof primary.relPath === 'string') {
      try {
        const absolute = join(this.dataDir, ...primary.relPath.split('/'))
        if (inside(this.dataDir, absolute) && existsSync(absolute)) {
          // previewFromBuffer stamps `kind`, which decides whether the client draws a
          // real sheet grid or a flat text dump. Calling the readers directly used to
          // lose that field, so every workbook fell back to plain text.
          return normalizePreview(previewFromBuffer(readFileSync(absolute), primary.format))
        }
      } catch {
        // Fall through to the stored snapshot when the file is unreadable.
      }
    }
    return normalizePreview(node.preview)
  }

  nodeView(task, node) {
    if (node === null) return null
    const marks = (task.marks ?? []).filter(mark => mark.nodeId === node.id)
    return {
      id: node.id,
      parentId: node.parentId,
      sequence: node.meta?.sequence ?? 0,
      kind: node.kind,
      at: node.at,
      summary: node.summary,
      changes: node.changes ?? [],
      notes: node.notes ?? [],
      mode: node.meta?.mode ?? '',
      provider: node.meta?.provider ?? '',
      model: node.meta?.model ?? '',
      formats: (node.files ?? []).map(file => file.format),
      files: (node.files ?? []).map(file => ({
        id: file.id,
        format: file.format,
        name: file.name,
        size: file.size,
        primary: file.primary === true,
      })),
      preview: this.previewOf(node),
      marksCount: marks.length,
      childCount: (node.children ?? []).length,
      materials: node.meta?.materials ?? null,
    }
  }

  /** Timeline payload: visible path, fork points on it, all nodes. */
  timelineOf(task) {
    const view = timelineView(task.tree ?? emptyHistory())
    const marksByNode = new Map()
    for (const mark of task.marks ?? []) {
      marksByNode.set(mark.nodeId, (marksByNode.get(mark.nodeId) ?? 0) + 1)
    }
    return {
      rootId: view.rootId,
      selectedId: view.selectedId,
      tipId: view.tipId,
      path: view.path,
      forks: view.forks,
      nodes: view.nodes.map(node => ({ ...node, marksCount: marksByNode.get(node.id) ?? 0 })),
    }
  }

  nodeDetail(taskId, nodeId) {
    const task = this.getTask(taskId)
    const node = nodeOf(task.tree, nodeId)
    if (node === null) throw new Error('这个版本不存在')
    return {
      ok: true,
      node: this.nodeView(task, node),
      tree: this.timelineOf(task),
      marks: (task.marks ?? []).filter(mark => mark.nodeId === node.id).map(mark => ({
        id: mark.id,
        blockId: mark.blockId,
        start: mark.start,
        end: mark.end,
        quote: mark.quote,
        category: mark.category,
        note: mark.note,
        status: mark.status,
        at: mark.at,
      })),
    }
  }

  taskDetail(task) {
    const category = this.db.categories.find(item => item.id === task.categoryId)
    const profile = this.db.profiles[task.profileId] ?? null
    const templates = (task.templates ?? []).map(template => {
      const state = this.pathState(template.path)
      return {
        id: template.id,
        name: template.name,
        path: template.path,
        ext: template.ext,
        kind: template.ext === 'xlsx' ? 'xlsx' : 'docx',
        isPrimary: template.primary === true,
        exists: state.exists,
        size: state.size,
        addedAt: template.addedAt,
      }
    })
    const node = this.selectedNode(task)
    return {
      id: task.id,
      name: task.name,
      categoryId: task.categoryId,
      categoryName: category?.name ?? '',
      categoryDescription: category?.description ?? '',
      skillId: category?.skillId ?? '',
      skillName: category === undefined ? '' : this.skillName(category.skillId),
      profileId: task.profileId,
      profile: snapshotProfile(profile),
      status: task.status,
      intent: task.intent ?? { text: '', principles: '', notes: '' },
      formats: task.formats ?? ['docx', 'pdf', 'doc'],
      templates,
      inputs: (task.inputs ?? []).map(input => ({
        id: input.id,
        kind: input.kind,
        name: input.name,
        path: input.path ?? '',
        hasFile: input.hasFile === true,
        missing: input.manual !== true && this.pathState(input.path).exists === false,
        ext: input.ext,
        size: input.size,
        addedAt: input.addedAt,
        manual: input.manual === true,
        warning: input.warning,
        textPreview: input.manual === true ? clampText(input.text, 600) : '',
        parsed: input.parsed === null || input.parsed === undefined ? null : {
          status: input.parsed.status,
          summary: input.parsed.summary,
          keyPoints: input.parsed.keyPoints ?? [],
          requirements: input.parsed.requirements ?? [],
          dataPoints: input.parsed.dataPoints ?? [],
          style: input.parsed.style ?? [],
          constraints: input.parsed.constraints ?? [],
          risks: input.parsed.risks ?? [],
          provider: input.parsed.provider,
          model: input.parsed.model,
          at: input.parsed.at,
          warning: input.parsed.warning,
        },
      })),
      tree: this.timelineOf(task),
      node: this.nodeView(task, node),
      workPath: task.work?.path ? join(this.dataDir, ...task.work.path.split('/')) : '',
      originPath: task.work?.originPath ?? '',
      marks: node === null ? [] : (task.marks ?? []).filter(mark => mark.nodeId === node.id).map(mark => ({
        id: mark.id,
        blockId: mark.blockId,
        start: mark.start,
        end: mark.end,
        quote: mark.quote,
        category: mark.category,
        note: mark.note,
        status: mark.status,
        at: mark.at,
      })),
      allMarkCount: (task.marks ?? []).length,
      proposals: (task.proposals ?? []).map(item => ({
        id: item.id,
        nodeId: item.nodeId,
        skillId: item.skillId,
        summary: item.summary,
        content: item.content,
        at: item.at,
        status: item.status,
        markIds: item.markIds,
        appliedVersion: item.appliedVersion,
      })),
      history: (task.history ?? []).slice(-80).reverse(),
      lastJob: task.lastJob,
      jobs: this.activeJobsFor(task.id),
    }
  }

  taskSummary(task) {
    const category = this.db.categories.find(item => item.id === task.categoryId)
    const profile = this.db.profiles[task.profileId]
    const node = this.selectedNode(task)
    const openMarks = (task.marks ?? []).filter(mark => mark.status !== 'absorbed').length
    const nodeCount = Object.keys(task.tree?.nodes ?? {}).length
    return {
      id: task.id,
      name: task.name,
      categoryId: task.categoryId,
      categoryName: category?.name ?? task.categoryId,
      profileId: task.profileId,
      profileName: profile?.name ?? '',
      status: task.status,
      createdAt: task.createdAt,
      updatedAt: task.updatedAt,
      nodeCount,
      sequence: node?.meta?.sequence ?? 0,
      summary: node?.summary ?? '',
      hasWork: node !== null,
      openMarks,
      materialCount: (task.templates ?? []).length + (task.inputs ?? []).length,
      archived: task.archived === true,
      archivedAt: task.archivedAt ?? null,
      lastJob: task.lastJob,
    }
  }

  // ------------------------------------------------------------- recognition

  /** A recognition session turns a photo/scan/garbled file into a usable template. */
  listRecognitions() {
    return Object.values(this.db.recognitions ?? {})
      .sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)))
      .map(item => ({
        id: item.id,
        name: item.name,
        sourcePath: item.sourcePath,
        sourceKind: item.sourceKind,
        createdAt: item.createdAt,
        updatedAt: item.updatedAt,
        attemptCount: (item.attempts ?? []).length,
        selectedAttemptId: item.selectedAttemptId ?? null,
        lastJob: item.lastJob ?? null,
      }))
  }

  createRecognition(payload = {}) {
    const file = this.resolveLocalFile(payload.path, {
      allowedExt: ['png', 'jpg', 'jpeg', 'bmp', 'webp', 'gif', 'tif', 'tiff', 'pdf', 'doc', 'docx', 'xlsx', 'rtf', 'txt', 'md', 'html', 'htm'],
    })
    const at = nowIso()
    const id = newId('rec')
    const imageExts = new Set(['png', 'jpg', 'jpeg', 'bmp', 'webp', 'gif', 'tif', 'tiff'])
    const item = {
      id,
      name: asString(payload.name, 200).trim() || file.name,
      sourcePath: file.path,
      sourceKind: imageExts.has(file.ext) ? 'image' : file.ext === 'pdf' ? 'pdf' : 'document',
      sourceExt: file.ext,
      sourceSize: file.size,
      attempts: [],
      selectedAttemptId: null,
      lastJob: null,
      createdAt: at,
      updatedAt: at,
    }
    if (!this.db.recognitions) this.db.recognitions = {}
    this.db.recognitions[id] = item
    this.store.audit('recognition.create', `${id} ${file.name}`)
    this.save()
    return { ok: true, recognitionId: id, snapshot: this.snapshot() }
  }

  deleteRecognition(recognitionId) {
    if (!this.db.recognitions?.[recognitionId]) throw new Error('识别任务不存在')
    const item = this.db.recognitions[recognitionId]
    const directory = join(this.dataDir, 'recognized', recognitionId)
    try { if (existsSync(directory)) rmSync(directory, { recursive: true, force: true }) } catch { /* keep going */ }
    delete this.db.recognitions[recognitionId]
    this.store.audit('recognition.delete', `${recognitionId} ${item.name}`)
    this.save()
    return { ok: true, snapshot: this.snapshot() }
  }

  recognitionDetail(recognitionId) {
    const item = this.db.recognitions?.[recognitionId]
    if (item === undefined) throw new Error('识别任务不存在')
    const selected = (item.attempts ?? []).find(attempt => attempt.id === item.selectedAttemptId) ?? (item.attempts ?? [])[(item.attempts ?? []).length - 1] ?? null
    return {
      ok: true,
      recognition: {
        id: item.id,
        name: item.name,
        sourcePath: item.sourcePath,
        sourceKind: item.sourceKind,
        sourceExt: item.sourceExt,
        createdAt: item.createdAt,
        updatedAt: item.updatedAt,
        selectedAttemptId: selected?.id ?? null,
        lastJob: item.lastJob ?? null,
        attempts: (item.attempts ?? []).map(attempt => ({
          id: attempt.id,
          at: attempt.at,
          engine: attempt.engine,
          summary: attempt.summary,
          warnings: attempt.warnings ?? [],
          files: attempt.files ?? [],
          preview: attempt.preview ?? { kind: 'none', blocks: [], text: '' },
          model: attempt.model ?? '',
          provider: attempt.provider ?? '',
        })),
      },
      job: [...this.jobs.values()].filter(job => job.recognitionId === recognitionId).map(job => this.publicJob(job)),
    }
  }

  selectRecognitionAttempt(recognitionId, attemptId) {
    const item = this.db.recognitions?.[recognitionId]
    if (item === undefined) throw new Error('识别任务不存在')
    if (!(item.attempts ?? []).some(attempt => attempt.id === attemptId)) throw new Error('这个识别结果不存在')
    item.selectedAttemptId = attemptId
    item.updatedAt = nowIso()
    this.save()
    return { ok: true, snapshot: this.snapshot() }
  }

  /** Run recognition: read the source (OCR when needed), let the agent structure it, write a .docx. */
  startRecognition(recognitionId) {
    const item = this.db.recognitions?.[recognitionId]
    if (item === undefined) throw new Error('识别任务不存在')
    const active = [...this.jobs.values()].find(job => job.recognitionId === recognitionId && job.status === 'running')
    if (active !== undefined) throw new Error('这个识别任务正在进行中')
    const job = {
      id: newId('job'),
      type: 'recognize',
      recognitionId,
      status: 'running',
      stage: '读取源文件',
      progress: 6,
      startedAt: nowIso(),
      finishedAt: null,
      error: null,
      result: null,
      cancelRequested: false,
      controller: new AbortController(),
    }
    this.jobs.set(job.id, job)
    item.lastJob = { id: job.id, type: 'recognize', status: 'running', stage: job.stage, at: job.startedAt }
    item.updatedAt = job.startedAt
    this.save()
    this.runRecognition(job, item).catch(error => {
      job.status = 'error'
      job.stage = '失败'
      job.error = String(error?.message ?? error)
      job.finishedAt = nowIso()
      item.lastJob = { id: job.id, type: 'recognize', status: 'error', stage: job.stage, error: job.error, at: job.finishedAt }
      item.updatedAt = job.finishedAt
      this.store.audit('recognition.failed', `${recognitionId} ${job.error}`)
      this.save()
    })
    return { ok: true, jobId: job.id }
  }

  async runRecognition(job, item) {
    const buffer = this.readLocalFile(item.sourcePath)
    let text = ''
    let engine = 'text'
    const warnings = []
    const imageExts = new Set(['png', 'jpg', 'jpeg', 'bmp', 'webp', 'gif', 'tif', 'tiff'])
    if (imageExts.has(item.sourceExt)) {
      job.stage = '本地 OCR 识别图片'
      job.progress = 20
      const { ocrImage } = await loadOcr()
      const result = await ocrImage(buffer)
      text = result.text ?? ''
      engine = result.engine ?? 'ocr'
      if (result.warning) warnings.push(result.warning)
    } else if (item.sourceExt === 'pdf') {
      job.stage = '读取 PDF（必要时 OCR）'
      job.progress = 20
      const { ocrPdf } = await loadOcr()
      const result = await ocrPdf(buffer)
      text = result.text ?? ''
      engine = result.engine ?? 'pdf'
      if (result.warning) warnings.push(result.warning)
    } else {
      const extracted = extractText(buffer, item.sourcePath)
      text = extracted.text ?? ''
      engine = extracted.extractor ?? 'text'
      if (extracted.warning) warnings.push(extracted.warning)
    }
    if (text.trim() === '') {
      const reason = warnings.length > 0 ? `：${warnings.join('；')}` : ''
      throw new Error(`没有识别出可用文本${reason}。请换一张更清晰的图片，或先把文件转成文本`)
    }
    if (job.cancelRequested === true) throw new Error('已取消')

    job.stage = '智能体正在重建模板'
    job.progress = 52
    const prompt = buildRecognitionPrompt({ name: item.name, sourceKind: item.sourceKind, engine, text })
    const model = await this.callModel({
      system: prompt.system,
      user: prompt.user,
      maxTokens: numberOr(this.db.settings.maxOutputTokens, 16000, 2000, 64000),
      temperature: 0.2,
      purpose: 'file-filling-recognize',
      signal: job.controller?.signal,
    })
    if (job.cancelRequested === true) throw new Error('已取消')
    const json = parseModelJson(model.text)
    const document = normalizeDocument(json)
    const docBuffer = buildDocx(document)
    const attemptId = newId('att')
    const directory = join(this.dataDir, 'recognized', item.id)
    mkdirSync(directory, { recursive: true })
    const baseName = sanitizeFileName(document.title || item.name, 'template')
    const target = join(directory, `${attemptId}.docx`)
    writeFileSync(target, docBuffer)
    const preview = previewFromBuffer(docBuffer, 'docx')
    const at = nowIso()
    const attempt = {
      id: attemptId,
      at,
      engine,
      summary: asString(json.summary, 2000).trim() || '已重建模板结构',
      warnings: [...warnings, ...asStringArray(json.notes, 20, 500)],
      provider: model.provider,
      model: model.model,
      files: [{
        id: newId('f'),
        format: 'docx',
        primary: true,
        name: `${baseName}.docx`,
        relPath: relativeTo(this.dataDir, target),
        size: docBuffer.length,
        sha256: sha256(docBuffer),
        mime: mimeOf('docx'),
      }],
      preview: normalizePreview(preview),
      textExcerpt: clampText(text, 4000),
    }
    item.attempts.push(attempt)
    item.selectedAttemptId = attemptId
    item.updatedAt = at
    item.lastJob = { id: job.id, type: 'recognize', status: 'done', stage: '完成', at, attemptId }
    this.store.audit('recognition.done', `${item.id} ${attemptId}`)
    job.status = 'done'
    job.stage = '完成'
    job.progress = 100
    job.finishedAt = at
    job.result = { attemptId, files: attempt.files, warnings: attempt.warnings, engine }
    this.save()
  }
}

function formatListObject(value) {
  const allowed = ['docx', 'doc', 'pdf', 'xlsx']
  const output = {}
  for (const key of allowed) {
    if (value !== null && typeof value === 'object' && value[key] !== undefined) output[key] = value[key] === true
  }
  return output
}
