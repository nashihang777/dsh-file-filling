/**
 * The tour must not trap a user in a small window.
 *
 * tourLayout() is the whole placement decision, so it is lifted out of client.js
 * and run against a grid of panel sizes and target positions. For every
 * combination the resulting card box must lie inside the panel, and the mode must
 * be one that keeps the buttons reachable.
 */
const fs = require('node:fs')

const source = fs.readFileSync(process.argv[2] ?? 'client.js', 'utf8')

let failures = 0
function check(label, condition, detail = '') {
  if (condition) console.log(`PASS ${label}`)
  else { failures += 1; console.log(`FAIL ${label}${detail ? ` - ${detail}` : ''}`) }
}

// ---- extract the pure placement function and evaluate it
const start = source.indexOf('    function tourLayout({ rect, cardHeight, panelWidth, panelHeight }) {')
if (start < 0) throw new Error('tourLayout not found')
let depth = 0
let end = -1
const bodyStart = source.indexOf(') {', start)
if (bodyStart < 0) throw new Error('tourLayout body missing')
for (let index = bodyStart + 2; index < source.length; index += 1) {
  if (source[index] === '{') depth += 1
  else if (source[index] === '}') { depth -= 1; if (depth === 0) { end = index + 1; break } }
}
if (end < 0) throw new Error('tourLayout body not closed')
const body = source.slice(start, end)
// eslint-disable-next-line no-new-func
const tourLayout = new Function(`${body}\nreturn tourLayout;`)()

check('the layout decision is a pure function', typeof tourLayout === 'function')

// ---- a grid of real-world panel sizes, including the awkward ones
const sizes = [
  { w: 1400, h: 900, label: 'wide desktop' },
  { w: 1100, h: 760, label: 'laptop' },
  { w: 900, h: 600, label: 'split with the editor' },
  { w: 760, h: 460, label: 'narrow panel' },
  { w: 620, h: 380, label: 'short panel' },
  { w: 480, h: 340, label: 'very short panel' },
  { w: 400, h: 300, label: 'phone-ish' },
  { w: 320, h: 240, label: 'minimum' },
]

const targets = [
  { label: 'near the top', rect: { left: 40, top: 30, width: 120, height: 32 } },
  { label: 'in the middle', rect: { left: 200, top: 260, width: 160, height: 60 } },
  { label: 'at the bottom', rect: { left: 60, top: 520, width: 300, height: 80 } },
  { label: 'full width', rect: { left: 0, top: 120, width: 900, height: 200 } },
  { label: 'no target', rect: null },
]

const cardHeights = [180, 320, 520]

let insideEverywhere = true
let buttonSafety = true
const modes = new Set()

for (const size of sizes) {
  for (const target of targets) {
    for (const cardHeight of cardHeights) {
      const layout = tourLayout({
        rect: target.rect,
        cardHeight,
        panelWidth: size.w,
        panelHeight: size.h,
      })
      modes.add(layout.mode)
      const where = `${size.label} / ${target.label} / card ${cardHeight}`

      if (!['floating', 'docked', 'centred', 'sheet'].includes(layout.mode)) {
        console.log(`FAIL unknown mode at ${where}: ${layout.mode}`)
        failures += 1
        continue
      }

      if (layout.mode === 'floating') {
        // style carries the horizontal box and the top; the height comes from
        // layout.height, which is what CSS will clamp the card to.
        const box = layout.style
        const cardBoxHeight = layout.height
        const insideX = box.left >= 0 && box.left + box.width <= size.w
        const insideY = box.top >= 0 && box.top + cardBoxHeight <= size.h
        if (!insideX || !insideY) {
          insideEverywhere = false
          console.log(`FAIL floating box outside the panel at ${where}: ${JSON.stringify({ ...box, height: cardBoxHeight })} in ${size.w}x${size.h}`)
        }
        // The buttons sit at the bottom of the card, so that edge must be on screen.
        if (box.top + Math.min(cardHeight, cardBoxHeight) > size.h) {
          buttonSafety = false
          console.log(`FAIL floating card too tall at ${where}`)
        }
      }
    }
  }
}

check('every floating card stays inside the panel', insideEverywhere)
check('every card fits the panel height it was placed in', buttonSafety)
check('docked mode is used when nothing else fits', modes.has('docked'), [...modes].join(', '))
check('sheet mode is used for tiny panels', modes.has('sheet'), [...modes].join(', '))
check('floating mode is used when there is room', modes.has('floating'))
check('centred mode is used without a target', modes.has('centred'))

// ---- explicitly: at the smallest size the user can always act
const tiny = tourLayout({ rect: { left: 10, top: 10, width: 60, height: 20 }, cardHeight: 520, panelWidth: 320, panelHeight: 240 })
check('a 320×240 panel falls back to the sheet', tiny.mode === 'sheet')
check('the sheet uses the whole panel', tiny.width === 320 && tiny.height === 240)

const short = tourLayout({ rect: { left: 20, top: 40, width: 200, height: 40 }, cardHeight: 420, panelWidth: 700, panelHeight: 380 })
check('a short panel docks the card instead of overflowing', short.mode === 'docked', short.mode)
check('the docked card is capped to the panel', short.height <= 380 * 0.62 + 0.01, String(short.height))

// ---- the component must also offer a way out that does not depend on layout
check('the tour closes on Escape', /event\.key === 'Escape'[\s\S]{0,80}onClose\(\)/.test(source))
check('there is an explicit exit button', source.includes("t('tutorial.exit')"))
check('the exit copy exists in both languages', source.includes("'tutorial.exit': '退出引导'") && source.includes("'tutorial.exit': 'Exit tour'"))
check('the card scrolls instead of clipping', /\.ff-tour-callout\{[^}]*overflow:auto/.test(source))
check('the actions row is sticky', /\.ff-tour-actions\{[^}]*position:sticky/.test(source))
check('the head is sticky in docked and sheet modes', /\.ff-tour\.is-sheet \.ff-tour-head,\.ff-tour\.is-docked \.ff-tour-head\{[^}]*position:sticky/.test(source))
check('the panel is observed for size changes', source.includes('ResizeObserver'))
check('the dim only cuts a hole in floating mode', /layout\.mode === 'floating' && rect !== null/.test(source))

console.log(failures === 0 ? '\nPASS tour fit check complete' : `\nFAIL ${failures} checks`)
process.exit(failures === 0 ? 0 : 1)
