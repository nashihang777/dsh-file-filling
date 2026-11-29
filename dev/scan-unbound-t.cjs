/**
 * Find component code that calls t(...) without receiving or declaring `t`.
 * Such a call throws at render time and blanks the whole slot entry.
 */
const fs = require('node:fs')
const acorn = require('acorn')

const code = fs.readFileSync(process.argv[2] || 'client.js', 'utf8')
const ast = acorn.parse(code, { ecmaVersion: 'latest', sourceType: 'module', locations: true })
const lineOf = pos => code.slice(0, pos).split('\n').length

const findings = []

function scopeHasT(params, body) {
  for (const param of params) {
    if (param.type === 'Identifier' && param.name === 't') return true
    if (param.type === 'ObjectPattern') {
      for (const prop of param.properties) {
        if (prop.value && prop.value.type === 'Identifier' && prop.value.name === 't') return true
      }
    }
  }
  // A local `const t = ...` also counts.
  for (const node of body) {
    if (node.type === 'VariableDeclaration') {
      for (const decl of node.declarations) {
        if (decl.id.type === 'Identifier' && decl.id.name === 't') return true
      }
    }
  }
  return false
}

function walk(node, fnName, params, body) {
  if (!node || typeof node !== 'object') return
  if (Array.isArray(node)) {
    for (const child of node) walk(child, fnName, params, body)
    return
  }
  if (node.type === 'FunctionDeclaration' && node.body) {
    const hasT = scopeHasT(node.params, node.body.body)
    walk(node.body, node.id?.name ?? fnName, hasT ? null : node.params, hasT ? null : node.body.body)
    return
  }
  if (node.type === 'CallExpression' && node.callee.type === 'Identifier' && node.callee.name === 't') {
    if (params !== null && params !== undefined) {
      findings.push({ fn: fnName, line: lineOf(node.start), args: node.arguments.length })
    }
  }
  for (const key of Object.keys(node)) {
    if (key === 'loc' || key === 'start' || key === 'end') continue
    walk(node[key], fnName, params, body)
  }
}

walk(ast, '<module>', null, null)

const seen = new Set()
for (const item of findings) {
  const key = `${item.fn}:${item.line}`
  if (seen.has(key)) continue
  seen.add(key)
  console.log(`UNBOUND t in ${item.fn} at line ${item.line}`)
}
console.log(findings.length === 0 ? 'no unbound t() calls' : `${seen.size} unbound t() call sites`)
