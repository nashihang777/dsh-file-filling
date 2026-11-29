# 文件填写工作台（DSH 插件）

[English](README.en.md) · [GitHub](https://github.com/nashihang777/dsh-file-filling) · [Gitee](https://gitee.com/shijiehanghai/dsh-file-filling)

本地优先的填写工作流插件：左侧导航栏入口、独立主页面，管理填写档案（Profile）、按类别维护的 Skill、模板识别与填写任务。右侧常驻**渲染分栏**实时显示智能体正在编辑的那份文件；版本以**单时间轴**呈现，支持从任意历史版本分叉。

**模板不导入、不复制、不保存**：任务只记录你用文件选择器指定的绝对路径。指定后插件把模板**复制成任务的工作副本**，之后智能体始终改写这份工作文件（不另存新文件）；原始模板永远留在时间轴起点，你指定的文件本身不被改动。

## 功能一览

- **填写任务**：一个任务对应一份要交付的文件。任务内四步：选 Profile → 模板与填写要求 → 参考信息与意向 → 生成；顶部「材料与生成 / 版本与批改」可直达对应区域。
- **任务管理**：填写页面下方列出全部任务（类别、档案、版本数、待批改数、状态、更新时间），可搜索、按类别筛选、按时间/版本数/待批改数排序；点任意一行进入该任务继续填写。
- **批量归档 / 批量删除**：左侧勾选框可多选（表头可全选当前筛选结果）。归档只是把任务从列表和左侧栏收起来，数据、版本、文件都原样保留，取消归档即恢复；「显示已归档」可查看。批量删除会逐个执行并报告失败项（正在生成中的任务会被拒绝），删除后任务与版本历史出库，已生成的文件仍留在磁盘。
- **Profile（档案）**：确定填写背景、角色定位、单位、职责、写作风格与约束，可维护多个，只存在本地数据库。可以逐项手工填写，也可以**从标准 JSON 文件导入**（方便换电脑、换插件版本时迁移），或**复制**一份再做小改动而不动原档案；档案可导出为 JSON。
- **模板按路径引用**：在任务里用内置文件浏览器（或直接填绝对路径）指定 `.docx` / `.xlsx`；插件当场读取结构、列占位符，但不复制。模板改动后下一次生成立即生效；模板被移动或删除时，任务会标红并提示重新指定。
- **智能体解析**：填写要求与参考文件解析成摘要、明确要求、可用事实与数据、格式口径、约束、风险点；解析结果写入数据库，原始文件仍留在你原处。
- **渲染分栏（常驻）**：右侧一栏始终渲染当前文件，点击时间轴上的任意版本即可切换；拖动分隔条可调整宽度。智能体正在编辑时它显示的正是那份工作文件。
- **单时间轴 + 分叉**：每次填写都在工作文件上原地改写，并把这次结果快照成时间轴上的新版本（每个版本都落盘，永不删除）。时间轴始终画到当前分支的最新版本——点旧版本只是"查看"，后面的新版本不会消失；只有分叉点上另一条分支才隐藏。每个版本都标注时间（月-日 时:分）。点分叉点可以看该点的所有分支并切换，一条时间轴可以有多个分叉点。
- **模板识别**：独立于填写任务的功能。图片、扫描件或排版已坏的文档先由本地 OCR（Windows OCR，离线）读出文字，再由智能体重建成一份可用的 `.docx` 初始模板；你可以用别的软件继续改，也可以直接拿去当模板。识别结果同样在右侧渲染分栏里预览。
- **生成**：按类别 Skill 填写。Word 逐占位符替换（保留原格式），Excel 按单元格回写（保留样式/合并/公式）。默认附带 DOCX、DOC、PDF（Excel 为 XLSX、PDF）。
- **批改**：在页内文字预览中选中内容，标记为信息错误、需要改进、需要删除、格式问题、表格错误、图片错误、内容缺失或其他，并写说明；可打开 PDF 核对版式。
- **Skill 沉淀**：批改后由技能维护智能体把标记归纳为可迁移规则，写入该类别的 Skill 新版本；旧版本可回溯。类别可自建，内置「通用填写」「日常统计类填表」「任务书写作」。
- **迭代**：换模板位置、补充要求/参考、更换 Profile 后再次生成；工作文件始终是同一份，历史在时间轴上累积。
- **变更历史**：Profile 修改、Skill 版本、任务操作、版本生成、批改与 Skill 应用全部记录在本地数据库。

## 安装

在 DSH 的 **插件** 页面选择“添加插件”，指向本仓库目录（`package.json` 所在目录）：

```bash
git clone https://github.com/nashihang777/dsh-file-filling.git
# 或：git clone https://gitee.com/shijiehanghai/dsh-file-filling.git
```

安装后从左侧导航栏的“文件填写工作台”图标进入。首次使用先在“档案”中创建一个 Profile。

> 包名为 `@local/dsh-file-filling`：这是一个以本地目录链接方式安装的 bundle，不改动 npm 命名空间。

## 数据与隐私

默认 `<DSH_PROFILE_DIR>/file-filling/`，结构见 [docs/DETAIL.md](docs/DETAIL.md)。数据库只存：档案、Skill 及其历史版本、任务、模板与材料的**路径**、解析结果、版本元数据、批改标记和变更历史；生成的文件在 `tasks/<id>/outputs/v<N>/`。

插件自己不收集、不上传任何数据，也不会复制你的模板与参考文件，它们始终留在你指定的位置。

但要清楚一件事：**填写与解析都由智能体调用模型 API 完成**。点击“解析”或“生成”时，相关内容会发送给 DSH 中配置的模型供应商——解析时是该文件的文本内容与任务名称/类别，生成时是 Profile 字段、模板结构与文本、已解析的材料、你的意向，以及上一版正文与批改标记。供应商是否留存、是否用于训练由其条款决定，插件无法控制。

**想真正做到数据不出本机，请在 DSH 中把模型换成在本机运行的服务**（例如本机启动一个 OpenAI 兼容推理服务并在 DSH 中配置为该 provider）。这样智能体调用模型时也不会离开这台机器。页面右上角的状态标签点开即可看到这份说明。

本地 HTTP 接口只接受回环地址请求，写入校验同源，且不返回 CORS 头。

## 模型与转换器

生成与解析使用 DSH 当前默认模型，也可在“设置”中固定 provider/model。PDF 与 DOC 依赖本机 Microsoft Word/Excel（Windows COM）或 LibreOffice；没有转换器时仍生成 DOCX/XLSX 并给出提示，DOC 会退化为 Word 可打开的 HTML `.doc`。

## 给主智能体的工具

插件注册 `file_filling` 工具：`overview`、`list_tasks`、`get_task`、`list_skills`、`create_task`、`start_generation`、`job_status`、`submit_version`。`get_task` 返回任务简报（含模板路径与其结构）与输出目录，主智能体写完后用 `submit_version` 把文件登记为新版本。类别 Skill 注册为 `file-filling-*`。

## 开发自检

```powershell
node --check index.js
node --check client.js
node dev\docx-smoke.mjs
node dev\xlsx-smoke.mjs
node dev\pdf-smoke.mjs
node dev\service-smoke.mjs
node dev\timeline-smoke.mjs   # 工作副本、时间轴、分叉
node dev\migrate-smoke.mjs    # 旧数据库升级
node dev\leftover-smoke.mjs   # 遗留数据清理
node dev\render-smoke.mjs     # 真实渲染每个组件
node dev\ocr-smoke.mjs        # 本地 Windows OCR
node dev\scope-check.cjs      # 未声明标识符
node dev\scan-unbound-t.cjs   # t() 未绑定
```

手工测试用的模板、档案与测试文件由脚本生成，产物在 `manual-test/`（已忽略，不提交）：

```powershell
node dev\make-manual-test.mjs        # 生成模板/数据/扫描件/测试指南
node dev\fixtures-smoke.mjs          # 校验这些文件确实能打开
```

生成后打开工作台，按 `manual-test/README-手动测试指南.md` 逐步操作。

## 许可

[MIT](LICENSE)
