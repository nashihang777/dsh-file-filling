/**
 * Check that every literal t('key') call has entries in both dictionaries.
 *
 * Walks real CallExpressions (callee identifier `t` with a string literal), so
 * `document.createElement('a')` is not mistaken for a translation.
 */
const fs = require('node:fs')
const acorn = require('acorn')

const file = process.argv[2] ?? 'client.js'
const code = fs.readFileSync(file, 'utf8')
const ast = acorn.parse(code, { ecmaVersion: 'latest', sourceType: 'module', locations: true })
const lineOf = pos => code.slice(0, pos).split('\n').length

const keys = new Map()
function walk(node) {
  if (!node || typeof node !== 'object') return
  if (Array.isArray(node)) { node.forEach(walk); return }
  if (
    node.type === 'CallExpression' &&
    node.callee.type === 'Identifier' &&
    node.callee.name === 't' &&
    node.arguments.length > 0 &&
    node.arguments[0].type === 'Literal' &&
    typeof node.arguments[0].value === 'string'
  ) {
    const key = node.arguments[0].value
    if (!keys.has(key)) keys.set(key, lineOf(node.start))
  }
  for (const key of Object.keys(node)) {
    if (key === 'loc' || key === 'start' || key === 'end') continue
    walk(node[key])
  }
}
walk(ast)

// Pull the two dictionary object literals out of the factory.
function dictionaryNames(objectNode) {
  const names = new Set()
  for (const property of objectNode.properties) {
    const key = property.key
    if (key.type === 'Identifier') names.add(key.name)
    else if (key.type === 'Literal' && typeof key.value === 'string') names.add(key.value)
  }
  return names
}

const dictionaries = {}
function findDicts(node) {
  if (!node || typeof node !== 'object') return
  if (Array.isArray(node)) { node.forEach(findDicts); return }
  if (node.type === 'VariableDeclarator' && node.id.type === 'Identifier' && node.init?.type === 'ObjectExpression') {
    if (node.id.name === 'zh' || node.id.name === 'en') dictionaries[node.id.name] = dictionaryNames(node.init)
  }
  for (const key of Object.keys(node)) {
    if (key === 'loc' || key === 'start' || key === 'end') continue
    findDicts(node[key])
  }
}
findDicts(ast)

if (dictionaries.zh === undefined || dictionaries.en === undefined) {
  console.log('could not locate the zh/en dictionaries')
  process.exit(1)
}

let failures = 0
for (const [key, line] of [...keys.entries()].sort((a, b) => a[1] - b[1])) {
  const missing = []
  if (!dictionaries.zh.has(key)) missing.push('zh')
  if (!dictionaries.en.has(key)) missing.push('en')
  if (missing.length > 0) {
    failures += 1
    console.log(`MISSING ${missing.join('+')} for t('${key}') at line ${line}`)
  }
}
console.log(failures === 0 ? `all ${keys.size} keys present in zh and en` : `${failures} key(s) missing`)
process.exit(failures === 0 ? 0 : 1)
