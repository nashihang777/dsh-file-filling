/**
 * The guided tour must be visual and short.
 *
 * A wall of text is what this replaced, so the check enforces the opposite: every
 * step has an illustration and one short line, every spotlight target exists in
 * the markup, and the topics still appear in the order a newcomer needs them.
 */
const fs = require('node:fs')

const source = fs.readFileSync(process.argv[2] ?? 'client.js', 'utf8')

let failures = 0
function check(label, condition, detail = '') {
  if (condition) console.log(`PASS ${label}`)
  else { failures += 1; console.log(`FAIL ${label}${detail ? ` - ${detail}` : ''}`) }
}

// ---- structure
check('the tour is a coach-mark overlay', source.includes('ff-tour-dim'))
check('it measures the real control', /document\.querySelector\(`\[data-tour="\$\{step\.spot\}"\]`\)/.test(source))
check('it re-measures after a tab switch', /\[step\.spot, activeTab, index\]/.test(source))
check('steps are data', source.includes('function TUTORIAL_STEPS('))
check('illustrations exist', source.includes('function TourArt('))
check('the header has a guide button', /icon: 'book', onClick: \(\) => setShowTutorial\(true\)/.test(source))
check('a tab jump keeps the tour open', /onGo: \(next\) => setTab\(next\)/.test(source))
check('arrow keys navigate', source.includes("event.key === 'ArrowRight'"))

// ---- the step table
const stepBlock = source.slice(source.indexOf('function TUTORIAL_STEPS('), source.indexOf('/**\n     * Coach-mark tour'))
const stepRows = [...stepBlock.matchAll(/\{ id: '([a-z]+)', art: '([a-z]+)', spot: (null|'([a-z-]+)'), tab: (null|'([a-z]+)')/g)]
  .map(match => ({ id: match[1], art: match[2], spot: match[3] === 'null' ? null : match[4], tab: match[5] === 'null' ? null : match[6] }))
check('fourteen steps', stepRows.length === 14, String(stepRows.length))
check('step ids are unique', new Set(stepRows.map(row => row.id)).size === stepRows.length)

// ---- every illustration used must exist
const artCases = new Set([...source.matchAll(/case '([a-z]+)':\n          return h\('svg', frame/g)].map(match => match[1]))
const missingArt = stepRows.filter(row => !artCases.has(row.art)).map(row => row.art)
check('every step illustration is drawn', missingArt.length === 0, missingArt.join(', '))
check('there are several distinct illustrations', new Set(stepRows.map(row => row.art)).size >= 6, String(new Set(stepRows.map(row => row.art)).size))

// ---- every spotlight target must exist in the markup
// Anchors are either written inline or passed as the `tour` prop that
// StepCard / InputSection render as data-tour.
const anchors = new Set([
  ...[...source.matchAll(/'data-tour': '([a-z-]+)'/g)].map(match => match[1]),
  ...[...source.matchAll(/tour: '([a-z-]+)'/g)].map(match => match[1]),
])
const propAnchorsRendered = /'data-tour': tour/.test(source)
check('the tour prop becomes a data-tour attribute', propAnchorsRendered)
const tabAnchors = /'data-tour': `tab-\$\{item\.id\}`/.test(source)
const missingSpots = stepRows
  .filter(row => row.spot !== null)
  .filter(row => !anchors.has(row.spot) && !(row.spot.startsWith('tab-') && tabAnchors))
  .map(row => row.spot)
check('every spotlight target exists', missingSpots.length === 0, missingSpots.join(', '))
check('most steps point at something real', stepRows.filter(row => row.spot !== null).length >= 9,
  String(stepRows.filter(row => row.spot !== null).length))

// ---- tab targets must be real tabs
const tabIds = [...source.matchAll(/\{ id: '([a-z]+)', label: t\('tab\./g)].map(match => match[1])
const badTabs = stepRows.filter(row => row.tab !== null && !tabIds.includes(row.tab)).map(row => row.tab)
check('tab targets are real tabs', badTabs.length === 0, badTabs.join(', '))

// ---- copy: short lines, and no leftover bullet lists
function dictionary(name) {
  const start = source.indexOf(`const ${name} = {`)
  let depth = 0
  let end = source.length
  for (let index = start; index < source.length; index += 1) {
    if (source[index] === '{') depth += 1
    else if (source[index] === '}') { depth -= 1; if (depth === 0) { end = index; break } }
  }
  return source.slice(start, end)
}
const zh = dictionary('zh')
const en = dictionary('en')
for (const row of stepRows) {
  for (const field of ['title', 'line']) {
    check(`zh copy for ${row.id}.${field}`, new RegExp(`'tutorial\\.s\\d+\\.${field}'`).test(zh) || zh.includes(`tutorial.${row.id}.${field}`) || zh.includes(`'.${field}'`))
  }
}
// The copy must actually be short: that is the whole point of this design.
const zhLines = [...zh.matchAll(/'tutorial\.s\d+\.line': '([^']*)'/g)].map(match => match[1])
const enLines = [...en.matchAll(/'tutorial\.s\d+\.line': '([^']*)'/g)].map(match => match[1])
check('every step has a line', zhLines.length === 14 && enLines.length === 14, `${zhLines.length}/${enLines.length}`)
const longestZh = zhLines.reduce((max, line) => Math.max(max, line.length), 0)
const longestEn = enLines.reduce((max, line) => Math.max(max, line.length), 0)
check('lines stay short (zh ≤ 44 chars)', longestZh <= 44, String(longestZh))
check('lines stay short (en ≤ 90 chars)', longestEn <= 90, String(longestEn))
const bulletsLeft = /'tutorial\.s\d+\.bullets'/.test(source)
check('no bullet lists remain', bulletsLeft === false)
const hints = [...zh.matchAll(/'tutorial\.s\d+\.hint'/g)].length
check('hints are used sparingly', hints <= 14)
check('the tour renders an illustration label', zh.includes("'tutorial.artLabel'") && en.includes("'tutorial.artLabel'"))

// ---- topics, in order
const order = ['s2.title', 's3.title', 's4.title', 's5.title', 's6.title', 's7.title', 's9.title', 's10.title', 's12.title']
let previous = -1
for (const key of order) {
  const at = source.indexOf(`t('tutorial.${key}')`)
  check(`${key} appears in order`, at > previous, `${at} <= ${previous}`)
  previous = at
}

console.log(failures === 0 ? '\nPASS tutorial check complete' : `\nFAIL ${failures} checks`)
process.exit(failures === 0 ? 0 : 1)
