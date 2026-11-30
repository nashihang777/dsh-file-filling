/**
 * Render the tour illustrations to a preview page and screenshot it, so the
 * drawings can be inspected instead of assumed.
 *
 * The component is data-driven, so its switch body is lifted straight out of
 * client.js and re-run against a tiny `h` that emits SVG text. Nothing is
 * duplicated by hand, which is what makes this a real check of the real code.
 */
import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { existsSync } from 'node:fs'
import { join, resolve } from 'node:path'

const OUT = resolve('dev/out/art-preview')
rmSync(OUT, { recursive: true, force: true })
mkdirSync(OUT, { recursive: true })

const source = readFileSync('client.js', 'utf8')
const start = source.indexOf('    function TourArt({ name, t }) {')
const end = source.indexOf('    /**\n     * The tour, shot by shot.')
if (start < 0 || end < 0) throw new Error('TourArt source not found')
const body = source.slice(start, end)

// A minimal hyperscript that produces markup instead of elements.
function h(type, props, ...children) {
  if (typeof type === 'function') return type(props)
  const attributes = Object.entries(props ?? {})
    .filter(([key]) => key !== 'children')
    .map(([key, value]) => `${key}="${String(value).replace(/"/g, '&quot;')}"`)
    .join(' ')
  const flat = children.flat(Infinity).filter(child => child !== null && child !== undefined && child !== false)
  const inner = flat.map((child) => {
    if (typeof child === 'object' && child !== null && child.markup !== undefined) return child.markup
    return String(child)
  }).join('')
  return { markup: `<${type}${attributes === '' ? '' : ` ${attributes}`}>${inner}</${type}>` }
}

// eslint-disable-next-line no-new-func
const factory = new Function('h', `${body}\nreturn TourArt;`)
const TourArt = factory(h)

const t = (key) => ({
  'tutorial.artLabel': '示意图',
  'tutorial.artProfile': '档案',
  'tutorial.artTemplate': '模板',
  'tutorial.artMaterials': '材料',
  'tutorial.artOutput': '成稿',
  'tutorial.artConstraints': '约束',
  'tutorial.artTaskName': '任务名称',
  'tutorial.artCategory': '类别',
  'tutorial.artProfilePick': '选择档案',
  'tutorial.artAi': 'AI',
  'tutorial.artGenerate': '生成',
  'tutorial.artLatest': '最新',
  'tutorial.artFork': '分叉',
  'tutorial.artMark': '批改',
  'tutorial.artPlaceholder': '占位符',
}[key] ?? key)

const arts = ['flow', 'profile', 'task', 'template', 'materials', 'generate', 'split', 'timeline', 'review', 'scan']
const cards = arts.map((name) => {
  const node = TourArt({ name, t })
  return `<figure class="card"><figcaption>${name}</figcaption>${node.markup}</figure>`
}).join('\n')

const html = `<!DOCTYPE html><html lang="zh"><head><meta charset="utf-8"><style>
:root{
  --dsw-alias-bg-base:#fff;--dsw-alias-bg-overlay:#fff;--dsw-alias-bg-layer-1:#f7f8fa;--dsw-alias-bg-layer-2:#eef0f4;
  --dsw-alias-border-l1:#dfe3ea;--dsw-alias-border-l2:#c6ccd6;--dsw-alias-label-primary:#1b1f27;--dsw-alias-label-secondary:#5b636f;
  --dsw-alias-brand-primary:#3b6ef5;--dsw-alias-state-warn-primary:#c8811a;--dsw-alias-state-success-primary:#1f8a4c;
  --ff-surface-2:#eef0f4;--ff-tint-brand:rgba(59,110,245,.12);--ff-tint-warn:rgba(200,129,26,.16);--ff-tint-success:rgba(31,138,76,.14);
}
body{margin:0;padding:20px;background:#fff;font-family:"Microsoft YaHei",sans-serif}
.grid{display:grid;grid-template-columns:repeat(2,300px);gap:14px}
.card{margin:0;padding:8px;border:1px solid #dfe3ea;border-radius:10px}
figcaption{font-size:12px;color:#5b636f;margin-bottom:4px}
svg{display:block}
</style></head><body><div class="grid">${cards}</div></body></html>`

const htmlPath = join(OUT, 'arts.html')
writeFileSync(htmlPath, html)

const browsers = [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
].filter(path => existsSync(path))
if (browsers.length === 0) {
  console.log('no browser found; wrote', htmlPath)
  process.exit(0)
}

const png = join(OUT, 'arts.png')
execFileSync(browsers[0], [
  '--headless=new',
  '--disable-gpu',
  '--hide-scrollbars',
  '--force-device-scale-factor=2',
  '--window-size=680,1400',
  `--screenshot=${png}`,
  htmlPath,
], { stdio: 'ignore', timeout: 90_000 })

console.log(existsSync(png) ? `screenshot: ${png}` : 'screenshot failed')
