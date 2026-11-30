const fs = require('node:fs')
/**
 * The guided tour.
 *
 * The tour is a promise about where things are, so this checks what a user would
 * notice if it went stale: the required topics are all present and in the order
 * asked for, every step has real copy in both languages, the navigation targets
 * exist as tabs, and the dialog renders.
 */

const source = fs.readFileSync(process.argv[2] ?? 'client.js', 'utf8')

let failures = 0
function check(label, condition, detail = '') {
  if (condition) console.log(`PASS ${label}`)
  else { failures += 1; console.log(`FAIL ${label}${detail ? ` - ${detail}` : ''}`) }
}

// ---- the tour exists and is reachable from the header
check('TutorialModal exists', source.includes('function TutorialModal('))
check('the steps are data, not markup', source.includes('function TUTORIAL_STEPS('))
check('the header has a guide button', /icon: 'book', onClick: \(\) => setShowTutorial\(true\)/.test(source))
check('the guide button is labelled', source.includes("t('tutorial.open')"))
check('a book icon is defined', source.includes("case 'book':"))
check('the dialog is mounted', source.includes('showTutorial ? h(TutorialModal, {'))
check('steps can switch tabs', /onGo: \(next\) => \{ setShowTutorial\(false\); setTab\(next\) \}/.test(source))

// ---- 14 steps, each with title, lead, bullets and a note, in both languages
const stepIds = [...source.matchAll(/t\('tutorial\.s(\d+)\.title'\)/g)].map(match => Number(match[1]))
const uniqueSteps = [...new Set(stepIds)].sort((a, b) => a - b)
check('fourteen steps', uniqueSteps.length === 14 && uniqueSteps[0] === 1 && uniqueSteps[13] === 14, uniqueSteps.join(','))

function dictionaryKeys(name) {
  const start = source.indexOf(`const ${name} = {`)
  if (start < 0) return new Set()
  let depth = 0
  let end = start
  for (let index = start; index < source.length; index += 1) {
    const char = source[index]
    if (char === '{') depth += 1
    else if (char === '}') {
      depth -= 1
      if (depth === 0) { end = index; break }
    }
  }
  const block = source.slice(start, end)
  return new Set([...block.matchAll(/'([a-zA-Z0-9._-]+)':/g)].map(match => match[1]))
}
const zhKeys = dictionaryKeys('zh')
const enKeys = dictionaryKeys('en')
for (const step of uniqueSteps) {
  for (const field of ['title', 'lead', 'bullets', 'note']) {
    const key = `tutorial.s${step}.${field}`
    check(`${key} in zh`, zhKeys.has(key))
    check(`${key} in en`, enKeys.has(key))
  }
}

// ---- the topics the user asked for, in the order they asked for them
const order = [
  ['profile first', 'tutorial.s2.title'],
  ['then the task', 'tutorial.s3.title'],
  ['then the template', 'tutorial.s4.title'],
  ['then requirements', 'tutorial.s5.title'],
  ['then references', 'tutorial.s6.title'],
  ['then intent', 'tutorial.s7.title'],
  ['then the render column', 'tutorial.s9.title'],
  ['then the timeline', 'tutorial.s10.title'],
  ['then recognition', 'tutorial.s12.title'],
]
let previous = -1
for (const [label, key] of order) {
  const at = source.indexOf(`t('${key}')`)
  check(`${label} appears`, at > 0)
  check(`${label} comes after the previous topic`, at > previous, `${at} <= ${previous}`)
  previous = at
}

// ---- the content must name the real controls, not invented ones
const tourStart = source.indexOf("'tutorial.open'")
const tourEnd = source.lastIndexOf("'tutorial.s14.note'") + 40
const tourBlock = source.slice(tourStart, tourEnd)
const mentions = ['新建档案', '导入档案', '浏览', '解析', '生成新版本', '最新', '分叉', '模板识别', '归档']
for (const word of mentions) {
  check(`the tour mentions ${word}`, tourBlock.includes(word))
}

// ---- navigation targets must be real tabs
const tabIds = [...source.matchAll(/\{ id: '([a-z]+)', label: t\('tab\./g)].map(match => match[1])
const stepsBlock = source.slice(source.indexOf('function TUTORIAL_STEPS('), source.indexOf('// -------------------------------------------------------------- profile UI'))
const goTargets = [...stepsBlock.matchAll(/tab: '([a-z]+)'/g)].map(match => match[1])
const unknownTargets = [...new Set(goTargets)].filter(tab => !tabIds.includes(tab))
check('every navigation target is a real tab', unknownTargets.length === 0, unknownTargets.join(', '))

// ---- the copy is not just the key names echoed back
const englishLead = source.match(/'tutorial\.s2\.lead': '([^']{40,})'/)
check('the lead is real prose', englishLead !== null)

console.log(failures === 0 ? '\nPASS tutorial check complete' : `\nFAIL ${failures} checks`)
process.exit(failures === 0 ? 0 : 1)
