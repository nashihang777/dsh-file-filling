/**
 * Screenshot the tour at shrinking panel sizes.
 *
 * Same real stylesheet and real illustration; the placement comes from
 * tourLayout() lifted out of client.js, so this shows what the code will do.
 */
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

const OUT = resolve('dev/out/tour-sizes')
rmSync(OUT, { recursive: true, force: true })
mkdirSync(OUT, { recursive: true })

const source = readFileSync('client.js', 'utf8')

// Stylesheet
const cssStart = source.indexOf('.ff-root{')
const cssEnd = source.indexOf('\n`', cssStart)
const pluginCss = source.slice(cssStart, cssEnd)

// tourLayout
const layoutStart = source.indexOf('    function tourLayout({ rect, cardHeight, panelWidth, panelHeight }) {')
const bodyStart = source.indexOf(') {', layoutStart) + 2
let depth = 0
let layoutEnd = -1
for (let index = bodyStart; index < source.length; index += 1) {
  if (source[index] === '{') depth += 1
  else if (source[index] === '}') { depth -= 1; if (depth === 0) { layoutEnd = index + 1; break } }
}
// eslint-disable-next-line no-new-func
const tourLayout = new Function(`${source.slice(layoutStart, layoutEnd)}\nreturn tourLayout;`)()

// illustration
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
const art = (name) => TourArt({ name, t: key => (key === 'tutorial.artLabel' ? '示意图' : key) }).markup

const sizes = [
  { w: 900, h: 640, label: '900 × 640' },
  { w: 620, h: 380, label: '620 × 380' },
  { w: 400, h: 300, label: '400 × 300' },
  { w: 320, h: 240, label: '320 × 240' },
]

const cards = sizes.map((size) => {
  // A target two-thirds down the panel, as a materials section would sit.
  const rect = { left: 30, top: Math.round(size.h * 0.55), width: size.w - 60, height: 56 }
  const layout = tourLayout({ rect, cardHeight: 320, panelWidth: size.w, panelHeight: size.h })
  const floating = layout.mode === 'floating'
  const style = layout.style === null
    ? ''
    : `left:${layout.style.left}px;top:${layout.style.top}px;width:${layout.style.width}px;`
  const dim = floating
    ? `<div class="ff-tour-dim" style="left:${rect.left - 6}px;top:${rect.top - 6}px;width:${rect.width + 12}px;height:${rect.height + 12}px"></div>`
    : '<div class="ff-tour-dim is-solid"></div>'
  const showArt = layout.mode === 'floating' || layout.mode === 'centred'
  return `<figure>
    <figcaption>${size.label} · <b>${layout.mode}</b></figcaption>
    <div class="stage ff-root" style="width:${size.w}px;height:${size.h}px">
      <div class="mock"><div class="bar" style="width:45%"></div><div class="bar" style="width:70%"></div>
        <div class="target" style="margin-top:${Math.round(size.h * 0.34)}px"></div></div>
      <div class="ff-tour is-${layout.mode}">
        ${dim}
        <div class="ff-tour-callout${layout.mode === 'centred' ? ' is-centred' : ''}" style="${style}">
          <div class="ff-tour-head"><span class="ff-tour-step">4/14</span><strong class="ff-tour-title">指定模板</strong>
            <button class="ff-tour-exit">退出引导</button><button class="ff-tour-close">×</button></div>
          ${showArt ? `<div class="ff-tour-art">${art('template')}</div>` : ''}
          <p class="ff-tour-line">就是单位下发的那份表；点「浏览」选完立刻生效。</p>
          <p class="ff-tour-hint">没有占位符也能填，只改空白处，不重写整份文档。</p>
          <div class="ff-tour-dots"><button class="ff-tour-dot is-done"></button><button class="ff-tour-dot is-active"></button><button class="ff-tour-dot"></button></div>
          <div class="ff-tour-actions"><button class="ff-btn ff-btn-soft ff-btn-sm">去填写页</button><span class="ff-spacer"></span>
            <button class="ff-btn ff-btn-ghost ff-btn-sm">上一步</button><button class="ff-btn ff-btn-primary ff-btn-sm">下一步</button></div>
        </div>
      </div>
    </div>
  </figure>`
}).join('\n')

const html = `<!DOCTYPE html><html lang="zh"><head><meta charset="utf-8"><style>
:root{
  --dsw-alias-bg-base:#fff;--dsw-alias-bg-overlay:#fff;--dsw-alias-bg-layer-1:#f7f8fa;--dsw-alias-bg-layer-2:#eef0f4;
  --dsw-alias-border-l1:#dfe3ea;--dsw-alias-border-l2:#c6ccd6;--dsw-alias-label-primary:#1b1f27;--dsw-alias-label-secondary:#5b636f;
  --dsw-alias-brand-primary:#3b6ef5;--dsw-alias-state-warn-primary:#c8811a;--dsw-alias-state-success-primary:#1f8a4c;--dsw-alias-state-error-primary:#c0392b;
  --ff-surface-2:#eef0f4;--ff-tint-brand:rgba(59,110,245,.12);--ff-tint-brand-strong:rgba(59,110,245,.22);
  --ff-tint-warn:rgba(200,129,26,.16);--ff-tint-success:rgba(31,138,76,.14);--ff-border:1px solid #dfe3ea;--ff-border-strong:1px solid #c6ccd6;
}
body{margin:0;padding:16px;font-family:"Microsoft YaHei",sans-serif;background:#e6e8ec}
figure{margin:0 0 18px}
figcaption{font-size:12px;color:#3a4048;margin-bottom:4px}
.stage{position:relative;background:#fff;overflow:hidden;border-radius:10px;border:1px solid #c6ccd6}
.mock{position:absolute;inset:0;padding:14px;display:block}
.bar{height:12px;border-radius:4px;background:#eef0f4;margin-bottom:10px}
.target{height:56px;border-radius:8px;background:#eef0f4;border:1px solid #dfe3ea}
${pluginCss}
</style></head><body>${cards}</body></html>`

const htmlPath = join(OUT, 'sizes.html')
writeFileSync(htmlPath, html)

const browser = ['C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe']
  .filter(path => existsSync(path))[0]
if (!browser) { console.log('no browser; wrote', htmlPath); process.exit(0) }

const png = join(OUT, 'sizes.png')
execFileSync(browser, [
  '--headless=new', '--disable-gpu', '--hide-scrollbars', '--force-device-scale-factor=2',
  '--window-size=980,1620', `--screenshot=${png}`, htmlPath,
], { stdio: 'ignore', timeout: 90_000 })
console.log(existsSync(png) ? `screenshot: ${png}` : 'screenshot failed')
