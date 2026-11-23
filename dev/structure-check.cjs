const fs = require('node:fs')
const acorn = require('acorn')
const code = fs.readFileSync(process.argv[2] || 'client.js', 'utf8')
let ast
try {
  ast = acorn.parse(code, { ecmaVersion: 'latest', sourceType: 'module', locations: true })
  console.log('PARSE OK')
} catch (error) {
  const line = code.slice(0, error.pos).split('\n').length
  console.log('ERROR', error.message, 'line', line)
  const lines = code.split('\n')
  for (let i = Math.max(0, line - 3); i < Math.min(lines.length, line + 2); i++) {
    console.log(String(i + 1).padStart(5), lines[i])
  }
  process.exit(1)
}
const lineOf = pos => code.slice(0, pos).split('\n').length
const label = (n) => n.type === 'CallExpression' ? (n.callee.type === 'Identifier' ? n.callee.name : '?') : n.type
let warnings = 0
function walk(node, fnName) {
  if (!node || typeof node !== 'object') return
  if (Array.isArray(node)) { node.forEach(child => walk(child, fnName)); return }
  if (node.type === 'FunctionDeclaration') fnName = node.id?.name ?? fnName
  if (node.type === 'ReturnStatement' && node.argument) {
    if (node.argument.type === 'SequenceExpression') {
      warnings += 1
      console.log('SEQUENCE RETURN in', fnName, 'line', lineOf(node.start), 'parts', node.argument.expressions.map(e => label(e) + '@' + lineOf(e.start)).join(', '))
    }
    if (node.argument.type === 'CallExpression' && node.argument.callee.type === 'Identifier' && node.argument.callee.name === 'h') {
      const children = node.argument.arguments.slice(2)
      if (children.length > 0) {
        console.log('return h() children in', fnName, 'line', lineOf(node.start), '->', children.map(c => label(c) + '@' + lineOf(c.start)).join(', '))
      }
    }
  }
  for (const key of Object.keys(node)) {
    if (key === 'loc' || key === 'start' || key === 'end') continue
    walk(node[key], fnName)
  }
}
walk(ast, '')
console.log(warnings === 0 ? 'NO SEQUENCE RETURNS' : `${warnings} sequence returns`)
