/**
 * Layout check: every class the render pane relies on must have a rule, and the
 * scroll chain must be able to fill the column.
 *
 * The blank area under the preview came from a wrapper div with no class, so the
 * `flex:1` rule silently matched nothing. Nothing in the test suite caught it,
 * because it is neither a crash nor a text difference — this file is that
 * missing check.
 */
const fs = require('node:fs')

const source = fs.readFileSync(process.argv[2] ?? 'client.js', 'utf8')

let failures = 0
function check(label, condition, detail = '') {
  if (condition) console.log(`PASS ${label}`)
  else { failures += 1; console.log(`FAIL ${label}${detail ? ` - ${detail}` : ''}`) }
}

/** The declared rule body for one exact selector, or null. */
function ruleFor(selector) {
  const pattern = new RegExp(`(^|[}\\n])${selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\{([^}]*)\\}`, 'm')
  const match = pattern.exec(source)
  return match === null ? null : match[2]
}

// ---- the chain the render column needs
const stack = ruleFor('.ff-preview-stack')
check('ff-preview-stack has a rule', stack !== null)
check('ff-preview-stack stretches', stack !== null && /flex:\s*1/.test(stack) && /flex-direction:\s*column/.test(stack), stack ?? '')
check('ff-preview-stack may shrink', stack !== null && /min-height:\s*0/.test(stack), stack ?? '')

const wrap = ruleFor('.ff-preview-wrap')
check('ff-preview-wrap is a column flexbox', wrap !== null && /display:\s*flex/.test(wrap) && /flex-direction:\s*column/.test(wrap), wrap ?? '')

const body = ruleFor('.ff-preview-body')
check('ff-preview-body can grow', body !== null && /flex:\s*1/.test(body), body ?? '')
check('ff-preview-body is not height-capped', body !== null && !/max-height/.test(body), body ?? '')
check('ff-preview-body scrolls itself', body !== null && /overflow:\s*auto/.test(body), body ?? '')

const paneBody = ruleFor('.ff-pane-body')
check('ff-pane-body does not double-scroll', paneBody !== null && /overflow:\s*hidden/.test(paneBody), paneBody ?? '')

// ---- and the markup must actually use those classes
check('PreviewPane renders the stack wrapper', source.includes("className: 'ff-preview-stack'"))
check('PreviewPane keeps the card inside it', /className: 'ff-preview-stack' \},\s*\n\s*h\('div', \{ className: 'ff-preview-wrap' \}/.test(source))
check('pane stretches the stack', ruleFor('.ff-pane-body>.ff-preview-stack>.ff-preview-wrap') !== null)

// ---- guard against the old silent no-op selector
check('the stale direct-child rule is gone', !source.includes('.ff-pane-body>.ff-preview-wrap'))

// ---- every class used in the pane region has some rule somewhere
const paneStart = source.indexOf('function RenderPane')
const paneEnd = source.indexOf('// ------------------------------------------------------------------ recognize')
const paneSource = paneStart >= 0 && paneEnd > paneStart ? source.slice(paneStart, paneEnd) : ''
check('render pane region found', paneSource !== '')
const used = [...paneSource.matchAll(/className: '([a-z][a-z0-9-]+)'/g)].map(match => match[1])
const unique = [...new Set(used)]
const missing = unique.filter(name => !source.includes(`.${name}{`) && !source.includes(`.${name} `) && !source.includes(`.${name}:`))
check('every pane class has a rule', missing.length === 0, missing.join(', '))

console.log(failures === 0 ? '\nPASS layout check complete' : `\nFAIL ${failures} checks`)
process.exit(failures === 0 ? 0 : 1)
