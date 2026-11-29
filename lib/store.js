/**
 * Local JSON database for the file-filling workbench.
 *
 * Everything the workbench owns lives under one data directory in the DSH
 * profile:
 *
 *   db.json                         profiles, skills, tasks, versions, review
 *                                   marks, skill proposals and audit log
 *   tasks/<id>/outputs/v<N>/<file>  generated documents (never deleted)
 *
 * Template files, requirement files and reference files are NEVER copied here:
 * tasks keep their absolute path and the plugin reads them from the location the
 * user chose. Generated document bytes stay on disk; the database keeps only
 * their metadata, derived analysis, and every change history entry.
 */
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'

export const DB_VERSION = 3

export function newId(prefix) {
  return `${prefix}_${randomUUID().replace(/-/g, '').slice(0, 12)}`
}

export function nowIso() {
  return new Date().toISOString()
}

function seedSkill(id, name, description, whenToUse, content) {
  const at = nowIso()
  return {
    id,
    key: `file-filling-${id}`,
    name,
    description,
    whenToUse,
    versions: [{ version: 1, content, changelog: '初始化内置规范', at, source: 'seed' }],
    createdAt: at,
    updatedAt: at,
  }
}

const GENERAL_SKILL = `# 通用文件填写规范

## 角色
你是本地文件填写工作台的执行智能体。你只依据任务提供的 Profile、模板、填写要求、参考信息和用户意向写作，不虚构事实、不臆造数据。

## 工作顺序
1. 读 Profile，确定填写人身份、单位、职责与可用口径。
2. 读主模板，找出全部占位符、表格字段与固定表述，保持原有结构、编号和措辞。
3. 读填写要求与参考信息，把事实性内容按模板字段归位；缺失数据写「待补充」或按用户指定方式留空，不得猜测。
4. 优先沿用参考材料中的原文表述；需要概括时，保持口径、时间、单位、统计范围一致。

## 输出纪律
- 主模板有占位符时，逐个给出占位符与替换值，不改变模板其余内容。
- 无模板或模板无占位符时，输出完整文档结构，使用正式、简洁的中文书面语。
- 标题层级不超过三级；表格必须有表头；数字保留与参考材料一致的单位与精度。
- 正文不出现「AI」「模型」「根据您提供」等元话语。

## 交付前自检
- 每个占位符都有替换值，或明确标注留空原因。
- 所有数字能在参考信息中找到出处；找不到的标注待补充。
- 日期、单位名称、人名、职务与 Profile 及参考材料一致。
- 表格行列完整，无空表头、无错位。
`

const DAILY_STATS_SKILL = `# 日常统计类填表规范

## 适用范围
周报、月报、台账、人员/经费/进度统计表等以表格和统计口径为主的填写任务。

## 填写方法
1. 先确认四个口径：统计周期、统计范围（部门/项目/人员）、计量单位、累计或本期。
2. 逐列核对表头，不改变列顺序、不合并原表头、不删除合计行。
3. 每个单元格只填一个口径；数值列只写数字，单位写在表头；比率写百分比并保留要求的小数位。
4. 合计、环比、同比等派生值，先写明细再写合计；合计必须等于明细之和，四舍五入尾差在备注说明。
5. 缺失数据写「—」或「待补充」，不要用 0 代替未知。
6. 文字说明列使用短句，不写主观评价。

## 常见错误
- 统计范围前后不一致，本期数与累计数混填。
- 单位换算错误（万元/元、人/人次）。
- 合计行与明细不符；空单元格被误当成 0。
- 增删列后表头与数据错位。

## 交付前自检
- 表头与数据列一一对应，合计行重新核对。
- 所有派生值可由明细复算。
- 单位、周期、范围在表头或说明中写明。
`

const TASK_BOOK_SKILL = `# 任务书写作规范

## 适用范围
项目任务书、课题申报书、工作方案、实施方案、验收材料等以章节论述为主的文件。

## 结构
优先沿用模板既有章节；模板未规定时使用：任务背景与依据 → 目标与考核指标 → 研究/工作内容 → 技术路线或实施步骤 → 进度安排 → 组织与分工 → 经费/资源 → 风险与保障 → 预期成果。

## 写作要求
1. 目标可考核：每条指标写明名称、目标值、单位、完成时间、验证方式。
2. 内容与指标一一对应，不写与指标无关的铺陈。
3. 技术路线写清「输入—方法—输出」，避免口号式表述。
4. 进度用里程碑表表达，时间与 Profile 及参考信息一致。
5. 分工写到角色，不写具体人名，除非材料明确给出。
6. 引用政策、标准时写明文件名称与编号；不确定的不引用。

## 常见错误
- 指标无单位、无基线、无验收方式。
- 章节之间重复或互相矛盾。
- 把「拟开展」写成「已完成」。
- 经费与任务量不匹配。

## 交付前自检
- 每条考核指标都能被验证。
- 章节顺序与模板一致，编号连续。
- 时间、单位、人名与材料一致。
`

function initialDb() {
  const at = nowIso()
  const skills = {
    general: seedSkill(
      'general',
      '通用文件填写',
      '通用文件填写规范：依据 Profile、模板、填写要求与参考信息写作，不虚构事实。',
      '填写日常公文、说明、总结等没有专用规范的文档时使用。',
      GENERAL_SKILL,
    ),
    'daily-stats': seedSkill(
      'daily-stats',
      '日常统计类填表',
      '日常统计与台账填报规范：统计口径、单位、合计与缺失值处理。',
      '填写周报、月报、台账、统计表等以表格和口径为主的任务时使用。',
      DAILY_STATS_SKILL,
    ),
    'task-book': seedSkill(
      'task-book',
      '任务书写作',
      '任务书与方案写作规范：目标可考核、内容对应指标、进度与分工清晰。',
      '撰写项目任务书、课题申报书、工作方案、验收材料时使用。',
      TASK_BOOK_SKILL,
    ),
  }
  const categories = [
    { id: 'general', name: '通用填写', skillId: 'general', description: '日常公文、说明、总结等通用文件', builtin: true, createdAt: at },
    { id: 'daily-stats', name: '日常统计类填表', skillId: 'daily-stats', description: '周报、月报、台账、统计表', builtin: true, createdAt: at },
    { id: 'task-book', name: '任务书写作', skillId: 'task-book', description: '任务书、申报书、方案、验收材料', builtin: true, createdAt: at },
  ]
  return {
    version: DB_VERSION,
    createdAt: at,
    updatedAt: at,
    settings: {
      defaultFormats: { docx: true, pdf: true, doc: true },
      pdfConverter: 'auto',
      autoParse: false,
      modelRoute: { provider: '', model: '' },
      maxOutputTokens: 16000,
    },
    profiles: {},
    skills,
    categories,
    tasks: {},
    recognitions: {},
    audit: [],
  }
}

function normalizeDb(raw) {
  const base = initialDb()
  if (raw === null || typeof raw !== 'object') return base
  const db = {
    ...base,
    ...raw,
    settings: { ...base.settings, ...(raw.settings ?? {}) },
    profiles: raw.profiles ?? {},
    skills: raw.skills ?? base.skills,
    categories: Array.isArray(raw.categories) && raw.categories.length > 0 ? raw.categories : base.categories,
    tasks: raw.tasks ?? {},
    recognitions: raw.recognitions ?? {},
    audit: Array.isArray(raw.audit) ? raw.audit : [],
  }
  // A v1 template library must not survive into the path-only schema.
  delete db.templates
  db.settings.defaultFormats = { ...base.settings.defaultFormats, ...(db.settings.defaultFormats ?? {}) }
  db.settings.modelRoute = { ...base.settings.modelRoute, ...(db.settings.modelRoute ?? {}) }
  for (const task of Object.values(db.tasks)) {
    if (task.tree === undefined || task.tree === null) task.tree = { rootId: null, selectedId: null, nodes: {} }
    if (!task.tree.nodes) task.tree.nodes = {}
    if (task.tree.preferred === undefined) task.tree.preferred = {}
    // tipId arrived after the first timelines shipped; derive it on load so the
    // visible line never starts empty.
    if (task.tree.tipId === undefined || task.tree.tipId === null) task.tree.tipId = null
    if (task.archived === undefined) task.archived = false
    if (!Array.isArray(task.templates)) task.templates = []
    if (!Array.isArray(task.inputs)) task.inputs = []
    if (!Array.isArray(task.versions)) task.versions = []
    if (!Array.isArray(task.marks)) task.marks = []
    if (!Array.isArray(task.proposals)) task.proposals = []
    if (!Array.isArray(task.history)) task.history = []
  }
  return db
}

/**
 * Migrate a v1 database to the path-only v2 shape.
 *
 * v1 kept a template library (copies under `templates/`, content in db.json) and
 * copied requirement/reference files into `tasks/<id>/inputs/`. v2 keeps only
 * the absolute path the user chose, so those copies are dropped and the affected
 * task tells the user to point at the original file again. Derived analysis
 * (parsed requirements, version history) is preserved.
 */
function migrateDb(raw, db) {
  const info = { fromVersion: Number(raw?.version) || 1, changed: false, templateCopies: [], inputCopies: [] }
  // A leftover `templates` block means the file predates the path-only schema,
  // even when the version field was already bumped; persist the cleanup too.
  const hadTemplateLibrary = raw?.templates !== undefined
  if (info.fromVersion >= DB_VERSION && !hadTemplateLibrary) return info
  info.changed = true
  const legacyTemplates = raw?.templates ?? {}
  for (const template of Object.values(legacyTemplates)) {
    if (typeof template?.relPath === 'string' && template.relPath !== '') info.templateCopies.push(template.relPath)
  }
  for (const task of Object.values(db.tasks)) {
    const legacyIds = Array.isArray(task.templateIds) ? task.templateIds : null
    const wasV1Task = legacyIds !== null || task.primaryTemplateId !== undefined
    if (wasV1Task) {
      for (const id of legacyIds ?? []) {
        const template = legacyTemplates[id]
        if (typeof template?.relPath === 'string' && template.relPath !== '') info.templateCopies.push(template.relPath)
      }
      task.templates = []
      delete task.templateIds
      delete task.primaryTemplateId
      task.history.push({
        at: nowIso(),
        action: 'store.migrate.v2',
        detail: '模板库已移除：插件不再保存模板副本，请重新选择模板文件的原始位置',
      })
    }
    if (!Array.isArray(task.templates)) task.templates = []
    for (const input of task.inputs) {
      if (input?.manual === true) {
        input.path = ''
        input.hasFile = false
        continue
      }
      // Only legacy inputs carry a stored copy; path-only inputs are left alone.
      if (typeof input?.relPath !== 'string') continue
      if (input.relPath !== '') info.inputCopies.push(input.relPath)
      delete input.relPath
      delete input.storedName
      delete input.text
      input.path = ''
      input.hasFile = false
      input.needsPath = true
    }
  }
  if (Object.keys(legacyTemplates).length > 0) {
    db.audit.push({
      at: nowIso(),
      action: 'store.migrate.v2',
      detail: `移除 v1 模板库（${Object.keys(legacyTemplates).length} 个模板副本）与输入文件副本：插件不再保存任何文件副本`,
    })
  }
  db.version = DB_VERSION
  return info
}

export function openStore(dataDir) {
  mkdirSync(dataDir, { recursive: true })
  mkdirSync(join(dataDir, 'tasks'), { recursive: true })
  const dbPath = join(dataDir, 'db.json')
  let db
  let migration = null
  if (existsSync(dbPath)) {
    try {
      const raw = JSON.parse(readFileSync(dbPath, 'utf8'))
      db = normalizeDb(raw)
      migration = migrateDb(raw, db)
    } catch (error) {
      throw new Error(`本地数据库无法读取：${dbPath}（${String(error?.message ?? error)}）`)
    }
  } else {
    db = initialDb()
  }

  let dirty = false
  const store = {
    dataDir,
    dbPath,
    migration,
    get db() {
      return db
    },
    save() {
      db.updatedAt = nowIso()
      const text = JSON.stringify(db)
      const temp = `${dbPath}.tmp`
      writeFileSync(temp, text, 'utf8')
      renameSync(temp, dbPath)
      dirty = false
    },
    markDirty() {
      dirty = true
    },
    audit(action, detail = '') {
      const entry = { at: nowIso(), action: String(action), detail: String(detail).slice(0, 1000) }
      db.audit.push(entry)
      if (db.audit.length > 3000) db.audit.splice(0, db.audit.length - 3000)
      return entry
    },
    currentSkill(skillId) {
      const skill = db.skills[skillId]
      if (skill === undefined || !Array.isArray(skill.versions) || skill.versions.length === 0) return null
      return skill.versions[skill.versions.length - 1]
    },
    close() {
      if (dirty) store.save()
    },
  }
  if (!existsSync(dbPath) || migration?.changed === true) store.save()
  return store
}

export function snapshotProfile(profile) {
  if (profile === null || profile === undefined) return null
  return {
    id: profile.id,
    name: profile.name,
    role: profile.role,
    organization: profile.organization,
    background: profile.background,
    responsibilities: profile.responsibilities,
    style: profile.style,
    constraints: Array.isArray(profile.constraints) ? profile.constraints : [],
    version: profile.version ?? 1,
    createdAt: profile.createdAt,
    updatedAt: profile.updatedAt,
  }
}
