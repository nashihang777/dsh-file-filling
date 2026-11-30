/**
 * Readability pass: a type scale, bigger controls, clearer affordances.
 *
 * Sizes were spread over 17 distinct pixel values between 9 and 20, which reads
 * as noise at 100% zoom. This maps them onto one scale, raises the base, and
 * makes buttons/badges/tabs/inputs visibly interactive.
 */
import { readFileSync, writeFileSync } from 'node:fs'

const path = 'client.js'
let text = readFileSync(path, 'utf8')

// ---- 1. tokens + a larger base
const rootFind = `  position:relative;height:100%;min-height:0;display:flex;flex-direction:column;overflow:hidden;
  color:var(--dsw-alias-label-primary);background:var(--dsw-alias-bg-base);font:inherit;font-size:14px;line-height:1.55;`
const rootReplace = `  /* One type scale instead of ad-hoc pixel values. */
  --ff-fs-xs:12px;--ff-fs-sm:13px;--ff-fs-md:14px;--ff-fs-lg:15px;--ff-fs-xl:17px;
  --ff-control-h:36px;--ff-control-h-sm:30px;
  --ff-ring:0 0 0 3px color-mix(in srgb,var(--dsw-alias-brand-primary) 28%,transparent);
  position:relative;height:100%;min-height:0;display:flex;flex-direction:column;overflow:hidden;
  color:var(--dsw-alias-label-primary);background:var(--dsw-alias-bg-base);font:inherit;font-size:var(--ff-fs-lg);line-height:1.6;`
if (!text.includes(rootFind)) throw new Error('root rule not found')
text = text.replace(rootFind, rootReplace)

// ---- 2. map every absolute font size in the stylesheet onto the scale
const SCALE = {
  '9': '11.5', '10': '12', '10.5': '12',
  '11': '12.5', '11.5': '13',
  '12': '13', '12.5': '13.5',
  '13': '14', '13.5': '14.5',
  '14': '15', '14.5': '15.5',
  '15': '16', '15.5': '16',
  '16': '17',
  '18': '20', '19': '21', '20': '22',
}

const cssStart = text.indexOf('.ff-root{')
const cssClose = text.indexOf('\n`', cssStart)
if (cssStart < 0 || cssClose < 0) throw new Error('css block bounds not found')
let css = text.slice(cssStart, cssClose)

const seen = new Map()
css = css.replace(/font-size:\s*([0-9.]+)px/g, (whole, value) => {
  const mapped = SCALE[value]
  if (mapped === undefined) throw new Error(`unmapped font size: ${value}`)
  seen.set(value, (seen.get(value) ?? 0) + 1)
  return `font-size:${mapped}px`
})

// ---- 3. controls: bigger, and visibly buttons
css = css.replace(
  `.ff-btn{appearance:none;font:inherit;font-size:${SCALE['13.5']}px;line-height:1;display:inline-flex;align-items:center;justify-content:center;gap:6px;border-radius:8px;border:1px solid transparent;padding:8px 12px;cursor:pointer;white-space:nowrap;transition:background .12s ease,border-color .12s ease,opacity .12s ease;color:var(--dsw-alias-label-primary)}`,
  `.ff-btn{appearance:none;font:inherit;font-size:14.5px;font-weight:550;line-height:1;display:inline-flex;align-items:center;justify-content:center;gap:7px;border-radius:9px;border:1px solid var(--dsw-alias-border-l1);padding:0 15px;min-height:var(--ff-control-h);cursor:pointer;white-space:nowrap;transition:background .12s ease,border-color .12s ease,box-shadow .12s ease,opacity .12s ease;color:var(--dsw-alias-label-primary)}
.ff-btn:focus-visible{outline:none;box-shadow:var(--ff-ring)}`,
)
css = css.replace(
  `.ff-btn-soft{background:var(--ff-surface-2);border-color:var(--dsw-alias-border-l1)}`,
  `.ff-btn-soft{background:var(--ff-surface-2);border-color:var(--dsw-alias-border-l2)}`,
)
css = css.replace(
  `.ff-btn-primary{background:var(--dsw-alias-brand-primary);color:#fff;border-color:var(--dsw-alias-brand-primary)}`,
  `.ff-btn-primary{background:var(--dsw-alias-brand-primary);color:#fff;border-color:var(--dsw-alias-brand-primary);font-weight:600;box-shadow:0 1px 2px color-mix(in srgb,var(--dsw-alias-brand-primary) 30%,transparent)}`,
)
css = css.replace(
  `.ff-btn-ghost{background:transparent;color:var(--dsw-alias-label-secondary)}`,
  `.ff-btn-ghost{background:transparent;color:var(--dsw-alias-label-primary);border-color:var(--dsw-alias-border-l1)}`,
)
css = css.replace(
  `.ff-btn-sm{padding:5px 8px;font-size:${SCALE['12.5']}px;border-radius:6px}`,
  `.ff-btn-sm{min-height:var(--ff-control-h-sm);padding:0 11px;font-size:13.5px;border-radius:7px;gap:5px}`,
)
css = css.replace(
  `.ff-btn-lg{padding:10px 16px;font-size:${SCALE['14']}px}`,
  `.ff-btn-lg{min-height:42px;padding:0 20px;font-size:16px;border-radius:10px}`,
)

// ---- 4. chips, tabs, inputs, tables
css = css.replace(
  /\.ff-badge\{display:inline-flex;align-items:center;gap:4px;font-size:13px;line-height:1\.4;padding:2px 7px;border-radius:999px;background:var\(--ff-surface-2\);color:var\(--dsw-alias-label-secondary\);border:1px solid transparent;white-space:nowrap\}/,
  `.ff-badge{display:inline-flex;align-items:center;gap:5px;font-size:12.5px;font-weight:550;line-height:1.45;padding:2px 9px;border-radius:999px;background:var(--ff-surface-2);color:var(--dsw-alias-label-secondary);border:1px solid var(--dsw-alias-border-l1);white-space:nowrap}`,
)
css = css.replace(
  `.ff-tab{appearance:none;border:0;background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:14.5px;padding:8px 12px 10px;border-bottom:2px solid transparent;cursor:pointer;white-space:nowrap;display:flex;align-items:center;gap:6px;border-radius:6px 6px 0 0}`,
  `.ff-tab{appearance:none;border:0;background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:15px;font-weight:550;padding:10px 15px 12px;border-bottom:2px solid transparent;cursor:pointer;white-space:nowrap;display:flex;align-items:center;gap:7px;border-radius:8px 8px 0 0}`,
)
css = css.replace(
  `.ff-input,.ff-select,.ff-textarea{width:100%;font:inherit;font-size:14.5px;color:var(--dsw-alias-label-primary);background:var(--dsw-alias-bg-base);border:var(--ff-border);border-radius:8px;padding:8px 10px;outline:none}`,
  `.ff-input,.ff-select,.ff-textarea{width:100%;font:inherit;font-size:14.5px;color:var(--dsw-alias-label-primary);background:var(--dsw-alias-bg-base);border:var(--ff-border-strong);border-radius:9px;padding:9px 11px;outline:none;min-height:var(--ff-control-h)}`,
)
css = css.replace(
  `.ff-input:focus,.ff-select:focus,.ff-textarea:focus{border-color:var(--dsw-alias-brand-primary);box-shadow:0 0 0 2px var(--ff-tint-brand)}`,
  `.ff-input:focus,.ff-select:focus,.ff-textarea:focus{border-color:var(--dsw-alias-brand-primary);box-shadow:var(--ff-ring)}`,
)
css = css.replace(
  `.ff-table{width:100%;border-collapse:collapse;font-size:13.5px}`,
  `.ff-table{width:100%;border-collapse:collapse;font-size:14px}`,
)
css = css.replace(
  `.ff-table th,.ff-table td{border-bottom:var(--ff-border);padding:8px 8px;text-align:left;vertical-align:top}`,
  `.ff-table th,.ff-table td{border-bottom:var(--ff-border);padding:11px 10px;text-align:left;vertical-align:top}`,
)
css = css.replace(
  `.ff-table th{font-size:13px;color:var(--dsw-alias-label-secondary);font-weight:550;background:var(--ff-surface-2)}`,
  `.ff-table th{font-size:13px;color:var(--dsw-alias-label-secondary);font-weight:600;background:var(--ff-surface-2);letter-spacing:.02em}`,
)

text = text.slice(0, cssStart) + css + text.slice(cssClose)

// ---- 5. the few inline sizes in components
for (const [from, to] of [['fontSize: 12,', 'fontSize: 13,'], ['fontSize: 11.5,', 'fontSize: 12.5,'], ['fontSize: 12.5,', 'fontSize: 13.5,']]) {
  text = text.split(from).join(to)
}

writeFileSync(path, text)
console.log('rescued sizes:', [...seen.entries()].map(([from, count]) => `${from}px×${count}`).join(' '))
console.log('font scale applied')
