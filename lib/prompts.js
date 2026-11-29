/**
 * Prompt builders for the three model calls the workbench makes:
 * requirement/reference parsing, document filling, and skill maintenance.
 *
 * Every call returns strict JSON. The host validates and normalizes it; the
 * prompts carry the workbench's discipline (no invented facts, skill first,
 * explicit missing data).
 */
import { clampText } from './constants.js'

const GENERATION_SYSTEM = `你是「文件填写工作台」的填写智能体。你的唯一任务是依据给定的填写人档案（Profile）、任务类型规范（Skill）、模板、填写要求、参考信息和用户意向，填写一份可以直接交付的文件。

硬性规则：
1. 事实只能来自提供的材料（Profile、填写要求、参考信息、用户意向）。缺失的数据不要猜测、不要编造，按任务规范写「待补充」「—」或留空，并在 notes 中说明。
2. 先执行任务类型规范（Skill）里的规则；其中的「批改经验」章节来自用户对历史版本的批改，优先级高于一般写作习惯。
3. 保持主模板的结构、章节顺序、编号、表头和固定表述；只填写内容，不擅自增删章节。
4. 数字、日期、单位、统计口径必须与材料一致；派生值可由明细复算。
5. 正文使用简体中文正式书面语（材料要求其他语言时除外），不出现「AI」「模型」「根据您提供」等元话语。
6. 只输出一个 JSON 对象，不要 Markdown 代码块，不要解释文字。`

const PARSE_SYSTEM = `你是文件内容解析助手。你会收到一个「填写要求」或「参考信息」文件的纯文本（可能来自 DOCX/XLSX/PDF，含少量提取噪声），以及任务的背景。请把它转成后续填写可用的结构化要点。

规则：
1. 只使用文件内容，不补充外部知识；文件没写的不要推断。
2. 区分「明确要求」「可用事实/数据」「格式与口径约束」「风险或待确认项」。
3. 保留关键数字、日期、单位、文件编号、表头名称的原样表述。
4. 只输出一个 JSON 对象，不要 Markdown 代码块，不要解释文字。`

const SKILL_SYSTEM = `你是「文件填写工作台」的技能维护智能体。你负责维护某一类填写任务的 Skill（规范），把用户对某一版本的批改标记归纳成可迁移、可执行的规则。

硬性规则：
1. 只归纳规则，不记录具体任务的数据、人名、单位名、数字或原句；不要写「某次把 123 改成 456」这类个案。
2. 合并同类标记：同一类问题只写一条规则，写清「检查什么 / 怎么改 / 什么算合格」。
3. 保留原 Skill 的结构和已有有效规则；新经验写入或更新「批改经验」章节，必要时调整前面的规则。
4. 规则要能指导下一次同类任务，避免空话（如「注意质量」）。
5. 输出一个 JSON 对象，content 是完整的新版 Skill Markdown（不是 diff）。
6. 不要 Markdown 代码块包裹 JSON，不要解释文字。`

function bulletList(values, empty = '（无）') {
  const items = (Array.isArray(values) ? values : []).map(item => String(item ?? '').trim()).filter(item => item !== '')
  if (items.length === 0) return empty
  return items.map(item => `- ${item}`).join('\n')
}

function profileSection(profile) {
  if (profile === null || profile === undefined) return '（未选择填写人档案，请在正文中留出身份信息）'
  return [
    `档案名称：${profile.name ?? ''}`,
    `角色定位：${profile.role ?? ''}`,
    `单位/部门：${profile.organization ?? ''}`,
    `背景：${profile.background ?? ''}`,
    `职责范围：${profile.responsibilities ?? ''}`,
    `写作风格：${profile.style ?? ''}`,
    '约束与禁忌：',
    bulletList(profile.constraints, '（无）'),
  ].join('\n')
}

/** Point the model at positions that look like blanks in a real form. */
function fillHint(text) {
  const value = String(text ?? '').trim()
  if (value === '') return ' ← 空段落，通常需要填写'
  if (/[：:]\s*$/.test(value)) return ' ← 冒号后应补内容，可用 action="append"'
  if (/_{3,}|＿{3,}|……|\.{4,}/.test(value)) return ' ← 下划线/省略处通常需要填写'
  if (/^[（(]\s*[)）]$/.test(value)) return ' ← 括号内通常需要填写'
  return ''
}

function docxTemplateSection(template) {
  const lines = []
  lines.push(`主模板（${template.kind.toUpperCase()}）：${template.name}（文件：${template.fileName}）`)
  const placeholders = Array.isArray(template.placeholders) ? template.placeholders : []
  lines.push('检测到的占位符：')
  lines.push(placeholders.length === 0 ? '（没有形如 {{字段}} 的占位符）' : placeholders.map(item => `- ${item}`).join('\n'))
  lines.push(placeholders.length === 0
    ? '这份模板没有任何占位符标记（现实中大多数下发表格都是这样）。下面按文档顺序列出每个可填写位置的 id；请用这些 id 定位，不要重写整篇文档。'
    : '模板结构（[] 内是块 id，供定位使用）：')
  let used = 0
  for (const block of template.blocks ?? []) {
    if (used > 26000) {
      lines.push('…（模板较长，后面省略）')
      break
    }
    if (block.type === 'table') {
      lines.push(`[${block.id}] 表格${block.header ? '（首行为表头）' : ''}：`)
      for (const row of block.rows ?? []) {
        const cells = row.map(cell => `[${cell.id}] ${cell.text.replace(/\n/g, ' / ') || '（空）'}`)
        lines.push(`  ${cells.join(' | ')}`)
        used += cells.join(' ').length
      }
      lines.push(`  [${block.id}] 是整张表；需要多加一行数据时用 action="addRow" 指定它`)
    } else if (block.type === 'pageBreak') {
      lines.push('[分页]')
    } else {
      const text = String(block.text ?? '').replace(/\n/g, ' / ')
      const hint = fillHint(text)
      lines.push(`[${block.id}] ${text || '（空段落）'}${hint}`)
      used += text.length
    }
  }
  return lines.join('\n')
}

function xlsxTemplateSection(template) {
  const lines = [`主模板（XLSX）：${template.name}（文件：${template.fileName}）`]
  const placeholders = Array.isArray(template.placeholders) ? template.placeholders : []
  lines.push('检测到的占位符：')
  lines.push(placeholders.length === 0 ? '（没有占位符）' : placeholders.map(item => `- ${item}`).join('\n'))
  let used = 0
  for (const sheet of template.sheets ?? []) {
    lines.push(`工作表「${sheet.name}」：`)
    const rows = Array.isArray(sheet.rows) ? sheet.rows : []
    for (let rowIndex = 0; rowIndex < rows.length && rowIndex < 120; rowIndex += 1) {
      const row = rows[rowIndex]
      if (!Array.isArray(row)) continue
      const parts = []
      for (let colIndex = 0; colIndex < row.length && colIndex < 30; colIndex += 1) {
        const cell = row[colIndex]
        if (cell === null || cell === undefined || String(cell.value ?? '') === '') continue
        parts.push(`[${cell.ref}] ${clampText(cell.value, 120)}`)
      }
      if (parts.length > 0) {
        lines.push(`  第 ${rowIndex + 1} 行：${parts.join(' | ')}`)
        used += parts.join(' ').length
      }
      if (used > 26000) {
        lines.push('…（表格较长，后面省略）')
        break
      }
    }
  }
  return lines.join('\n')
}

function materialSection(inputs, label) {
  const items = (inputs ?? []).filter(item => item.parsed !== null && item.parsed !== undefined)
  if (items.length === 0) return `（没有${label}）`
  const lines = []
  let used = 0
  for (const item of items) {
    const parsed = item.parsed
    lines.push(`### ${item.name}（${item.kind === 'requirement' ? '填写要求' : '参考信息'}，解析状态：${parsed.status}）`)
    if (parsed.summary) lines.push(`摘要：${parsed.summary}`)
    const groups = [
      ['明确要求', parsed.requirements],
      ['关键要点', parsed.keyPoints],
      ['可用事实与数据', parsed.dataPoints],
      ['格式与口径', parsed.style],
      ['约束', parsed.constraints],
      ['风险与待确认', parsed.risks],
    ]
    for (const [title, values] of groups) {
      if (Array.isArray(values) && values.length > 0) {
        lines.push(`${title}：`)
        lines.push(bulletList(values.slice(0, 40)))
        used += JSON.stringify(values).length
      }
    }
    if (typeof parsed.textExcerpt === 'string' && parsed.textExcerpt !== '' && used < 12000) {
      lines.push('原文摘录：')
      lines.push(clampText(parsed.textExcerpt, 4000))
      used += Math.min(parsed.textExcerpt.length, 4000)
    }
    if (used > 24000) {
      lines.push('…（材料较多，后面省略）')
      break
    }
  }
  return lines.join('\n\n')
}

function previousSection(previous, marks) {
  if (previous === null || previous === undefined) return '（这是第一个版本，没有历史版本）'
  const lines = []
  lines.push(`上一版：v${previous.number}（${previous.at}）`)
  if (previous.summary) lines.push(`上一版说明：${previous.summary}`)
  if (Array.isArray(previous.changes) && previous.changes.length > 0) {
    lines.push('上一版修改点：')
    lines.push(bulletList(previous.changes.slice(0, 30)))
  }
  if (previous.docText) {
    lines.push('上一版正文摘录：')
    lines.push(clampText(previous.docText, 6000))
  }
  const openMarks = (marks ?? []).filter(mark => mark.status !== 'absorbed')
  lines.push(`用户批改标记（共 ${openMarks.length} 条，本版必须逐条处理）：`)
  if (openMarks.length === 0) {
    lines.push('（无）')
  } else {
    for (const mark of openMarks.slice(0, 80)) {
      const quote = clampText(mark.quote, 240)
      const note = clampText(mark.note, 400)
      lines.push(`- [${mark.categoryLabel ?? mark.category}] 引用：「${quote}」${note === '' ? '' : ` 说明：${note}`}`)
    }
  }
  return lines.join('\n')
}

/**
 * Generation prompt.
 * @param {object} context
 */
export function buildGenerationPrompt(context) {
  const {
    task,
    category,
    skill,
    profile,
    primaryTemplate,
    otherTemplates,
    requirements,
    references,
    previous,
    marks,
    versionNumber,
  } = context
  const hasDocxTemplate = primaryTemplate !== null && primaryTemplate !== undefined && primaryTemplate.kind === 'docx'
  const hasXlsxTemplate = primaryTemplate !== null && primaryTemplate !== undefined && primaryTemplate.kind === 'xlsx'
  const placeholders = primaryTemplate?.placeholders ?? []
  const modeHint = hasXlsxTemplate
    ? '本任务主模板是 XLSX。请使用 mode="xlsx-fill"，在 cells 中给出每个需要填写的单元格；不要输出 document。'
    : hasDocxTemplate && placeholders.length > 0
      ? '本任务主模板有占位符。请使用 mode="docx-fill"，在 fills 中逐个给出 find（占位符原文）与 replace（替换值）；不要改写模板其他段落。'
      : hasDocxTemplate
        ? '本任务主模板没有任何占位符。请使用 mode="docx-edit"，在 edits 中按 id 精确填写空白处；除了这些编辑，模板的标题、章节、表头、固定表述和版式必须原样保留，绝对不要重写整篇文档。'
        : '本任务没有主模板。请使用 mode="document"，输出完整文档 blocks。'

  const user = [
    '# 任务',
    `任务名称：${task.name}`,
    `任务类别：${category.name}（${category.id}）`,
    `本次版本：v${versionNumber}`,
    `用户要求的输出格式：${(context.formats ?? []).join('、') || 'docx、pdf'}`,
    '',
    '# 填写人档案（Profile，仅限本地使用）',
    profileSection(profile),
    '',
    `# 任务类型规范（Skill：${skill.name} v${skill.version}）`,
    skill.content,
    '',
    '# 主模板',
    primaryTemplate === null || primaryTemplate === undefined
      ? '（本任务没有主模板，请按任务规范组织完整文档）'
      : primaryTemplate.kind === 'xlsx'
        ? xlsxTemplateSection(primaryTemplate)
        : docxTemplateSection(primaryTemplate),
    '',
    '# 其他模板',
    otherTemplates.length === 0
      ? '（无）'
      : otherTemplates.map(item => `- ${item.name}（${item.kind}）：${clampText(item.text, 3000)}`).join('\n'),
    '',
    '# 填写要求（已解析）',
    materialSection(requirements, '填写要求'),
    '',
    '# 参考信息（已解析）',
    materialSection(references, '参考信息'),
    '',
    '# 用户意向、原则与补充说明',
    (task.intent?.text ?? '') === '' && (task.intent?.principles ?? '') === '' && (task.intent?.notes ?? '') === ''
      ? '（用户没有额外说明，按 Skill 与模板执行）'
      : [
        task.intent?.text ? `意向与目标：${task.intent.text}` : '',
        task.intent?.principles ? `原则：${task.intent.principles}` : '',
        task.intent?.notes ? `补充说明：${task.intent.notes}` : '',
      ].filter(Boolean).join('\n'),
    '',
    '# 上一版与用户批改',
    previousSection(previous, marks),
    '',
    '# 本版输出契约',
    modeHint,
    '只输出下面这个 JSON 对象（不要代码块）：',
    `{
  "mode": "docx-fill" 或 "xlsx-fill" 或 "document",
  "summary": "一句话说明本版做了什么",
  "changes": ["相比上一版的具体修改点，逐条写"],
  "fills": [{"find": "占位符原文", "replace": "替换值"}],
  "cells": [{"sheet": 0, "cell": "B2", "value": "值"}],
  "document": {
    "title": "文档标题",
    "blocks": [
      {"type": "title", "text": "..."},
      {"type": "heading", "level": 1, "text": "..."},
      {"type": "p", "text": "正文段落"},
      {"type": "bullet", "items": ["..."]},
      {"type": "number", "items": ["..."]},
      {"type": "table", "header": ["列1", "列2"], "rows": [["...", "..."]]},
      {"type": "quote", "text": "..."},
      {"type": "note", "text": "..."},
      {"type": "pageBreak"}
    ]
  },
  "notes": ["需要用户确认或补充的数据"]
}`,
    '字段说明：mode=docx-fill 时只填 fills；mode=xlsx-fill 时只填 cells（sheet 为 0 开始的工作表序号，cell 为 A1 引用）；mode=docx-edit 时只填 edits；mode=document 时只填 document。',
    '',
    '## docx-edit 的 edits 用法（本任务适用）',
    '[{ "target": "p7", "action": "append", "text": "示例单位综合处" },',
    ' { "target": "p9", "action": "set", "text": "整段替换为此文本" },',
    ' { "target": "t0-r1-c2", "action": "set", "text": "128" },',
    ' { "target": "t0", "action": "addRow", "cells": ["4", "业务培训", "开展 2 期"] },',
    ' { "target": "p9", "action": "insertAfter", "text": "1. 加强重点项目调度。" }]',
    '- target 只能取上面清单里出现过的 id（段落 pN、单元格 tN-rX-cY、整张表 tN）；',
    '- action="append" 在原有文字后追加（适合「填报单位：」这类冒号标签）；action="set" 替换该段落/单元格的全部文字；action="addRow" 给表格补一行数据；',
    '- 空段落用 set；不要把标签文字写进空段落里，也不要改动表头和标签所在的位置；',
    '- 模板给的空白行不够时（例如“存在问题”下面只有一行却要写三段），用 action="insertAfter" 在某个段落后插入新段落，每条一个 edit；',
    '- 绝对不要把列表、编号或多段内容塞进标题段落（如“四、下一步工作计划”）里；标题后面要接内容时用 insertAfter；',
    '- 表单里以 1、2、3 这类编号开头的行是待填位置，直接用 append 在编号后补内容；',
    '- 只填真实需要填的位置；材料里没有的数据写「待补充」或留空并在 notes 说明，不要编造。',
  ].join('\n')

  return { system: GENERATION_SYSTEM, user }
}

/** Prompt for parsing one requirement/reference file. */
export function buildParsePrompt({ fileName, kind, text, task, profile }) {
  const kindName = kind === 'requirement' ? '填写要求' : '参考信息'
  const user = [
    `文件名称：${fileName}`,
    `文件类型：${kindName}`,
    `所属任务：${task?.name ?? '（未指定）'}`,
    `任务类别：${task?.categoryName ?? '（未指定）'}`,
    profile ? `填写人角色：${profile.role ?? ''}（${profile.organization ?? ''}）` : '',
    '',
    '文件纯文本如下（可能有提取噪声）：',
    '<<<FILE',
    clampText(text, 24000),
    'FILE>>>',
    '',
    '请输出 JSON：',
    `{
  "summary": "2 到 4 句概括这份${kindName}讲什么",
  "keyPoints": ["关键要点"],
  "requirements": ["明确的填写要求/必须做到的事"],
  "dataPoints": ["可直接使用的事实、数字、日期、名称、单位、口径"],
  "style": ["格式、措辞、口径、版式要求"],
  "constraints": ["禁止事项、边界条件"],
  "risks": ["缺失、矛盾或需要用户确认的地方"],
  "textExcerpt": "最关键的原文片段，最多 600 字"
}`,
  ].filter(line => line !== '').join('\n')
  return { system: PARSE_SYSTEM, user }
}

const RECOGNITION_SYSTEM = `你是「模板识别」助手。用户提供的是一张照片、扫描件或排版已经损坏的文件，你需要把它还原成一份可以继续使用的 Word 模板：结构清楚、占位符明确、可以直接被后续填写任务使用。

硬性规则：
1. 只依据识别到的文字重建结构，不要编造材料里没有的章节、条目或数据。
2. 识别文本可能有错字、断行、表格错位：按语义归位，不要照抄乱码。
3. 原文里的空白栏、待填项、下划线、方括号，一律改成 {{字段名}} 占位符，字段名用原文表头或标签。
4. 保留原有标题层级、编号顺序、表格行列与表头；表格必须有表头。
5. 无法辨认的内容用 {{待确认项}} 占位，并在 notes 里说明位置。
6. 只输出一个 JSON 对象，不要代码块，不要解释文字。`

/**
 * Prompt for rebuilding a template from recognized text.
 * @param {{ name: string, sourceKind: string, engine: string, text: string }} input
 */
export function buildRecognitionPrompt({ name, sourceKind, engine, text }) {
  const user = [
    `来源文件：${name}（${sourceKind}，识别方式：${engine}）`,
    '',
    '识别出的文本如下（可能有错字、断行与表格错位）：',
    '<<<TEXT',
    clampText(text, 24000),
    'TEXT>>>',
    '',
    '请输出 JSON：',
    `{
  "summary": "一句话说明重建了什么模板",
  "notes": ["无法辨认或需要用户确认的地方"],
  "document": {
    "title": "模板标题",
    "blocks": [
      {"type": "title", "text": "..."},
      {"type": "heading", "level": 1, "text": "..."},
      {"type": "p", "text": "正文段落，含 {{占位符}}"},
      {"type": "bullet", "items": ["..."]},
      {"type": "number", "items": ["..."]},
      {"type": "table", "header": ["列1", "列2"], "rows": [["...", "{{占位}}"]]}
    ]
  }
}`,
  ].join('\n')
  return { system: RECOGNITION_SYSTEM, user }
}

/** Prompt that turns review marks into a new skill version. */
export function buildSkillProposalPrompt({ skill, category, marks, task, version, existingProposal }) {
  const markLines = marks.map((mark, index) => {
    const quote = clampText(mark.quote, 300)
    const note = clampText(mark.note, 500)
    return `${index + 1}. [${mark.categoryLabel ?? mark.category}] 引用：「${quote}」${note === '' ? '' : `\n   批改说明：${note}`}`
  })
  const user = [
    `任务类别：${category.name}（${category.id}）`,
    `任务名称（只用于理解场景，不要把名称写进规则）：${task.name}`,
    `被批改的版本：v${version.number}`,
    version.summary ? `该版本说明：${version.summary}` : '',
    '',
    '当前 Skill（完整内容）：',
    '<<<SKILL',
    clampText(skill.content, 20000),
    'SKILL>>>',
    '',
    '用户在预览界面上留下的批改标记：',
    markLines.join('\n') || '（没有标记）',
    '',
    '请把这些标记归纳成规则，输出 JSON：',
    `{
  "summary": "一句话说明这次沉淀了哪些经验",
  "content": "完整的新版 Skill Markdown（保留原结构，新增或更新「批改经验」章节）"
}`,
    existingProposal ? `\n上一次生成但未被采纳的建议（可参考，不要照抄）：\n${clampText(existingProposal, 3000)}` : '',
  ].filter(line => line !== '').join('\n')
  return { system: SKILL_SYSTEM, user }
}
