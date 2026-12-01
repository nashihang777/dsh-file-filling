# 发布流程（GitHub Actions → npm，Trusted Publishing）

本仓库通过 `.github/workflows/publish.yml` 发布：

- 推送 `v*` 标签 → 校验后发布到 npm；
- 手动触发（Actions → publish → Run workflow）→ 只做 `npm publish --dry-run`。

发布使用 **npm Trusted Publishing（OIDC）**：不保存任何长期 npm 令牌，GitHub Actions
用自身的 OIDC 身份换取一次性发布凭据，并自动生成 provenance（可验证"这个版本确实来自这个仓库的这次提交"）。

## 一次性配置（首次发布必做）

Trusted Publishing 只能配置在 **npm 上已存在** 的包上，所以第一步必须本机手动发布一次。

### 1. 引导发布（bootstrap）

```bash
cd dsh-file-filling-plugin
npm login                 # 若尚未登录
npm publish               # 会按 publishConfig.access=public 发布；开了 2FA 会要 OTP
```

这一步不需要创建长期令牌。发布后用 `npm view @nashihang777/dsh-file-filling version` 确认。

### 2. 配置 Trusted Publisher

npmjs.com → 包页面 → **Settings → Trusted publishing** → 添加 GitHub Actions：

| 字段 | 值 |
|---|---|
| Organization or user | `nashihang777` |
| Repository | `dsh-file-filling` |
| Workflow filename | `publish.yml` |
| Environment | 留空（除非你要用环境审批） |
| **Permissions** | 必须包含 **`npm publish`**（不能只有 `npm stage publish`） |

也可以用 npm CLI（npm 12+）直接设置：

```bash
npx npm@latest trust github \
  --repo nashihang777/dsh-file-filling \
  --file publish.yml \
  --allow-publish
```

> **这一步是 `403 OIDC permission denied` 的唯一常见原因。**
> 引入 staged publishing 后，trust relationship 的权限是按命令细分的：短时令牌只能执行被授予的命令。
> 列表显示 `Permissions: npm stage publish` 而不含 `npm publish` 时，CI 里的 `npm publish` 必然被拒，
> 与 owner/repo/workflow 填得是否正确无关。

### 3. 确认仓库条件

- 仓库必须 **public**：`--provenance` 需要公开源码；
- workflow 已声明 `permissions: id-token: write`（OIDC 必需，只有 publish job 需要）；
- 发布 job 使用 **Node 24**（自带 npm ≥ 11.5，Trusted Publishing 的最低要求）。

## 日常发布

```bash
# 1. 升版本号并打标签（会同时提交 package.json 与标签）
npm version patch -m "release: v%s"      # 或 minor / major

# 2. 推提交与标签，触发发布
git push origin main --tags
git push gitee main --tags
```

workflow 的 `verify` 会先跑一遍再发布：语法检查、`dev/privacy-check.cjs`（隐私与敏感信息）、
`package.json` 与标签版本一致性、`dev/pack-check.cjs`（确认 tarball 里不含 `dev/`、
`manual-test/`、`db.json` 等）。任何一项不过，publish job 不会执行。

发布后验证：

```bash
npm view @nashihang777/dsh-file-filling version
npm view @nashihang777/dsh-file-filling dist.tarball
```

## 安装

```text
plugin_manager install_bundle  target=@nashihang777/dsh-file-filling@0.11.4
```

版本号可省略（默认 `latest`），或用 `@x.y.z` 固定版本。安装后插件会出现在左侧导航栏。

## 手动演练（不发布）

GitHub → **Actions → publish → Run workflow**。只执行 `npm publish --dry-run`，
用来确认 workflow 能拿到 OIDC 权限、包内容正确。

## GitHub Release 文案（v0.11.4，首个公开版本）

在 GitHub 上：**Releases → Draft a new release**，按下表填写。

### Tag / Target

- **Choose a tag**：`v0.11.4`（若还没建，直接在这里输入并选 “Create new tag on publish”）
- **Target**：`main`
- **Release title**：

  ```text
  v0.11.4 · 文件填写工作台 · 首个公开版本
  ```

- 勾选 **Set as the latest release**

### Release notes（整段复制）

````markdown
**文件填写工作台**首个公开版本，npm 包名 [`@nashihang777/dsh-file-filling`](https://www.npmjs.com/package/@nashihang777/dsh-file-filling)。

> 把「每个月都要重填一遍的表格」变成一条流水线：智能体始终**原地改写你给的那份模板**，版本排成一条可回溯、可分叉的时间轴。

![文件填写工作台](https://raw.githubusercontent.com/nashihang777/dsh-file-filling/main/assets/social-preview.png)

## 安装

在 **DeepSeek Harness**（Windows 桌面版）中：**「插件」→「添加插件」→ 输入 `@nashihang777/dsh-file-filling` →「安装」**。

或使用命令行：

```text
plugin_manager install_bundle  target=@nashihang777/dsh-file-filling@0.11.4
```

安装后左侧导航栏出现「文件填写工作台」。首次进入点右上角「新手教程」，跟着高亮走一遍（约 2 分钟）。

## 亮点

- **原地改写，不另存新文件** — 智能体改写的是你指定的那份模板的工作副本；原始模板永远留在时间轴起点，你给的文件本身不被改动。
- **无占位符也能填** — 真实下发件通常没有任何标记。插件把每个段落和表格单元格的 id 交给智能体，只按位置补全：标签后追加、空段落替换、空白单元格写入、行数不够补行、章节不够插段；标题、章节、表头、备注与版式一律不动。
- **单时间轴 + 分叉** — 每个版本都落盘、永不删除，并标注日期时刻。点旧版本只是查看，后面的新版本不会消失；在旧版本上再生成即形成分叉点。
- **分支对比** — 选分叉时，每条分支都列出它当时用的**填写要求、参考信息与意向原则**，能看清两条分支为什么不同。
- **常驻渲染分栏** — 右侧始终渲染当前版本，可拖动宽度；选中文字就在原位打批改标记。
- **模板识别** — 图片、扫描件、纯图像 PDF、乱码文档先经**本地 Windows OCR** 读出文字，再由智能体重建为可填写的 `.docx` 模板。
- **批改沉淀 Skill** — 标记被归纳成该类别的可迁移规则，下一次生成自动生效。
- **任务管理与批量操作** — 可搜索表格，支持批量归档（只隐藏）与批量删除（不动磁盘上的成稿）。
- **图形化新手教程** — 14 步聚光灯引导，直接高亮真实控件；窗口缩小到任意尺寸都不会卡住。

## 隐私

档案、Skill、时间轴与批改标记只存在本地数据库；插件不收集、不上传任何数据，也不复制你的模板与参考文件。**但填写与解析由智能体调用模型 API 完成**，调用期间相关内容会发送给 DSH 中配置的模型供应商——想让数据不出本机，请把 DSH 指向本机模型服务。本地 HTTP 接口只接受回环地址、写入校验同源、不返回 CORS 头。

## 环境要求

- **Windows 10/11**（模板识别依赖 Windows OCR）
- DSH 已配置可用模型；PDF / DOC 转换需要本机 Microsoft Office 或 LibreOffice（缺失时仍产出 DOCX/XLSX）

## 已知限制

- 跨页长表格的重复表头、签字盖章位置不会被填；多余的空白行不会自动删除。
- 模板识别结果是「建议稿」，正式使用前建议在 Word 里过一遍格式。

## 校验

语法检查、隐私审计（`dev/privacy-check.cjs`）、发布内容检查（`dev/pack-check.cjs`）与 20 余个冒烟/静态检查在 CI 的 `verify` 任务里全部通过后才允许发布。

完整变更见 [CHANGELOG.md](https://github.com/nashihang777/dsh-file-filling/blob/main/CHANGELOG.md)。
````

### 发布后确认

1. Release 页面的卡片应显示社交预览图（仓库 **Settings → Social preview** 上传
   `assets/social-preview.png` 后生效）。
2. `npm view @nashihang777/dsh-file-filling version` 返回 `0.11.4`。
3. 主题页 <https://github.com/topics/dsh-plugin> 几分钟后能搜到本仓库。

---

## 仓库 About 设置

仓库主页右侧 **About → ⚙**：

| 字段 | 值 |
|---|---|
| **Description** | 见下方 |
| **Website** | `https://www.npmjs.com/package/@nashihang777/dsh-file-filling` |
| **Topics** | 见下方 20 个 |

**Description**（226 字符，GitHub 上限 350）：

```text
A local-first workbench for filling real-world Word/Excel forms in DeepSeek Harness: the agent rewrites the very template you supply, and every version lives on one forkable timeline. 插件 → 添加插件 → @nashihang777/dsh-file-filling
```

**Topics**（20 个，全部小写与连字符）：

```text
dsh-plugin, deepseek-harness, dsh, cordis-plugin, plugin, ai-agent, llm,
document-automation, form-filling, docx, xlsx, word, excel, office, pdf, ocr,
template, versioning, local-first, javascript
```

命令行一次设置完（需要 `gh` 且已登录）：

```bash
gh repo edit nashihang777/dsh-file-filling \
  --description "A local-first workbench for filling real-world Word/Excel forms in DeepSeek Harness: the agent rewrites the very template you supply, and every version lives on one forkable timeline. 插件 → 添加插件 → @nashihang777/dsh-file-filling" \
  --homepage "https://www.npmjs.com/package/@nashihang777/dsh-file-filling" \
  --add-topic dsh-plugin,deepseek-harness,dsh,cordis-plugin,plugin,ai-agent \
  --add-topic llm,document-automation,form-filling,docx,xlsx,word \
  --add-topic excel,office,pdf,ocr,template,versioning,local-first,javascript
```

## 进入 GitHub `dsh-plugin` 主题页（做收录）

**没有申请入口、没有审核**：<https://github.com/topics/dsh-plugin> 是 GitHub 根据仓库的
**Topics** 自动聚合的页面。只要仓库是 **public** 且 Topics 里有 `dsh-plugin`，几分钟后就会出现在
该主题页（以及 `topic:dsh-plugin` 搜索结果里）。

具体做法：

1. 仓库主页右侧 **About → ⚙**；
2. **Topics** 里加入 `dsh-plugin`（可一次加多个）；
3. 保存。GitHub 通常几分钟内完成索引，`https://github.com/topics/dsh-plugin` 上按 **Most stars**
   排序，新仓库会在较后分页。

提高被看到的机会（主题页排序只看 star 与活跃度，但这些决定别人是否点进来）：

- **Description 写清一句话价值 + 安装方式**，主题页与搜索结果里都会显示；
- **Topics 覆盖同义检索词**（`deepseek-harness`、`dsh`、`docx`、`form-filling` 等），
  别人搜相关词时也能命中；
- **README 顶部放预览图与一段安装命令**，GitHub 搜索会对 README 建索引；
- 发 **Release**（本文件上一节），仓库主页会显示版本与更新记录，显得活跃；
- 仓库 **Settings → Social preview** 上传 `assets/social-preview.png`，分享卡片才好看。

验证是否收录：

```text
https://github.com/search?q=topic%3Adsh-plugin+user%3Anashihang777&type=repositories
```

返回本仓库即说明 Topics 生效。

> 注意：`dsh-plugin` 是**公共**主题（目前 3 万余个仓库），GitHub 不会因为仓库小而拒绝收录；
> 但如果仓库是 private，或 Topics 拼错（`dsh_plugin`、`DSH-Plugin`），就不会出现在页面上。

## 故障排查

| 现象 | 原因 / 处理 |
|---|---|
| **`403 ... OIDC permission denied for this action`** | trust relationship **没有授予 `npm publish`** 权限（只有 `npm stage publish`）。到 Trusted publishing 编辑该条目勾上 `npm publish`；或 `npx npm@latest trust github ... --allow-publish`。注意日志里 provenance 可能已"签名成功"，容易误判成仓库配置错 |
| `EOTP` / `two-factor authentication` | 首次手动发布需要 OTP；CI 发布（OIDC）不需要 |
| `403 Forbidden` / `404 Not Found`（无 OIDC 字样） | Trusted Publisher 的 owner/repo/workflow 填写不一致，或登录账号没有该 scope 的发布权 |
| `npm ERR! ... id-token` | workflow 缺少 `id-token: write`，或跑在 self-hosted runner 上 |
| `tag vX.Y.Z does not match package.json version` | 先 `npm version` 再打标签，别手工改标签 |
| `Cannot publish over existing version` | 版本号未递增（含"引导发布后又推同一版本标签"的情况）；npm 不允许重复发布 |
| `--provenance` 报错 | 仓库不是 public；或换成了企业 registry |
| 推了分支但没发布 | workflow 只响应 `v*` 标签推送，`git push --tags` 才会触发 |

> 区分两种 403：**带 `OIDC permission denied`** = 授权权限问题；
> **不带** = 身份/路径不匹配。provenance 签名成功只说明 GitHub 侧 OIDC 正常，不代表 npm 授权通过。

## 备选方案：granular token（仅当 Trusted Publishing 不可用）

1. npm → Access Tokens → Granular Access Token：给 `@nashihang777` 读写权限，勾选 **Bypass 2FA**；
2. 令牌写入仓库 Secret `NPM_TOKEN`；
3. workflow 的 publish 步骤加回 `env: NODE_AUTH_TOKEN: ${{ secrets.NPM_TOKEN }}`，
   并去掉 `id-token: write` 与 `--provenance`。

## 安全约定

- 优先 OIDC：没有长期令牌可泄露；
- 若必须用令牌：最小 scope、定期轮换、只存 GitHub Secret，绝不写进仓库；
- 只从标签发布，避免任意分支误发；
- 发布前 `dev/privacy-check.cjs` 会拦下家目录路径、凭据形状、手机号邮箱；
- `dev/pack-check.cjs` 会拦下 `dev/`、`manual-test/`、`db.json` 这类不该进 tarball 的文件。
