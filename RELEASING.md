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
plugin_manager install_bundle  target=@nashihang777/dsh-file-filling@0.11.3
```

版本号可省略（默认 `latest`），或用 `@x.y.z` 固定版本。安装后插件会出现在左侧导航栏。

## 手动演练（不发布）

GitHub → **Actions → publish → Run workflow**。只执行 `npm publish --dry-run`，
用来确认 workflow 能拿到 OIDC 权限、包内容正确。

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
