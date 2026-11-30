/**
 * Render one tour step as a static page using the plugin's own CSS, so the
 * callout can be inspected (size, spotlight cut-out, footer dots) without the app.
 */
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

const OUT = resolve('dev/out/tour-preview')
rmSync(OUT, { recursive: true, force: true })
mkdirSync(OUT, { recursive: true })

const source = readFileSync('client.js', 'utf8')

// The plugin's stylesheet.
const cssStart = source.indexOf('.ff-root{')
const cssEnd = source.indexOf('\n`', cssStart)
const pluginCss = source.slice(cssStart, cssEnd)

// One illustration, rendered through the component itself.
const artStart = source.indexOf('    function TourArt({ name, t }) {')
const artEnd = source.indexOf('    /**\n     * The tour, shot by shot.')
function h(type, props, ...children) {
  if (typeof type === 'function') return type(props)
  const attributes = Object.entries(props ?? {})
    .filter(([key]) => key !== 'children')
    .map(([key, value]) => `${key}="${String(value).replace(/"/g, '&quot;')}"`)
    .join(' ')
  const inner = children.flat(Infinity)
    .filter(child => child !== null && child !== undefined && child !== false)
    .map(child => (child && child.markup !== undefined ? child.markup : String(child)))
    .join('')
  return { markup: `<${type}${attributes === '' ? '' : ` ${attributes}`}>${inner}</${type}>` }
}
// eslint-disable-next-line no-new-func
const TourArt = new Function('h', `${source.slice(artStart, artEnd)}\nreturn TourArt;`)(h)
const t = (key) => (key === 'tutorial.artLabel' ? '示意图' : key)

const art = TourArt({ name: 'timeline', t }).markup

const html = `<!DOCTYPE html><html lang="zh"><head><meta charset="utf-8"><style>
:root{
  --dsw-alias-bg-base:#fff;--dsw-alias-bg-overlay:#fff;--dsw-alias-bg-layer-1:#f7f8fa;--dsw-alias-bg-layer-2:#eef0f4;
  --dsw-alias-border-l1:#dfe3ea;--dsw-alias-border-l2:#c6ccd6;--dsw-alias-label-primary:#1b1f27;--dsw-alias-label-secondary:#5b636f;
  --dsw-alias-brand-primary:#3b6ef5;--dsw-alias-state-warn-primary:#c8811a;--dsw-alias-state-success-primary:#1f8a4c;--dsw-alias-state-error-primary:#c0392b;
  --ff-surface-2:#eef0f4;--ff-tint-brand:rgba(59,110,245,.12);--ff-tint-brand-strong:rgba(59,110,245,.22);
  --ff-tint-warn:rgba(200,129,26,.16);--ff-tint-success:rgba(31,138,76,.14);
}
body{margin:0;font-family:"Microsoft YaHei",sans-serif;background:#c9ccd2}
${pluginCss}
.stage{position:relative;width:760px;height:520px;margin:20px auto;background:#fff;overflow:hidden;border-radius:12px}
.mock{position:absolute;inset:0;padding:20px;display:flex;flex-direction:column;gap:12px}
.mockbar{height:14px;border-radius:4px;background:#eef0f4}
.target{margin-top:auto;height:70px;border-radius:10px;background:#eef0f4;border:1px solid #dfe3ea}
</style></head><body>
<div class="stage ff-root">
  <div class="mock">
    <div class="mockbar" style="width:40%"></div>
    <div class="mockbar" style="width:70%"></div>
    <div class="mockbar" style="width:55%"></div>
    <div class="target" id="target"></div>
  </div>
  <div class="ff-tour">
    <div class="ff-tour-dim" id="dim"></div>
    <div class="ff-tour-callout" id="callout">
      <div class="ff-tour-head">
        <span class="ff-tour-step">10/14</span>
        <strong class="ff-tour-title">上面是版本时间轴</strong>
        <button class="ff-tour-close">×</button>
      </div>
      <div class="ff-tour-art">${art}</div>
      <p class="ff-tour-line">一格一个版本，带时间；点旧版本只是看，后面的不会消失。</p>
      <p class="ff-tour-hint">在旧版本上再生成会分叉，点分叉点可对比两条分支的材料再切换。</p>
      <div class="ff-tour-dots">
        <button class="ff-tour-dot is-done"></button><button class="ff-tour-dot is-active"></button><button class="ff-tour-dot"></button>
      </div>
      <div class="ff-tour-actions">
        <button class="ff-btn ff-btn-soft ff-btn-sm">去填写页</button>
        <span class="ff-spacer"></span>
        <button class="ff-btn ff-btn-ghost ff-btn-sm">上一步</button>
        <button class="ff-btn ff-btn-primary ff-btn-sm">下一步</button>
      </div>
    </div>
  </div>
</div>
<div class="stage ff-root" style="height:380px">
  <div class="mock"><div class="mockbar" style="width:40%"></div></div>
  <div class="ff-tour">
    <div class="ff-tour-dim is-solid"></div>
    <div class="ff-tour-callout is-centred">
      <div class="ff-tour-head">
        <span class="ff-tour-step">1/14</span>
        <strong class="ff-tour-title">一张图看懂它</strong>
      </div>
      <div class="ff-tour-art">${TourArt({ name: 'flow', t }).markup}</div>
      <p class="ff-tour-line">档案 + 模板 + 材料 → 智能体在原地写出成稿。</p>
      <div class="ff-tour-dots">
        <button class="ff-tour-dot is-active"></button><button class="ff-tour-dot"></button><button class="ff-tour-dot"></button>
      </div>
      <div class="ff-tour-actions"><span class="ff-spacer"></span><button class="ff-btn ff-btn-primary ff-btn-sm">下一步</button></div>
    </div>
  </div>
</div>
<script>
// Place the spotlight and the callout exactly as the component does.
const stage = document.querySelector('.stage');
const base = stage.getBoundingClientRect();
const target = document.getElementById('target').getBoundingClientRect();
const rect = { left: target.left - base.left, top: target.top - base.top, width: target.width, height: target.height };
const dim = document.getElementById('dim');
dim.style.left = (rect.left - 6) + 'px';
dim.style.top = (rect.top - 6) + 'px';
dim.style.width = (rect.width + 12) + 'px';
dim.style.height = (rect.height + 12) + 'px';
// Same rules as calloutStyle(): measure, then prefer below, then above, then clamp.
const callout = document.getElementById('callout');
const width = 320;
const height = callout.offsetHeight;
const panelHeight = base.height;
const left = Math.max(10, Math.min(base.width - width - 10, rect.left + rect.width / 2 - width / 2));
const below = rect.top + rect.height + 14;
const above = rect.top - height - 14;
const top = (below + height <= panelHeight - 10) ? below : (above >= 10 ? above : Math.max(10, Math.min(panelHeight - height - 10, below)));
callout.style.width = width + 'px';
callout.style.left = left + 'px';
callout.style.top = top + 'px';
</script>
</body></html>`

const htmlPath = join(OUT, 'tour.html')
writeFileSync(htmlPath, html)

const browser = ['C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe']
  .filter(path => existsSync(path))[0]
if (!browser) { console.log('no browser; wrote', htmlPath); process.exit(0) }

const png = join(OUT, 'tour.png')
execFileSync(browser, [
  '--headless=new', '--disable-gpu', '--hide-scrollbars', '--force-device-scale-factor=2',
  '--window-size=800,1000', `--screenshot=${png}`, htmlPath,
], { stdio: 'ignore', timeout: 90_000 })
console.log(existsSync(png) ? `screenshot: ${png}` : 'screenshot failed')
