/**
 * Generate the manual-test fixture set.
 *
 * Writes everything into `manual-test/` (gitignored, never committed):
 *   - Word templates with placeholders (monthly report, project task book)
 *   - an Excel template (purchase list) and an Excel data reference
 *   - a requirement text and a previous-month report as a style reference
 *   - a photo-like PNG and an image-only PDF for template recognition (OCR path)
 *   - a deliberately garbled DOCX for template recognition (text path)
 *   - a profile sheet and a step-by-step manual test guide
 *
 * Run:  node dev/make-manual-test.mjs
 */
import { existsSync, mkdirSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildDocx } from '../lib/docx.js'

const HERE = dirname(fileURLToPath(import.meta.url))
const OUT = resolve(HERE, '..', 'manual-test')
const PYTHON = process.env.DSH_PYTHON || process.env.PYTHON || 'python'

if (existsSync(OUT)) rmSync(OUT, { recursive: true, force: true })
mkdirSync(OUT, { recursive: true })

// ---------------------------------------------------------------- Word templates

const monthly = {
  title: '{{报告期}}部门工作月报',
  blocks: [
    { type: 'p', text: '填报单位：{{填报单位}}　　　　填报人：{{填报人}}　　　　报送日期：{{报送日期}}' },
    { type: 'heading', level: 1, text: '一、本月工作总体情况' },
    { type: 'p', text: '本月共完成各类事项 {{完成事项数}} 项，其中新增 {{新增事项数}} 项，办结 {{办结事项数}} 项，在办 {{在办事项数}} 项。本月完成合同额 {{本月金额}} 万元，累计 {{累计金额}} 万元，占年度计划的 {{年度进度}}%。' },
    { type: 'heading', level: 1, text: '二、主要工作进展' },
    { type: 'p', text: '{{主要进展}}' },
    { type: 'table', header: ['序号', '重点工作', '本月进展', '完成情况'], rows: [
      ['1', '{{重点工作1}}', '{{进展1}}', '{{完成情况1}}'],
      ['2', '{{重点工作2}}', '{{进展2}}', '{{完成情况2}}'],
      ['3', '{{重点工作3}}', '{{进展3}}', '{{完成情况3}}'],
    ] },
    { type: 'heading', level: 1, text: '三、存在问题' },
    { type: 'p', text: '{{存在问题}}' },
    { type: 'heading', level: 1, text: '四、下一步工作计划' },
    { type: 'number', items: ['{{下一步1}}', '{{下一步2}}', '{{下一步3}}'] },
    { type: 'note', text: '填表说明：金额单位统一为万元，保留一位小数；人员数为期末在岗数；统计周期为自然月。' },
  ],
}

const taskBook = {
  title: '{{项目名称}}项目任务书',
  blocks: [
    { type: 'table', header: ['项目名称', '{{项目名称}}'], rows: [
      ['承担单位', '{{承担单位}}'],
      ['项目负责人', '{{项目负责人}}'],
      ['起止时间', '{{开始时间}} 至 {{结束时间}}'],
      ['项目类型', '{{项目类型}}'],
    ] },
    { type: 'heading', level: 1, text: '一、任务背景与依据' },
    { type: 'p', text: '{{任务背景}}' },
    { type: 'heading', level: 1, text: '二、目标与考核指标' },
    { type: 'p', text: '{{总体目标}}' },
    { type: 'table', header: ['序号', '考核指标', '目标值', '单位', '完成时间', '验证方式'], rows: [
      ['1', '{{指标1}}', '{{目标值1}}', '{{单位1}}', '{{时间1}}', '{{验证1}}'],
      ['2', '{{指标2}}', '{{目标值2}}', '{{单位2}}', '{{时间2}}', '{{验证2}}'],
      ['3', '{{指标3}}', '{{目标值3}}', '{{单位3}}', '{{时间3}}', '{{验证3}}'],
    ] },
    { type: 'heading', level: 1, text: '三、主要研究内容' },
    { type: 'p', text: '{{研究内容}}' },
    { type: 'bullet', items: ['{{研究内容1}}', '{{研究内容2}}', '{{研究内容3}}'] },
    { type: 'heading', level: 1, text: '四、技术路线与实施步骤' },
    { type: 'p', text: '{{技术路线}}' },
    { type: 'heading', level: 1, text: '五、进度安排' },
    { type: 'table', header: ['阶段', '时间', '主要工作', '交付物'], rows: [
      ['第一阶段', '{{阶段时间1}}', '{{阶段工作1}}', '{{阶段交付1}}'],
      ['第二阶段', '{{阶段时间2}}', '{{阶段工作2}}', '{{阶段交付2}}'],
      ['第三阶段', '{{阶段时间3}}', '{{阶段工作3}}', '{{阶段交付3}}'],
    ] },
    { type: 'heading', level: 1, text: '六、组织分工与保障条件' },
    { type: 'p', text: '{{组织分工}}' },
    { type: 'heading', level: 1, text: '七、预期成果' },
    { type: 'p', text: '{{预期成果}}' },
    { type: 'note', text: '填表说明：考核指标须可测量，写明目标值、单位与验证方式；进度安排与经费、任务量匹配。' },
  ],
}

const previousReport = {
  title: '2026年10月部门工作月报',
  blocks: [
    { type: 'p', text: '填报单位：示例单位综合处　　　　填报人：张三　　　　报送日期：2026年10月28日' },
    { type: 'heading', level: 1, text: '一、本月工作总体情况' },
    { type: 'p', text: '本月共完成各类事项 96 项，其中新增 41 项，办结 63 项，在办 2 项。本月完成合同额 812.4 万元，累计 10535.7 万元，占年度计划的 87.8%。' },
    { type: 'heading', level: 1, text: '二、主要工作进展' },
    { type: 'p', text: '重点项目按计划推进，完成设备安装调试；配合完成上级专项检查，问题清单全部闭环；完成人员培训 2 期，覆盖 46 人次。' },
    { type: 'table', header: ['序号', '重点工作', '本月进展', '完成情况'], rows: [
      ['1', '重点项目推进', '完成设备安装与单机调试', '按计划完成'],
      ['2', '专项检查整改', '问题清单 12 项全部闭环', '已完成'],
      ['3', '人员培训', '开展 2 期专题培训', '已完成'],
    ] },
    { type: 'heading', level: 1, text: '三、存在问题' },
    { type: 'p', text: '部分项目进度滞后，主要原因是外部审批环节用时超出预期；个别岗位人员尚未到位，影响工作衔接。' },
    { type: 'heading', level: 1, text: '四、下一步工作计划' },
    { type: 'number', items: [
      '加强重点项目调度，按周跟踪关键节点。',
      '推进未到位岗位的人员招聘与交接。',
      '做好年度总结与下一年度计划的编制准备。',
    ] },
  ],
}

const garbled = {
  title: '申请表',
  blocks: [
    { type: 'p', text: '申请单位 ______ 部门 ______ 申请人 ______' },
    { type: 'p', text: '申请事由：（请填写）' },
    { type: 'table', header: null, rows: [
      ['事 项', '内 容'],
      ['名 称', ''],
      ['数 量', ''],
      ['金 额', ''],
      ['备 注', ''],
    ] },
    { type: 'p', text: '审 批 意 见：' },
    { type: 'p', text: '部门负责人 ______  分管领导 ______  日期 ______' },
  ],
}

// A real down-stream form: no placeholder markers at all.
const unmarkedForm = {
  title: '部门工作月报（下发版）',
  blocks: [
    { type: 'p', text: '填报单位：' },
    { type: 'p', text: '填报人：' },
    { type: 'p', text: '报送日期：' },
    { type: 'heading', level: 1, text: '一、本月工作总体情况' },
    { type: 'p', text: '' },
    { type: 'heading', level: 1, text: '二、主要工作进展' },
    { type: 'table', header: ['序号', '重点工作', '本月进展', '完成情况'], rows: [
      ['', '', '', ''],
      ['', '', '', ''],
      ['', '', '', ''],
    ] },
    { type: 'heading', level: 1, text: '三、存在问题' },
    { type: 'p', text: '' },
    { type: 'heading', level: 1, text: '四、下一步工作计划' },
    { type: 'number', items: ['', '', ''] },
    { type: 'p', text: '备注：金额单位万元，保留一位小数；本单位将按此格式汇总上报。' },
  ],
}

function writeDocx(name, model) {
  const target = join(OUT, name)
  writeFileSync(target, buildDocx(model))
  return target
}

const written = []
written.push(writeDocx('模板-部门工作月报.docx', monthly))
written.push(writeDocx('模板-无标记月报（下发版）.docx', unmarkedForm))
written.push(writeDocx('模板-项目任务书.docx', taskBook))
written.push(writeDocx('参考-上期月报.docx', previousReport))
written.push(writeDocx('乱码-申请表.docx', garbled))

// ------------------------------------------------------------------ Python parts

const requirementText = `# 11 月部门工作月报填写要求

1. 统计周期：2026 年 11 月 1 日至 11 月 30 日，自然月口径；人员数为期末在岗数，不含借调。
2. 金额单位统一为「万元」，保留一位小数；累计金额为年初至本月末的累计数，与财务台账一致。
3. 年度计划进度 = 累计金额 ÷ 年度计划金额 × 100%，保留一位小数。
4. 「主要工作进展」控制在 300 字以内，只写已完成的动作与结果，不写计划性表述。
5. 「存在问题」必须具体到事项和原因，不得只写「有待加强」；确实没有问题的写「本月无」。
6. 「下一步工作计划」列 3 条，每条 40 字以内，须与存在问题或年度目标对应。
7. 重点工作表格按重要性排序，最多 3 行；「完成情况」只能填写：已完成 / 按计划推进 / 滞后 / 未启动。
8. 全文不超过 2 页，不使用图片，不出现「AI」「模型」等字样。
`

const profileSheet = `# 测试档案：综合处副主任

> 用法：打开「文件填写工作台」→「档案」→「新建档案」，把下面的值逐项填入对应输入框。

| 表单字段 | 填写内容 |
| --- | --- |
| 档案名称 | 测试档案 · 综合处副主任 |
| 角色定位 | 综合处副主任，负责月度统计、材料汇总与上报 |
| 单位/部门 | 示例单位综合处 |
| 背景 | 本人姓名张三，现任综合处副主任。在综合处工作 8 年，长期负责月度、季度统计报表与工作总结；熟悉上级报送口径，习惯先对齐数据再动笔。 |
| 职责范围 | 月度统计报表、部门工作月报、年度总结、上级专项材料 |
| 写作风格 | 简洁、正式、少用形容词；数据先行，结论在后；不使用第一人称。 |
| 约束与禁忌（每行一条） | 不得编造数据 |
|  | 金额单位为万元，保留一位小数 |
|  | 不写计划性表述冒充已完成 |
|  | 不出现「AI」「模型」「根据您提供」等字样 |

## 第二个档案（用于测试切换档案后的版本变化）

| 表单字段 | 填写内容 |
| --- | --- |
| 档案名称 | 测试档案 · 项目负责人 |
| 角色定位 | 重点项目负责人 |
| 单位/部门 | 示例单位工程技术部 |
| 背景 | 本人姓名李四。负责设备安装、调试与验收，口径偏工程进度。 |
| 职责范围 | 项目进度、质量、验收材料 |
| 写作风格 | 直述事实，强调节点与交付物。 |
| 约束与禁忌 | 不夸大进度 |
`

// Portable profile files: one single-profile document, one bundle of two.
const profileOne = {
  format: 'dsh-file-filling-profile',
  version: 1,
  profile: {
    name: '测试档案 · 综合处副主任',
    role: '综合处副主任，负责月度统计、材料汇总与上报',
    organization: '示例单位综合处',
    background: '本人姓名张三，现任综合处副主任。在综合处工作 8 年，长期负责月度、季度统计报表与工作总结；熟悉上级报送口径，习惯先对齐数据再动笔。',
    responsibilities: '月度统计报表、部门工作月报、年度总结、上级专项材料',
    style: '简洁、正式、少用形容词；数据先行，结论在后；不使用第一人称。',
    constraints: ['不得编造数据', '金额单位为万元，保留一位小数', '不写计划性表述冒充已完成', '不出现「AI」「模型」「根据您提供」等字样'],
  },
}
const profileBundle = {
  format: 'dsh-file-filling-profile',
  version: 1,
  profiles: [
    profileOne.profile,
    {
      name: '测试档案 · 项目负责人',
      role: '重点项目负责人',
      organization: '示例单位工程技术部',
      background: '本人姓名李四。负责设备安装、调试与验收，口径偏工程进度。',
      responsibilities: '项目进度、质量、验收材料',
      style: '直述事实，强调节点与交付物。',
      constraints: ['不夸大进度', '进度按周更新'],
    },
  ],
}
writeFileSync(join(OUT, 'profile-综合处副主任.profile.json'), JSON.stringify(profileOne, null, 2) + '\n', 'utf8')
writeFileSync(join(OUT, 'profiles-两个测试档案.profile.json'), JSON.stringify(profileBundle, null, 2) + '\n', 'utf8')
written.push(join(OUT, 'profile-综合处副主任.profile.json'), join(OUT, 'profiles-两个测试档案.profile.json'))

const guide = `# 手动测试指南

所有文件都在 \`manual-test/\`，该目录已加入 \`.gitignore\`，不会被提交。

## 文件清单

| 文件 | 用途 |
| --- | --- |
| 模板-部门工作月报.docx | 首选模板：含 {{占位符}}、表格、编号列表 |
| 模板-无标记月报（下发版）.docx | 真实下发样式：没有任何占位符，只有冒号标签、空段落和空白表格行 |
| 模板-项目任务书.docx | 第二个模板：测「任务书写作」类别与多模板切换 |
| 参考-上期月报.docx | 上期成稿，作为语气与结构参考 |
| 填写要求-11月月报.txt | 填写要求，交给智能体解析 |
| 参考数据-11月.xlsx | 本期真实数据（解析成事实与数字） |
| 模板-采购清单.xlsx | Excel 模板，测 XLSX 就地写入 |
| 扫描件-周报模板.png | 图片模板，测「模板识别」的 OCR 路径 |
| 扫描件-周报模板.pdf | 只有图像的 PDF，测 PDF 的 OCR 路径 |
| 乱码-申请表.docx | 排版已坏的文档，测「模板识别」的文本路径 |
| profile-综合处副主任.md | 档案字段，照着填即可（手工录入用） |
| profile-综合处副主任.profile.json | **可直接导入**的档案文件（单个档案） |
| profiles-两个测试档案.profile.json | 一个文件里装两个档案（批量导入用） |

---

## 一、准备档案

### 方式 A：从 JSON 导入（推荐，最快）

1. 打开左侧导航栏的「文件填写工作台」→「档案」。
2. 点「导入档案」，在弹窗里点「浏览」选择 「profile-综合处副主任.profile.json」。
3. 选中后会自动「预览」，显示文件里有 1 个档案；点「导入档案」。

**预期**：档案卡片立刻出现「测试档案 · 综合处副主任」，带 「v1」 标记与 4 条约束。

4. 再点一次「导入档案」，这次选 「profiles-两个测试档案.profile.json」。

**预期**：一次导入 2 个档案；因为「综合处副主任」已存在，新导入的那个会自动改名为「… (2)」，提示里写明导入的名字。

5. 也可以不选文件，直接把 JSON 粘贴进弹窗的「或直接粘贴 JSON」框，再点「导入档案」。

### 方式 B：手工逐项填写（保留的原有方式）

2. 点「新建档案」，按 「profile-综合处副主任.md」 填入第一个档案并保存。
   > 档案里没有独立的「姓名」字段：把「本人姓名张三」写进**背景**（或角色），生成时「填报人」就会被填上；不写则模型会填「待补充」——这也是一个可以观察的行为。
3. 再建第二个档案（项目负责人），用于后面的切换测试。

**预期**：两个档案出现在列表里，各带 「v1」 标记；任务页的档案下拉框里能看到它们。

### 复制档案（小改动不改动原档案）

4. 在任意档案卡片上点「复制」，弹出默认名「… 副本」，可以直接改名字后点「复制」。
5. 在副本上点「编辑」，只改「写作风格」一处，保存。

**预期**：列表里多出一个副本；原档案的写作风格**没有变化**，副本的版本是 「v1」（副本从第一天开始算）。

### 导出档案（换电脑/换版本时带走）

6. 在档案卡片上点「导出」，浏览器下载一个 「.profile.json」；「导出全部」会把所有档案装进一个文件。

**预期**：下载的 JSON 与 「profile-综合处副主任.profile.json」 结构一致（「format」 / 「version」 / 「profile」），不含 id、时间戳与版本号，可以直接拿到另一台电脑导入。


1. 打开左侧导航栏的「文件填写工作台」。
2. 进「档案」→「新建档案」，按 \「profile-综合处副主任.md\」 填入第一个档案并保存。
   > 档案里没有独立的「姓名」字段：把「本人姓名张三」写进**背景**（或角色），生成时「填报人」就会被填上；不写则模型会填「待补充」——这也是一个可以观察的行为。
3. 再建第二个档案（项目负责人），用于后面的切换测试。

**预期**：两个档案出现在列表里，各带 \「v1\」 标记；任务页的档案下拉框里能看到它们。

## 一点五、文件选择方式

任何需要选文件的地方（模板、填写要求、参考文件、识别文件、档案 JSON），点「浏览」都应**直接弹出 Windows 的打开文件窗口**，选完就回到界面并立刻生效：

- 不再先弹「选择文件夹」再在页面里点文件；
- 在窗口里按取消，界面不会有任何报错或新建；
- 文件类型下拉里能看到对应的筛选（模板只有 Word/Excel，档案只有 JSON）。

如果仍出现「先选文件夹」的旧流程，说明加载的还是旧版本，请刷新页面。

## 二、创建任务并指定模板

4. 进「填写任务」→「新建任务」，名称填「2026 年 11 月部门工作月报」，类别选「日常统计类填表」，档案选「综合处副主任」。
5. 在步骤 2 点「添加模板」，用文件浏览器选择 \`模板-部门工作月报.docx\`。

**预期**：
- 右侧渲染分栏立刻出现这份模板的预览，顶部时间轴出现 \`v1\`（模板本身）；
- 弹出「选择模板文件」时能看到检测到的占位符数量；
- 插件目录 \`%USERPROFILE%\\.dsh\\profiles\\desktop\\file-filling\` 下出现 \`tasks/<任务id>/work/current.docx\`，而**原始模板文件没有被改动**（可以对比文件修改时间）。

## 三、填写要求与参考信息

6. 点「填写要求」旁的「选择文件」，选 \`填写要求-11月月报.txt\`；再点「解析」。
7. 点「参考信息」旁的「选择文件」，选 \`参考数据-11月.xlsx\`；再点「解析」。
8. 再把 \`参考-上期月报.docx\` 作为第二条参考信息加入（不解析也可以，生成时插件会读）。

**预期**：解析后有「已解析」徽标，点「查看解析」能看到摘要、明确要求、可用数据等分组；文件行显示完整路径。

## 四、生成版本

9. 步骤 3 写一句意向，例如：「按上期月报的语气，数据用参考数据里的数，不要新增章节。」
10. 步骤 4 保持 DOCX、DOC、PDF 勾选，点「生成新版本」。

**预期**：
- 进度条推进，完成后通知「已生成 v2」；
- 右侧渲染分栏切到 v2，时间轴变成 \`v1 → v2\`，\`v2\` 高亮；
- 预览中的占位符已被真实内容替换，表格有数值；
- 版本卡片能下载 DOCX/DOC/PDF，PDF 能在浏览器里打开。

## 五、批改并沉淀 Skill

11. 在右侧预览中选中一段文字（例如金额或人数），在弹出面板里选「信息错误」，写一句说明，保存。
12. 再选一处标「需要改进」，保存。
13. 点右侧（或「版本与批改」区）的「沉淀为 Skill」，检查归纳出的规则，再点「应用为 Skill 新版本」。
14. 进「技能与类别」→「日常统计类填表」，确认版本变成 v2，展开历史能看到 v1 与变更说明。

**预期**：标记在正文中高亮，右侧列出标记；应用后弹出「已更新 Skill 到 v2」。

## 六、分叉时间轴（重点）

15. 点时间轴上的 \`v1\`（模板版本）。右侧立即回到模板预览。
16. 保持选中 v1，再点「生成新版本」。

**预期**：
- 生成出 \`v3\`，时间轴变成 \`v1 → v3\`；
- 每个版本块上都标有 月-日 时:分，能分辨两次生成相隔几分钟还是几天；最新版本带「最新」标记；
- **\`v1\` 上出现橙色的分叉标记（数字 2）**；
- 点分叉标记 → 弹出该分叉点的两个分支（各自最新版本、说明、时间），当前分支标「当前」；
- 选另一个分支 → 时间轴切回 \`v1 → v2\`，分叉标记仍在；
- 再点分叉标记可以来回切。**一条时间轴可以有多个分叉点**（在 v2 上再改一次会形成第二个分叉点）。

### 查看历史版本（后面的版本不会消失）

在 v1 → v2 → v3 这样一条线上，点 v2：

**预期**：
- 渲染分栏显示 v2；
- 时间轴仍是 v1 → v2 → v3，**v3 不会消失**，v3 上仍有「最新」标记；
- 被查看的 v2 高亮，再点 v3 即可回到最新。

只有在 v2 上再次生成、产生分叉之后，另一条分支上的版本才从时间轴隐藏（点分叉点可以切回去）。

## 六点五、任务管理
1. 切到顶部新的「任务管理」页签（它已经从填写页面里独立出来）。
2. 搜索框输入「月报」、类别选「日常统计类填表」、分别按「按版本数」「按待批改数」排序。
3. 点表格里任意一行（这一行不是当前任务时显示「进入」）——会自动跳回填写任务页并选中它。
4. 新建一个临时任务，再在表格里点它的「删除」。
4. 新建一个临时任务，再在表格里点它的「删除」。

**预期**：
- 表格列出所有任务，当前任务那一行高亮并显示「继续」；
- 搜索与筛选立刻生效，没有匹配时提示「没有匹配的任务」；
- 点行会切到该任务并把页面滚回顶部；
- 删除前有确认弹窗，确认后任务从列表消失，但任务目录下 outputs 里的文件仍在磁盘上。

### 批量归档与批量删除

1. 在任务管理表格里勾选两三个任务（或勾表头的方框全选当前筛选结果）。
2. 点「归档」。
3. 勾选「显示已归档」，确认它们还在，并带「已归档」标记。
4. 选中其中一个，点「取消归档」。
5. 再勾选一个已归档任务，点「删除所选」。

**预期**：
- 归档后这些任务从表格和左侧栏消失，但右侧仍能通过「显示已归档」找到；版本数、待批改数、更新时间都不变；
- 取消归档后任务恢复，数据完好；
- 删除前弹窗写明要删几个任务、文件仍在磁盘；确认后任务消失，但它的任务目录仍在磁盘上；
- 若某个任务正在生成，批量操作会跳过它并在提示里说明「任务正在生成中」。

### 分叉时对比两条分支用的材料

1. 在 v1 上生成一次得到 v2（此时任务里有填写要求和参考信息，意向写了「按 A 口径写」）。
2. 删掉参考信息、换一条填写要求，把意向改成「按 B 口径写」。
3. 点时间轴回到 v1，再生成一次得到 v3，于是 v1 成为分叉点。
4. 点时间轴上的橙色分叉标记。

**预期**：
- 弹窗里每条分支都标出 v2 / v3、节点数、时间与版本说明；
- 下面分三块列出：**填写要求**、**参考信息**（各以文件名片形式）、**意向与原则**（原文）；
- v2 显示的是 A 的填写要求与参考信息，v3 显示的是 B 的要求、没有参考信息、意向也是 B 的——两条分支的差异一眼可见；
- 没有材料的那一项显示「这条分支没有……」，不会留空；
- 分支卡片底部的按钮：当前分支是「查看这条分支」，另一条是「切到这条分支」。

## 六点七、填写没有占位符的真实模板（重点）

真实单位下发的表格通常没有任何占位符标记，只有「填报单位：」这样的标签、空段落和空白表格行。

1. 新建任务「无标记模板填写」，类别选「日常统计类填表」，档案选综合处副主任。
2. 模板指定「模板-无标记月报（下发版）.docx」（可以点「检查」确认占位符为 0）。
3. 加「填写要求-11月月报.txt」与「参考数据-11月.xlsx」，意向写「照着下发模板原样填，不要改动标题、章节和备注」。
4. 生成。

**预期**：
- 生成的是**同一份模板**：标题「部门工作月报（下发版）」、四个章节标题、表头「序号/重点工作/本月进展/完成情况」、末尾的备注全部原样保留；
- 「填报单位：」后面补上了单位名，「填报人：」后面补上了人名（标签文字没有被改写）；
- 「一、本月工作总体情况」下面的空段落被填成正文；
- 表格三行空白数据行被填满；内容多出来时会在表格后补行；
- 标题里**不会**出现「四、下一步工作计划1. …」这种把列表塞进标题的情况；行数不够时会插入新段落；
- 预览里没有任何占位符残留，也没有整篇被重写。

## 七、拖动渲染分栏

17. 拖动中间的分隔条，左右调整宽度。

**预期**：分栏宽度变化流畅，窄于约 280px 时停止；窗口很窄时改为上下堆叠、分隔条消失。

## 八、Excel 模板任务

18. 新建任务「11 月采购清单」，类别「日常统计类填表」，档案任选。
19. 模板选 \`模板-采购清单.xlsx\`；参考信息加入 \`参考数据-11月.xlsx\`（或直接手写一段采购数据）。
20. 生成。

**预期**：输出 XLSX + PDF（不出现 DOCX/DOC，格式勾选框随之切换）；渲染分栏以表格形式显示各工作表，占位单元格被写入，原有样式、合并单元格、公式保留。

## 九、模板识别（独立于填写任务）

21. 进「模板识别」→「选择文件」，选 \`扫描件-周报模板.png\` → 「开始识别」。

**预期**：
- 状态显示「本地 OCR 识别图片」→「智能体正在重建模板」；
- 完成后右侧渲染分栏显示重建出的模板，占位符形如 \`{{字段名}}\`；
- 结果卡片可下载、可切换；如有 OCR 识别风险，会列在「提示」里。

22. 再建一个识别任务，用 \`扫描件-周报模板.pdf\`（走 PDF 的 OCR）。
23. 再建一个识别任务，用 \`乱码-申请表.docx\`（走文本路径，不调用 OCR）。

**预期**：三个任务互不影响，各自保留结果；\`.docx\` 那个识别最快（无需 OCR）。

## 十、把识别结果当模板用

24. 在识别结果卡片上「复制文件名」，或直接到 \`%USERPROFILE%\\.dsh\\profiles\\desktop\\file-filling\\recognized/<识别id>/\` 找到生成的 \`.docx\`。
25. 新建一个填写任务，在步骤 2 指定这个文件作为模板。

**预期**：与普通模板完全一致——时间轴 v1 就是这个识别出来的模板。

## 十一、异常与边界

- 把某个模板文件改名或删除后再点生成：应提示「模板文件不可用：<原路径>」，任务里该模板标红，改回去即可恢复。
- 生成时选中某个中间版本：新版本挂在那个版本下，而不是追加到末尾。
- 关闭页面再打开：时间轴、选中版本、标记、批改都还在（数据在本地数据库）。
- 点右上角「调用模型时会发送数据」：数据流向面板应正常打开，并能跳转到设置页。

## 十二、测完清理

在插件里删除任务、识别任务与档案即可；生成的文件不会自动删除，需要手工清理 \`%USERPROFILE%\\.dsh\\profiles\\desktop\\file-filling\\tasks/\`。
`

writeFileSync(join(OUT, '填写要求-11月月报.txt'), requirementText, 'utf8')
writeFileSync(join(OUT, 'profile-综合处副主任.md'), profileSheet, 'utf8')
writeFileSync(join(OUT, 'README-手动测试指南.md'), guide, 'utf8')
written.push(join(OUT, '填写要求-11月月报.txt'), join(OUT, 'profile-综合处副主任.md'), join(OUT, 'README-手动测试指南.md'))

// Excel, image and image-only PDF need Python (openpyxl / Pillow).
const pythonScript = String.raw`
import json, os, sys
from openpyxl import Workbook
from openpyxl.styles import Font, PatternFill, Alignment, Border, Side
from openpyxl.utils import get_column_letter
from PIL import Image, ImageDraw, ImageFont

out = sys.argv[1]

thin = Side(style='thin', color='FF000000')
border = Border(left=thin, right=thin, top=thin, bottom=thin)
head_fill = PatternFill('solid', fgColor='FFD9E1F2')

# ---------------------------------------------------------- purchase template
wb = Workbook()
ws = wb.active
ws.title = '采购单'
ws['A1'] = '{{部门}} {{月份}}采购清单'
ws.merge_cells('A1:G1')
ws['A1'].font = Font(name='微软雅黑', size=14, bold=True)
ws['A1'].alignment = Alignment(horizontal='center', vertical='center')
ws.row_dimensions[1].height = 30

headers = ['序号', '物品名称', '规格', '数量', '单价（元）', '金额（元）', '备注']
for col, name in enumerate(headers, start=1):
    cell = ws.cell(row=2, column=col, value=name)
    cell.font = Font(name='微软雅黑', size=11, bold=True)
    cell.fill = head_fill
    cell.alignment = Alignment(horizontal='center', vertical='center')
    cell.border = border

rows = [
    [1, '{{物品1}}', '{{规格1}}', '{{数量1}}', '{{单价1}}', '=D3*E3', '{{备注1}}'],
    [2, '{{物品2}}', '{{规格2}}', '{{数量2}}', '{{单价2}}', '=D4*E4', '{{备注2}}'],
    [3, '{{物品3}}', '{{规格3}}', '{{数量3}}', '{{单价3}}', '=D5*E5', '{{备注3}}'],
]
for row_index, row in enumerate(rows, start=3):
    for col_index, value in enumerate(row, start=1):
        cell = ws.cell(row=row_index, column=col_index, value=value)
        cell.font = Font(name='微软雅黑', size=11)
        cell.border = border
        cell.alignment = Alignment(horizontal='center', vertical='center', wrap_text=True)

total_row = 6
ws.cell(row=total_row, column=1, value='合计')
ws.merge_cells(start_row=total_row, start_column=1, end_row=total_row, end_column=5)
ws.cell(row=total_row, column=1).font = Font(name='微软雅黑', size=11, bold=True)
ws.cell(row=total_row, column=1).alignment = Alignment(horizontal='right', vertical='center')
ws.cell(row=total_row, column=6, value='=SUM(F3:F5)').font = Font(name='微软雅黑', size=11, bold=True)
ws.cell(row=total_row, column=6).number_format = '0.00'
ws.cell(row=total_row, column=7, value='{{合计说明}}')
for col in range(1, 8):
    ws.cell(row=total_row, column=col).border = border
    ws.cell(row=total_row, column=col).alignment = Alignment(horizontal='center', vertical='center', wrap_text=True)

widths = [6, 22, 16, 8, 12, 12, 20]
for index, width in enumerate(widths, start=1):
    ws.column_dimensions[get_column_letter(index)].width = width
ws.freeze_panes = 'A3'

notes = wb.create_sheet('填表说明')
notes['A1'] = '说明'
notes['A1'].font = Font(name='微软雅黑', size=12, bold=True)
notes['A2'] = '1. 金额单位为元，保留两位小数；合计公式不要删除。'
notes['A3'] = '2. 数量按物品自身单位填写，不同单位不合并。'
notes['A4'] = '3. 备注列写明单价口径或特殊情况。'
notes.column_dimensions['A'].width = 70
wb.save(os.path.join(out, '模板-采购清单.xlsx'))

# ------------------------------------------------------------ data reference
wb2 = Workbook()
s1 = wb2.active
s1.title = '11月数据'
s1['A1'] = '2026 年 11 月综合处数据（供参考）'
s1['A1'].font = Font(name='微软雅黑', size=13, bold=True)
s1.merge_cells('A1:D1')
head = ['指标', '数值', '单位', '口径']
for col, name in enumerate(head, start=1):
    cell = s1.cell(row=2, column=col, value=name)
    cell.font = Font(name='微软雅黑', size=11, bold=True)
    cell.fill = head_fill
    cell.border = border
data = [
    ['完成事项', 128, '项', '本月新增与结转合计'],
    ['新增事项', 46, '项', '本月新受理'],
    ['办结事项', 79, '项', '本月办结'],
    ['在办事项', 3, '项', '月末仍在办'],
    ['本月合同额', 960.2, '万元', '本月确认收入'],
    ['累计合同额', 10892.1, '万元', '年初至本月末'],
    ['年度计划', 12400.0, '万元', '年初下达'],
    ['年度进度', 87.8, '%', '累计 ÷ 年度计划'],
    ['期末在岗人数', 128, '人', '含新入职 1 人'],
]
for row_index, row in enumerate(data, start=3):
    for col_index, value in enumerate(row, start=1):
        cell = s1.cell(row=row_index, column=col_index, value=value)
        cell.border = border
        cell.font = Font(name='微软雅黑', size=11)
for index, width in enumerate([18, 14, 8, 26], start=1):
    s1.column_dimensions[get_column_letter(index)].width = width

s2 = wb2.create_sheet('文字材料')
s2['A1'] = '主要进展'
s2['A2'] = '完成设备安装与单机调试；配合上级专项检查，12 项问题全部闭环；组织 2 期业务培训，覆盖 46 人次；完成年度预算调整方案并上报。'
s2['A3'] = '存在问题'
s2['A4'] = '部分项目进度滞后，主要原因是外部审批环节用时超出预期（平均 23 天，计划 15 天）；个别岗位人员尚未到位，影响工作衔接。'
s2['A5'] = '下一步计划'
s2['A6'] = '1. 加强重点项目调度，按周跟踪关键节点。'
s2['A7'] = '2. 推进未到位岗位的人员招聘与交接。'
s2['A8'] = '3. 做好年度总结与下一年度计划的编制准备。'
s2.column_dimensions['A'].width = 100
for row in s2.iter_rows(min_row=1, max_row=8, max_col=1):
    for cell in row:
        cell.alignment = Alignment(wrap_text=True, vertical='top')
        cell.font = Font(name='微软雅黑', size=11, bold=(cell.row in (1, 3, 5)))
wb2.save(os.path.join(out, '参考数据-11月.xlsx'))

# ------------------------------------------------------- scanned-looking image
font_path = r'C:\Windows\Fonts\msyh.ttc'
big = ImageFont.truetype(font_path, 40)
mid = ImageFont.truetype(font_path, 30)

def make_page():
    img = Image.new('RGB', (1240, 1754), 'white')
    d = ImageDraw.Draw(img)
    d.text((360, 90), '部门周报', font=big, fill='black')
    lines = [
        ('部门：__________', 220),
        ('周次：__________', 290),
        ('一、本周完成工作', 380),
        ('1. ______________________________', 440),
        ('2. ______________________________', 500),
        ('3. ______________________________', 560),
        ('二、存在问题', 650),
        ('______________________________', 710),
        ('三、下周计划', 800),
        ('1. ______________________________', 860),
        ('2. ______________________________', 920),
        ('部门负责人签字：__________    日期：__________', 1050),
    ]
    for text, y in lines:
        d.text((150, y), text, font=mid, fill='black')
    return img

page = make_page()
page.save(os.path.join(out, '扫描件-周报模板.png'))
# Image-only PDF: no text layer at all, so the plugin must OCR it.
page.save(os.path.join(out, '扫描件-周报模板.pdf'), 'PDF', resolution=150.0)

print(json.dumps({'ok': True, 'files': ['模板-采购清单.xlsx', '参考数据-11月.xlsx', '扫描件-周报模板.png', '扫描件-周报模板.pdf']}, ensure_ascii=False))
`

const scriptsDir = join(HERE, 'out')
mkdirSync(scriptsDir, { recursive: true })
const scriptPath = join(scriptsDir, 'make-manual-fixtures.py')
writeFileSync(scriptPath, pythonScript, 'utf8')

const result = spawnSync(PYTHON, [scriptPath, OUT], {
  encoding: 'utf8',
  windowsHide: true,
  env: { ...process.env, PYTHONIOENCODING: 'utf-8', PYTHONUTF8: '1' },
})
if (result.status !== 0) {
  console.error('python failed:', result.stderr || result.stdout)
  process.exit(1)
}
// Take the file list from the directory itself; a console round-trip would
// mangle non-ASCII names when the code page is not UTF-8.
written.length = 0
for (const name of readdirSync(OUT).sort()) written.push(join(OUT, name))

// ------------------------------------------------------------------- summary
console.log('manual-test fixtures written to', OUT)
for (const file of written) {
  console.log(' -', file.slice(OUT.length + 1).padEnd(34), `${statSync(file).size} bytes`)
}
console.log('\nNext: open the workbench and follow README-手动测试指南.md')
