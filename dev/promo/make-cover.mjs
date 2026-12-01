/**
 * Bilibili cover (ending up ~1920×1080; B站 shows it small, so the type is huge
 * and the message is one sentence).
 *
 * Regenerate with: node dev/promo/make-cover.mjs
 */
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

const ROOT = resolve('.')
const WORK = join(ROOT, 'dev/out/promo')
const OUTPUT_DIR = join(ROOT, 'other_video')
const OUTPUT = join(OUTPUT_DIR, 'B站封面.png')

const CHROME = [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
].find(path => existsSync(path))
if (CHROME === undefined) throw new Error('Chrome or Edge is required')

mkdirSync(WORK, { recursive: true })
mkdirSync(OUTPUT_DIR, { recursive: true })

const html = `<!DOCTYPE html><html lang="zh"><head><meta charset="utf-8"><style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body { width: 1920px; height: 1080px; }
  body {
    font-family: "Microsoft YaHei", "Segoe UI", system-ui, sans-serif;
    color: #eef2fb; overflow: hidden; position: relative;
    background:
      radial-gradient(1200px 760px at 88% 2%, rgba(59,110,245,.36), transparent 60%),
      radial-gradient(900px 620px at 2% 100%, rgba(46,230,176,.16), transparent 64%),
      linear-gradient(156deg, #0c1220 0%, #070a12 58%, #0a0d16 100%);
  }
  body::before {
    content: ""; position: absolute; inset: 0;
    background-image:
      linear-gradient(rgba(255,255,255,.045) 1px, transparent 1px),
      linear-gradient(90deg, rgba(255,255,255,.045) 1px, transparent 1px);
    background-size: 72px 72px;
    mask-image: radial-gradient(1200px 820px at 24% 36%, #000 16%, transparent 74%);
  }
  .topline { position: absolute; left: 0; right: 0; top: 0; height: 6px;
    background: linear-gradient(90deg, #3b6ef5 0%, #2ee6b0 46%, rgba(46,230,176,0) 90%); }

  .left { position: absolute; left: 92px; top: 150px; width: 900px; z-index: 3; }
  .tag { display: inline-flex; align-items: center; gap: 12px; font-size: 26px; font-weight: 700;
    letter-spacing: .14em; color: #9dbcff; border: 1px solid rgba(143,176,255,.45);
    background: rgba(59,110,245,.14); padding: 12px 24px; border-radius: 999px; }
  .tag i { width: 11px; height: 11px; border-radius: 50%; background: #2ee6b0;
    box-shadow: 0 0 18px #2ee6b0; }
  h1 { margin-top: 42px; font-size: 128px; line-height: 1.12; font-weight: 900; letter-spacing: -.02em; }
  h1 .b { display: block; }
  h1 .hl { background: linear-gradient(96deg, #9dbcff 0%, #6e96ff 46%, #2ee6b0 100%);
    -webkit-background-clip: text; background-clip: text; color: transparent; }
  .sub { margin-top: 34px; font-size: 40px; line-height: 1.5; color: #c3cde2; font-weight: 600; }
  .sub b { color: #2ee6b0; }
  .pills { margin-top: 40px; display: flex; gap: 16px; flex-wrap: wrap; }
  .pill { font-size: 24px; font-weight: 600; color: #d7e2f8; padding: 11px 20px; border-radius: 10px;
    border: 1px solid rgba(255,255,255,.16); background: rgba(255,255,255,.055); }
  .pill.hot { color: #9ff3d8; border-color: rgba(46,230,176,.42); background: rgba(46,230,176,.10); }

  .foot { position: absolute; left: 92px; bottom: 62px; z-index: 3; display: flex; align-items: center; gap: 18px;
    font-family: "Cascadia Code", Consolas, monospace; font-size: 25px; color: #8d9cb8; }
  .foot b { color: #cfe0ff; font-family: "Microsoft YaHei", sans-serif; font-size: 27px; }

  /* document card */
  .doc { position: absolute; right: 96px; top: 132px; width: 760px; z-index: 3;
    background: #fff; color: #1b1f27; border-radius: 18px; padding: 30px 34px;
    box-shadow: 0 40px 100px rgba(0,0,0,.62); transform: rotate(-1.2deg); }
  .docbar { display: flex; align-items: center; gap: 9px; margin-bottom: 20px; }
  .dot { width: 12px; height: 12px; border-radius: 50%; }
  .docname { margin-left: 10px; font-size: 20px; color: #5b636f; }
  .ver { margin-left: auto; font-size: 18px; font-weight: 800; color: #06221a;
    background: #2ee6b0; padding: 5px 14px; border-radius: 999px; }
  .dtitle { font-family: "黑体", SimHei, sans-serif; font-size: 34px; font-weight: 800;
    text-align: center; margin-bottom: 18px; }
  .dmeta { font-size: 19px; color: #40474f; margin-bottom: 18px; }
  .dh { font-family: "黑体", SimHei, sans-serif; font-size: 22px; font-weight: 800; margin: 16px 0 8px; }
  .dp { font-size: 19px; line-height: 1.7; color: #2b3240; }
  table { width: 100%; border-collapse: collapse; margin-top: 8px; font-size: 18px; }
  th, td { border: 1px solid #c9cfd8; padding: 8px 10px; text-align: left; }
  th { background: #eef0f4; font-weight: 700; text-align: center; }
  .ok { color: #0d7a5a; font-weight: 800; }

  /* timeline chips under the card */
  .tl { position: absolute; right: 96px; top: 830px; z-index: 4; display: flex; align-items: center; gap: 16px; }
  .node { display: flex; flex-direction: column; align-items: center; gap: 2px; min-width: 132px;
    padding: 12px 18px; border-radius: 13px; border: 1px solid rgba(151,177,232,.4);
    background: #0d1424; font-size: 26px; font-weight: 800; color: #b9cdf5; }
  .node small { font-size: 16px; font-weight: 600; color: #7d8ba8; }
  .node.now { background: #2ee6b0; border-color: #2ee6b0; color: #06221a;
    box-shadow: 0 0 40px rgba(46,230,176,.6); }
  .node.now small { color: rgba(6,34,26,.72); }
  .seg { width: 54px; height: 4px; border-radius: 4px; background: linear-gradient(90deg, #3b5fa8, #6f8fe0); }
</style></head><body>
  <div class="topline"></div>

  <div class="left">
    <span class="tag"><i></i>DeepSeek Harness 插件</span>
    <h1>
      <span class="b">表格</span>
      <span class="b hl">别再重填了</span>
    </h1>
    <div class="sub">智能体<b>原地改写</b>你的模板，版本自动排成时间轴</div>
    <div class="pills">
      <span class="pill hot">没有占位符也能填</span>
      <span class="pill">扫描件识别</span>
      <span class="pill">版本可分叉</span>
      <span class="pill">数据留在本地</span>
    </div>
  </div>

  <div class="doc">
    <div class="docbar">
      <span class="dot" style="background:#f2635a"></span>
      <span class="dot" style="background:#f5c451"></span>
      <span class="dot" style="background:#3ecf72"></span>
      <span class="docname">部门工作月报.docx</span>
      <span class="ver">v3 · 已填写</span>
    </div>
    <div class="dtitle">部门工作月报</div>
    <div class="dmeta">填报单位：<b>示例单位综合处</b>　　填报人：<b>张三</b></div>
    <div class="dh">一、本月工作总体情况</div>
    <div class="dp">本月完成事项 <b>128</b> 项，办结 <b>79</b> 项，合同额 <b>960.2</b> 万元，年度进度 <b>87.8%</b>。</div>
    <div class="dh">二、主要工作进展</div>
    <table>
      <tr><th>序号</th><th>重点工作</th><th>完成情况</th></tr>
      <tr><td>1</td><td>设备安装调试</td><td class="ok">已完成</td></tr>
      <tr><td>2</td><td>专项检查整改</td><td class="ok">已完成</td></tr>
      <tr><td>3</td><td>业务培训</td><td class="ok">已完成</td></tr>
    </table>
  </div>

  <div class="tl">
    <div class="node">v1<small>原始模板</small></div>
    <div class="seg"></div>
    <div class="node">v2<small>10-30 14:02</small></div>
    <div class="seg"></div>
    <div class="node now">v3<small>最新</small></div>
  </div>

  <div class="foot"><b>文件填写工作台</b>　@nashihang777/dsh-file-filling</div>
</body></html>`

const htmlPath = join(WORK, 'cover.html')
writeFileSync(htmlPath, html)

const raw = join(WORK, 'cover@2x.png')
execFileSync(CHROME, [
  '--headless=new', '--disable-gpu', '--hide-scrollbars',
  '--force-device-scale-factor=2', '--window-size=1920,1080',
  `--screenshot=${raw}`, htmlPath,
], { stdio: 'ignore', timeout: 120_000 })

const python = process.env.DSH_PYTHON || 'python'
execFileSync(python, ['-c', `
from PIL import Image
img = Image.open(r"${raw}").convert("RGB").resize((1920, 1080), Image.LANCZOS)
img.save(r"${OUTPUT}", optimize=True)
print("cover", img.size)
`], { stdio: 'inherit', env: { ...process.env, PYTHONIOENCODING: 'utf-8', PYTHONUTF8: '1' } })

console.log('cover written to', OUTPUT)
