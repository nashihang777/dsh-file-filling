# 文件填写工作台 · `@nashihang777/dsh-file-filling`

[![topic: dsh-plugin](https://img.shields.io/badge/topic-dsh--plugin-0b7285)](https://github.com/topics/dsh-plugin)
[![npm](https://img.shields.io/npm/v/@nashihang777/dsh-file-filling?label=npm)](https://www.npmjs.com/package/@nashihang777/dsh-file-filling)
[![license: MIT](https://img.shields.io/badge/license-MIT-green)](https://github.com/nashihang777/dsh-file-filling/blob/main/LICENSE)

**简体中文** · [English](README.en.md) · [GitHub](https://github.com/nashihang777/dsh-file-filling) · [npm](https://www.npmjs.com/package/@nashihang777/dsh-file-filling)

![文件填写工作台 for DeepSeek Harness](https://raw.githubusercontent.com/nashihang777/dsh-file-filling/main/assets/social-preview.png)

> **DeepSeek Harness 插件**：把「每个月都要重填一遍的表格」变成一条流水线——智能体始终**原地改写你给的那份模板**，版本排成一条可回溯、可分叉的时间轴。
> A local-first document filling workbench for DeepSeek Harness: the agent rewrites the very template you supplied, and every version lives on one forkable timeline.

左侧导航栏入口、独立主页面，集中管理**填写档案（Profile）**、按类别维护的 **填写 Skill**、**模板识别**与**填写任务**。右侧常驻**渲染分栏**实时显示智能体正在编辑的那份文件；版本以**单时间轴**呈现，支持从任意历史版本分叉。

**模板不导入、不复制、不保存**：任务只记录你用文件选择器指定的绝对路径。指定后插件把模板**复制成任务的工作副本**，之后智能体始终改写这份工作文件（不另存新文件）；原始模板永远留在时间轴起点，你指定的文件本身不被改动。

## 安装

### 在 DeepSeek Harness（Windows 桌面版）中安装

1. 打开 **DeepSeek Harness**。
2. 在左侧边栏底部（或「设置」里）打开 **「插件」**。
3. 点击 **「添加插件」**。
4. 在输入框中填入插件名：

   ```text
   @nashihang777/dsh-file-filling
   ```

5. 点击 **「安装」**，等待安装完成。
6. 左侧导航栏出现 **「文件填写工作台」** 图标，点击即可进入。

首次进入后建议先点右上角 **「新手教程」**，跟着高亮走一遍（约 2 分钟），它会依次指给你看：新建档案 → 新建任务 → 指定模板 → 添加填写要求与参考信息 → 写意向 → 生成 → 渲染分栏与时间轴。

### 其他安装方式

**命令行 / 智能体工具**：

```text
plugin_manager install_bundle  target=@nashihang777/dsh-file-filling@0.11.4
```

版本号可省略（默认 `latest`），或用 `@x.y.z` 固定版本。

**从源码安装**（想改代码时）：

```bash
git clone https://github.com/nashihang777/dsh-file-filling.git
# 或：git clone https://gitee.com/shijiehanghai/dsh-file-filling.git
```

然后在「插件 → 添加插件」里指向 `package.json` 所在目录。

### 环境要求

- **Windows 10/11**（模板识别依赖 Windows OCR；PDF / DOC 转换依赖本机 Microsoft Office 或 LibreOffice，缺失时仍生成 DOCX/XLSX）。
- DSH 已配置可用的模型供应商——填写与解析都要调用模型。

维护者发布流程（标签触发 GitHub Actions → npm Trusted Publishing）见 [RELEASING.md](RELEASING.md)。

## 功能一览

- **填写任务**：一个任务对应一份要交付的文件。任务内四步：选 Profile → 模板与填写要求 → 参考信息与意向 → 生成；顶部「材料与生成 / 版本与批改」可直达对应区域。
- **任务管理**（独立页签）：列出全部任务（类别、档案、版本数、待批改数、状态、更新时间），可搜索、按类别筛选、按时间/版本数/待批改数排序；点任意一行进入该任务继续填写。
- **批量归档 / 批量删除**：左侧勾选框可多选（表头可全选当前筛选结果）。归档只是把任务从列表和左侧栏收起来，数据、版本、文件都原样保留，取消归档即恢复；「显示已归档」可查看。批量删除会逐个执行并报告失败项（正在生成中的任务会被拒绝），删除后任务与版本历史出库，已生成的文件仍留在磁盘。
- **Profile（档案）**：确定填写背景、角色定位、单位、职责、写作风格与约束，可维护多个，只存在本地数据库。可以逐项手工填写，也可以**从标准 JSON 文件导入**（方便换电脑、换插件版本时迁移），或**复制**一份再做小改动而不动原档案；档案可导出为 JSON。
- **模板按路径引用**：点「浏览」直接弹出系统的选择文件窗口，选完即用（也可以直接填绝对路径）；插件当场读取结构、列占位符，但不复制。模板改动后下一次生成立即生效；模板被移动或删除时，任务会标红并提示重新指定。
- **智能体解析**：填写要求与参考文件解析成摘要、明确要求、可用事实与数据、格式口径、约束、风险点；解析结果写入数据库，原始文件仍留在你原处。
- **渲染分栏（常驻）**：右侧一栏始终渲染当前文件，点击时间轴上的任意版本即可切换；拖动分隔条可调整宽度。智能体正在编辑时它显示的正是那份工作文件。
- **单时间轴 + 分叉**：每次填写都在工作文件上原地改写，并把这次结果快照成时间轴上的新版本（每个版本都落盘，永不删除）。时间轴始终画到当前分支的最新版本——点旧版本只是"查看"，后面的新版本不会消失；只有分叉点上另一条分支才隐藏。每个版本都标注时间（月-日 时:分）。点分叉点可以看该点的所有分支并切换，一条时间轴可以有多个分叉点。
- **分支对比**：选择分叉时，每条分支都列出**它当时用的填写要求、参考信息，以及意向与原则**（每个版本都会记录这份快照），所以能看清两条分支为什么不同，而不只是版本号。
- **模板识别**：独立于填写任务的功能。图片、扫描件或排版已坏的文档先由本地 OCR（Windows OCR，离线）读出文字，再由智能体重建成一份可用的 `.docx` 初始模板；你可以用别的软件继续改，也可以直接拿去当模板。识别结果同样在右侧渲染分栏里预览。
- **生成**：按类别 Skill 填写，三种模板都能处理——
  - **有占位符**（`{{字段}}`）：逐项替换，模板其余内容与格式原样保留；
  - **没有任何占位符**（现实里绝大多数下发表格都是这样）：智能体拿到模板的可定位结构（每个段落、每个表格单元格的 id，空白处会标注"通常需要填写"），只按位置精确填写——「填报单位：」这种标签后追加内容，空段落整段替换，空白单元格逐个写入，行数不够时补行，章节不够时插入段落；标题、章节、表头、备注与版式一律不动，不会重写整篇文档；
  - **Excel**：按单元格回写，保留样式、合并与公式。

  默认附带 DOCX、DOC、PDF（Excel 为 XLSX、PDF）。
- **批改**：在页内文字预览中选中内容，标记为信息错误、需要改进、需要删除、格式问题、表格错误、图片错误、内容缺失或其他，并写说明；可打开 PDF 核对版式。
- **Skill 沉淀**：批改后由技能维护智能体把标记归纳为可迁移规则，写入该类别的 Skill 新版本；旧版本可回溯。类别可自建，内置「通用填写」「日常统计类填表」「任务书写作」。
- **迭代**：换模板位置、补充要求/参考、更换 Profile 后再次生成；工作文件始终是同一份，历史在时间轴上累积。
- **变更历史**：Profile 修改、Skill 版本、任务操作、版本生成、批改与 Skill 应用全部记录在本地数据库。

## 数据与隐私

默认 `<DSH_PROFILE_DIR>/file-filling/`，结构见 [docs/DETAIL.md](docs/DETAIL.md)。数据库只存：档案、Skill 及其历史版本、任务、模板与材料的**路径**、解析结果、版本元数据、批改标记和变更历史；生成的文件在 `tasks/<id>/outputs/v<N>/`。

插件自己不收集、不上传任何数据，也不会复制你的模板与参考文件，它们始终留在你指定的位置。

但要清楚一件事：**填写与解析都由智能体调用模型 API 完成**。点击“解析”或“生成”时，相关内容会发送给 DSH 中配置的模型供应商——解析时是该文件的文本内容与任务名称/类别，生成时是 Profile 字段、模板结构与文本、已解析的材料、你的意向，以及上一版正文与批改标记。供应商是否留存、是否用于训练由其条款决定，插件无法控制。

**想真正做到数据不出本机，请在 DSH 中把模型换成在本机运行的服务**（例如本机启动一个 OpenAI 兼容推理服务并在 DSH 中配置为该 provider）。这样智能体调用模型时也不会离开这台机器。页面右上角的状态标签点开即可看到这份说明。

本地 HTTP 接口只接受回环地址请求，写入校验同源，且不返回 CORS 头。

## 模型与转换器

生成与解析使用 DSH 当前默认模型，也可在“设置”中固定 provider/model。PDF 与 DOC 依赖本机 Microsoft Word/Excel（Windows COM）或 LibreOffice；没有转换器时仍生成 DOCX/XLSX 并给出提示，DOC 会退化为 Word 可打开的 HTML `.doc`。

## 研发与架构

`index.js` 是宿主半边（服务、HTTP 路由、`file_filling` 工具）；`client.js` 是 Web 客户端半边（侧边栏入口 + 主页面 + 渲染分栏）；`lib/` 下是无第三方依赖的实现：`docx.js` / `xlsx.js` / `zip.js` 读写 OOXML，`docx-edit.js` 按段落与单元格 id 原位改写，`pdf-text.js` 抽取 PDF 文本，`ocr.js` 调 Windows OCR，`convert.js` 用 Office COM 或 LibreOffice 转换，`history.js` 维护版本 DAG，`store.js` 是本地库与迁移。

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
node dev\timeline-smoke.mjs     # 工作副本、时间轴、分叉
node dev\timeline-view-smoke.mjs # 查看历史版本不影响可见版本
node dev\migrate-smoke.mjs      # 旧数据库升级
node dev\leftover-smoke.mjs     # 遗留数据清理
node dev\render-smoke.mjs       # 真实渲染每个组件
node dev\ocr-smoke.mjs          # 本地 Windows OCR
node dev\dialog-smoke.mjs       # 系统文件窗口与中文路径
node dev\docx-edit-smoke.mjs    # 无占位符模板原位填写
node dev\batch-smoke.mjs        # 批量归档 / 删除
node dev\branch-info-smoke.mjs  # 分支材料对比
node dev\profile-smoke.mjs      # 档案 JSON 导入导出
node dev\scope-check.cjs        # 未声明标识符
node dev\scan-unbound-t.cjs     # t() 未绑定
node dev\structure-check.cjs    # 渲染树结构与括号层级
node dev\depth.cjs <from> <to>  # 打印指定行区间的括号深度（排查括号错位）
node dev\i18n-check.cjs         # 中英文案键齐全
node dev\layout-check.cjs       # 字号下限与控件可见性
node dev\tutorial-check.cjs     # 新手教程内容与顺序
node dev\tour-fit-check.cjs     # 引导在任意窗口尺寸可用
node dev\privacy-check.cjs      # 隐私与敏感信息
node dev\pack-check.cjs         # 发布内容不含私有文件
```

手工测试用的模板、档案与测试文件由脚本生成，产物在 `manual-test/`（已忽略，不提交）：

```powershell
node dev\make-manual-test.mjs        # 生成模板/数据/扫描件/测试指南
node dev\fixtures-smoke.mjs          # 校验这些文件确实能打开
```

生成后打开工作台，按 `manual-test/README-手动测试指南.md` 逐步操作。

仓库里的示意图与渲染预览也由脚本生成（需要本机 Chrome 或 Edge，产物在 `dev/out/`）：

```powershell
node dev\make-social-preview.mjs   # 本 README 顶部的社交预览图 → assets/
node dev\art-preview.mjs           # 新手教程的插图
node dev\tour-preview.mjs          # 引导卡片布局
node dev\tour-sizes.mjs            # 引导在四种窗口尺寸下的样子
```

## 许可

[MIT](LICENSE)
