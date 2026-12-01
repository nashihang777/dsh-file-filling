/**
 * Build the repository social preview (1200×630, GitHub's card size).
 *
 * Rendered from HTML rather than drawn with a canvas so the Chinese and Latin
 * type stay crisp and consistent with the plugin's own palette. Output is
 * downscaled from a 2× render, which keeps hairlines from turning to mud.
 */
import { execFileSync } from 'node:child_process'
import { mkdirSync, existsSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

const OUT = resolve('assets')
rmSync(resolve('dev/out/social'), { recursive: true, force: true })
mkdirSync(resolve('dev/out/social'), { recursive: true })
mkdirSync(OUT, { recursive: true })

const html = `<!DOCTYPE html>
<html lang="zh"><head><meta charset="utf-8"><style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body { width: 1200px; height: 630px; }
  body {
    font-family: "Microsoft YaHei", "Segoe UI", system-ui, sans-serif;
    background:
      radial-gradient(980px 560px at 80% 6%, rgba(77,124,254,.30), transparent 60%),
      radial-gradient(760px 460px at 6% 96%, rgba(46,230,176,.13), transparent 64%),
      linear-gradient(158deg, #0b101c 0%, #070a12 56%, #090c15 100%);
    color: #eef2fb;
    position: relative;
    overflow: hidden;
  }
  /* faint engineering grid */
  body::before {
    content: ""; position: absolute; inset: 0;
    background-image:
      linear-gradient(rgba(255,255,255,.045) 1px, transparent 1px),
      linear-gradient(90deg, rgba(255,255,255,.045) 1px, transparent 1px);
    background-size: 48px 48px;
    mask-image: radial-gradient(760px 520px at 22% 40%, #000 20%, transparent 78%);
  }
  /* light beam behind the document */
  .beam {
    position: absolute; left: 620px; top: -140px; width: 560px; height: 900px;
    background: linear-gradient(178deg, rgba(77,124,254,.20), rgba(77,124,254,0) 58%);
    filter: blur(38px); transform: rotate(9deg); opacity: .8;
  }
  .topline {
    position: absolute; left: 0; right: 0; top: 0; height: 3px;
    background: linear-gradient(90deg, #4d7cfe 0%, #2ee6b0 46%, rgba(46,230,176,0) 88%);
  }

  .left { position: absolute; left: 72px; top: 96px; width: 512px; z-index: 3; }
  .tag {
    display: inline-flex; align-items: center; gap: 8px;
    font-size: 13px; font-weight: 600; letter-spacing: .16em; text-transform: uppercase;
    color: #8fb0ff; border: 1px solid rgba(143,176,255,.42);
    background: rgba(77,124,254,.10);
    padding: 7px 14px; border-radius: 999px;
  }
  .tag i { width: 6px; height: 6px; border-radius: 50%; background: #2ee6b0; box-shadow: 0 0 12px #2ee6b0; }

  h1 {
    margin-top: 26px;
    font-size: 68px; line-height: 1.08; font-weight: 800; letter-spacing: -.01em;
  }
  h1 .accent {
    background: linear-gradient(96deg, #9dbcff 0%, #4d7cfe 52%, #2ee6b0 100%);
    -webkit-background-clip: text; background-clip: text; color: transparent;
  }
  .en {
    margin-top: 16px; font-size: 22px; font-weight: 500;
    color: #93a1bd; letter-spacing: .06em;
  }
  .rule { margin: 22px 0 20px; width: 92px; height: 4px; border-radius: 4px;
    background: linear-gradient(90deg, #4d7cfe, #2ee6b0); }
  .lead { font-size: 20px; line-height: 1.62; color: #c3cde2; }
  .lead b { color: #fff; font-weight: 700; }
  .lead .green { color: #2ee6b0; font-weight: 700; }

  .chips { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 26px; width: 470px; }
  .chip {
    font-size: 13px; color: #b8c6e2; padding: 6px 12px; border-radius: 8px;
    border: 1px solid rgba(255,255,255,.13); background: rgba(255,255,255,.045);
  }
  .chip.hot { color: #9ff3d8; border-color: rgba(46,230,176,.40); background: rgba(46,230,176,.10); }

  .foot { position: absolute; left: 72px; bottom: 44px; z-index: 3;
    font-family: "Cascadia Code", Consolas, "Segoe UI", monospace;
    font-size: 14px; color: #6d7b96; letter-spacing: .02em; }
  .foot b { color: #a9b8d4; font-weight: 600; }

  /* ---- the mock workbench ---- */
  .right { position: absolute; right: 56px; top: 74px; width: 512px; z-index: 3; }
  .doc {
    position: relative; border-radius: 16px; overflow: hidden;
    border: 1px solid rgba(151,177,232,.26);
    background: linear-gradient(180deg, #101728 0%, #0b111d 100%);
    box-shadow: 0 34px 80px rgba(0,0,0,.58), 0 0 0 1px rgba(255,255,255,.03) inset;
  }
  .docbar {
    display: flex; align-items: center; gap: 7px;
    padding: 11px 14px; border-bottom: 1px solid rgba(255,255,255,.08);
    background: rgba(255,255,255,.028);
  }
  .dot { width: 9px; height: 9px; border-radius: 50%; }
  .docname { margin-left: 8px; font-size: 12.5px; color: #9dadc9; letter-spacing: .02em; }
  .ver {
    margin-left: auto; font-size: 11px; font-weight: 700; color: #0a1a14;
    background: #2ee6b0; padding: 3px 9px; border-radius: 999px;
  }
  .sheet { padding: 18px 22px 20px; }
  .stitle { text-align: center; font-size: 17px; font-weight: 700; color: #f2f6ff; letter-spacing: .04em; }
  .smeta { margin-top: 10px; font-size: 10.5px; color: #8d9cb8; letter-spacing: .01em; }
  .smeta b { color: #cfe0ff; font-weight: 600; }
  .sh { margin-top: 13px; font-size: 11.5px; font-weight: 700; color: #b9cdf5; }
  .line { height: 5px; border-radius: 3px; background: rgba(255,255,255,.115); margin-top: 7px; }
  .line.filled { background: linear-gradient(90deg, rgba(46,230,176,.55), rgba(46,230,176,.18)); }
  .tbl { margin-top: 11px; border: 1px solid rgba(255,255,255,.10); border-radius: 7px; overflow: hidden; }
  .tr { display: grid; grid-template-columns: 42px 1fr 1fr; }
  .tr + .tr { border-top: 1px solid rgba(255,255,255,.08); }
  .th { font-size: 10px; color: #a9bcdd; background: rgba(255,255,255,.06); padding: 6px 8px; }
  .td { font-size: 10px; color: #d7e4ff; padding: 6px 8px; }
  .td.ok { color: #2ee6b0; font-weight: 600; }

  /* timeline under the document */
  .tl { position: relative; margin-top: 24px; height: 100px; }
  .spine {
    position: absolute; left: 37px; top: 22px; height: 2px; width: 176px;
    background: linear-gradient(90deg, rgba(77,124,254,.85), rgba(77,124,254,.45) 66%, #2ee6b0);
    border-radius: 2px;
  }
  .node {
    position: absolute; top: 0; width: 74px; text-align: center;
    padding: 6px 0 5px; border-radius: 9px;
    border: 1px solid rgba(151,177,232,.34); background: #0d1424;
    font-size: 12.5px; font-weight: 700; color: #b9cdf5;
  }
  .node small { display: block; font-size: 8.5px; font-weight: 500; color: #7d8ba8; margin-top: 2px; letter-spacing: .02em; }
  .node.now {
    border-color: #2ee6b0; color: #0a1a14; background: #2ee6b0;
    box-shadow: 0 0 26px rgba(46,230,176,.45);
  }
  .node.now small { color: rgba(10,26,20,.66); }
  .elbow-v { position: absolute; left: 124px; top: 44px; width: 2px; height: 34px;
    background: rgba(241,178,74,.72); border-radius: 2px; }
  .elbow-h { position: absolute; left: 124px; top: 76px; width: 176px; height: 2px;
    background: rgba(241,178,74,.72); border-radius: 2px; }
  .forktag { position: absolute; left: 134px; top: 52px; font-size: 9.5px;
    color: #f5c877; letter-spacing: .08em; white-space: nowrap; }
  .ghost {
    position: absolute; left: 300px; top: 57px; width: 92px; text-align: center;
    padding: 6px 0 5px; border-radius: 9px;
    border: 1px dashed rgba(241,178,74,.55); background: rgba(241,178,74,.07);
    font-size: 11px; font-weight: 600; color: #f5c877;
  }
  .ghost small { display: block; font-size: 8px; font-weight: 500; color: #b99a63; margin-top: 2px; }
  </style></head>
<body>
  <div class="topline"></div>
  <div class="beam"></div>

  <div class="left">
    <span class="tag"><i></i>DeepSeek Harness Plugin</span>
    <h1>文件填写<br><span class="accent">工作台</span></h1>
    <div class="en">FILE FILLING WORKBENCH</div>
    <div class="rule"></div>
    <div class="lead">
      <b>原地改写</b>你给的那份模板<br>
      版本一条时间轴，<span class="green">随时分叉对比</span>
    </div>
    <div class="chips">
      <span class="chip hot">无占位符也填</span>
      <span class="chip">模板识别</span>
      <span class="chip">常驻渲染分栏</span>
      <span class="chip">版本时间轴</span>
      <span class="chip">分叉对比</span>
      <span class="chip">批改沉淀 Skill</span>
    </div>
  </div>

  <div class="right">
    <div class="doc">
      <div class="docbar">
        <span class="dot" style="background:#f2635a"></span>
        <span class="dot" style="background:#f5c451"></span>
        <span class="dot" style="background:#3ecf72"></span>
        <span class="docname">部门工作月报.docx</span>
        <span class="ver">v3</span>
      </div>
      <div class="sheet">
        <div class="stitle">部门工作月报</div>
        <div class="smeta">填报单位：<b>示例单位综合处</b>　　填报人：<b>张三</b></div>

        <div class="sh">一、本月工作总体情况</div>
        <div class="line filled" style="width:96%"></div>
        <div class="line filled" style="width:88%"></div>

        <div class="sh">二、主要工作进展</div>
        <div class="tbl">
          <div class="tr">
            <span class="th">序号</span><span class="th">重点工作</span><span class="th">完成情况</span>
          </div>
          <div class="tr">
            <span class="td">1</span><span class="td">设备安装调试</span><span class="td ok">已完成</span>
          </div>
          <div class="tr">
            <span class="td">2</span><span class="td">专项检查整改</span><span class="td ok">已完成</span>
          </div>
          <div class="tr">
            <span class="td">3</span><span class="td">业务培训</span><span class="td ok">已完成</span>
          </div>
        </div>
      </div>
    </div>

    <div class="tl">
      <div class="spine"></div>
      <div class="node" style="left:0">v1<small>原始模板</small></div>
      <div class="node" style="left:88px">v2<small>09-30 14:02</small></div>
      <div class="node now" style="left:176px">v3<small>最新</small></div>
      <div class="elbow-v"></div>
      <div class="elbow-h"></div>
      <div class="forktag">分叉</div>
      <div class="ghost">另一分支<small>数据保留</small></div>
    </div>
  </div>

  <div class="foot"><b>github.com/nashihang777/dsh-file-filling</b>　·　MIT　·　npm i @nashihang777/dsh-file-filling</div>
</body></html>`

const htmlPath = resolve('dev/out/social/preview.html')
writeFileSync(htmlPath, html)

const browser = [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
].filter(path => existsSync(path))[0]
if (browser === undefined) {
  console.log('no browser found; wrote', htmlPath)
  process.exit(0)
}

const rawPng = resolve('dev/out/social/preview-2x.png')
execFileSync(browser, [
  '--headless=new',
  '--disable-gpu',
  '--hide-scrollbars',
  '--force-device-scale-factor=2',
  '--window-size=1200,630',
  `--screenshot=${rawPng}`,
  htmlPath,
], { stdio: 'ignore', timeout: 90_000 })

const target = join(OUT, 'social-preview.png')
const python = process.env.DSH_PYTHON || 'python'
execFileSync(python, ['-c', `
from PIL import Image
src = Image.open(r"${rawPng}").convert("RGB")
src = src.resize((1200, 630), Image.LANCZOS)
src.save(r"${target}", optimize=True)
print("size", src.size)
`], { stdio: 'inherit', env: { ...process.env, PYTHONIOENCODING: 'utf-8', PYTHONUTF8: '1' } })

console.log('social preview written to', target)
