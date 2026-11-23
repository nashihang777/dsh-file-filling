# 文件填写工作台（DSH 插件）

[English](README.en.md) · [GitHub](https://github.com/nashihang777/dsh-file-filling) · [Gitee](https://gitee.com/shijiehanghai/dsh-file-filling)

本地优先的填写工作流插件：左侧导航栏入口、独立主页面，管理填写档案（Profile）、模板库、按类别维护的 Skill 与填写任务。支持生成 DOCX/DOC/PDF（Excel 主模板为 XLSX/PDF）、页内批改标记、把批改沉淀为 Skill 新版本，并保留全部版本与变更历史。

## 功能一览

- **填写任务**：一个任务对应一份要交付的文件。任务内四步：选 Profile → 模板与填写要求 → 参考信息与意向 → 生成；顶部「材料与生成 / 版本与批改」可直达对应区域。
- **Profile（档案）**：确定填写背景、角色定位、单位、职责、写作风格与约束，可维护多个，只存在本地数据库。
- **模板库**：登记 Word/Excel 模板，任务引用；首个模板为主模板，决定版式与占位符。
- **智能体解析**：填写要求与参考文件解析成摘要、明确要求、可用事实与数据、格式口径、约束、风险点。
- **生成版本**：按类别 Skill 填写。Word 模板有占位符时逐项替换（保留原格式），Excel 模板按单元格回写（保留样式/合并/公式），无模板时生成完整文档结构。默认输出 DOCX、DOC、PDF；Excel 任务为 XLSX、PDF。旧版本与旧文件永不删除。
- **批改**：在页内文字预览中选中内容，标记为信息错误、需要改进、需要删除、格式问题、表格错误、图片错误、内容缺失或其他，并写说明；可打开 PDF 核对版式。
- **Skill 沉淀**：批改后由技能维护智能体把标记归纳为可迁移规则，写入该类别的 Skill 新版本；旧版本可回溯。类别可自建，内置「通用填写」「日常统计类填表」「任务书写作」。
- **迭代**：补充模板、要求、参考信息或更换 Profile 后再次生成，得到新版本。
- **变更历史**：Profile 修改、Skill 版本、任务操作、版本生成、批改与 Skill 应用全部记录在本地数据库。

## 安装

在 DSH 的 **插件** 页面选择“添加插件”，指向本仓库目录（`package.json` 所在目录）：

```bash
git clone https://github.com/nashihang777/dsh-file-filling.git
# 或在无法访问 GitHub 时用 Gitee：git clone https://gitee.com/shijiehanghai/dsh-file-filling.git
```

安装后从左侧导航栏的“文件填写工作台”图标进入。首次使用先在“档案”中创建一个 Profile。

> 包名为 `@local/dsh-file-filling`：这是一个以本地目录链接方式安装的 bundle，不改动 npm 命名空间。

## 数据与隐私

默认 `<DSH_PROFILE_DIR>/file-filling/`，结构见 [docs/DETAIL.md](docs/DETAIL.md)。所有档案、Skill 及其历史版本、任务、版本、批改与文件变更历史保存在 `db.json`；生成的文件保存在 `tasks/<id>/outputs/v<N>/`，不会随版本迭代被删除。

Profile 与 Skill 不联网；只有点击“解析”或“生成”时，相关内容会发送给用户在 DSH 中配置的模型服务。本地 HTTP 接口只接受回环地址请求，写入校验同源，且不返回 CORS 头。

## 模型与转换器

生成与解析使用 DSH 当前默认模型，也可在“设置”中固定 provider/model。PDF 与 DOC 依赖本机 Microsoft Word/Excel（Windows COM）或 LibreOffice；没有转换器时仍生成 DOCX/XLSX 并给出提示，DOC 会退化为 Word 可打开的 HTML `.doc`。

## 给主智能体的工具

插件注册 `file_filling` 工具：`overview`、`list_tasks`、`get_task`、`list_skills`、`create_task`、`start_generation`、`job_status`、`submit_version`。`get_task` 返回任务简报与输出目录，主智能体写完后用 `submit_version` 把文件登记为新版本。类别 Skill 注册为 `file-filling-*`。

## 开发自检

```powershell
node --check index.js
node --check client.js
node dev\docx-smoke.mjs
node dev\xlsx-smoke.mjs
node dev\pdf-smoke.mjs
node dev\service-smoke.mjs
```

## 许可

[MIT](LICENSE)
