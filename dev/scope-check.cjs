/**
 * Static check for identifiers referenced but never declared.
 *
 * A missing binding (e.g. openProfileEditor) compiles fine and only explodes at
 * render time, where it blanks the whole slot entry. This walks the factory body
 * with proper scope chains and reports unresolved references.
 */
const fs = require('node:fs')
const acorn = require('acorn')

const file = process.argv[2] ?? 'client.js'
const code = fs.readFileSync(file, 'utf8')
const ast = acorn.parse(code, { ecmaVersion: 'latest', sourceType: 'module', locations: true })
const lineOf = pos => code.slice(0, pos).split('\n').length

const GLOBALS = new Set([
  'undefined', 'null', 'true', 'false', 'NaN', 'Infinity',
  'Object', 'Array', 'String', 'Number', 'Boolean', 'Math', 'JSON', 'Date', 'RegExp', 'Error', 'Promise',
  'Map', 'Set', 'WeakMap', 'WeakSet', 'Symbol', 'Proxy', 'Reflect', 'BigInt',
  'console', 'window', 'document', 'navigator', 'location', 'fetch', 'URL', 'URLSearchParams',
  'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'requestAnimationFrame',
  'FileReader', 'Blob', 'FormData', 'AbortController', 'TextEncoder', 'TextDecoder',
  'NodeFilter', 'Node', 'arguments', 'globalThis', 'self', 'process', 'structuredClone',
  'Intl', 'encodeURIComponent', 'decodeURIComponent', 'parseInt', 'parseFloat', 'isNaN', 'isFinite',
])

const findings = []
const scopes = []

function current() { return scopes[scopes.length - 1] }
function declare(name) { const scope = current(); if (scope) scope.names.add(name) }
function resolve(name) {
  for (let index = scopes.length - 1; index >= 0; index -= 1) {
    if (scopes[index].names.has(name)) return true
  }
  return GLOBALS.has(name)
}

function push(kind) { scopes.push({ kind, names: new Set() }) }
function pop() { scopes.pop() }

/** Declare every binding an identifier/pattern introduces. */
function declarePattern(node) {
  if (!node) return
  switch (node.type) {
    case 'Identifier': declare(node.name); break
    case 'ObjectPattern':
      for (const prop of node.properties) {
        if (prop.type === 'RestElement') declarePattern(prop.argument)
        else declarePattern(prop.value)
      }
      break
    case 'ArrayPattern':
      for (const element of node.elements) if (element) declarePattern(element)
      break
    case 'AssignmentPattern': declarePattern(node.left); break
    case 'RestElement': declarePattern(node.argument); break
    default: break
  }
}

/** Function declarations and `var` bindings are visible before their statement. */
function hoist(statements) {
  for (const statement of statements ?? []) {
    if (statement.type === 'FunctionDeclaration' && statement.id) declare(statement.id.name)
    if (statement.type === 'VariableDeclaration' && statement.kind === 'var') {
      for (const declaration of statement.declarations) declarePattern(declaration.id)
    }
    if (statement.type === 'ClassDeclaration' && statement.id) declare(statement.id.name)
  }
}

function declareFunction(node) {
  if (node.id) declare(node.id.name)
  push('function')
  for (const param of node.params) declarePattern(param)
  // A function expression's own name is visible inside itself.
  if (node.type === 'FunctionExpression' && node.id) declare(node.id.name)
}

function visit(node) {
  if (!node || typeof node !== 'object') return
  if (Array.isArray(node)) { for (const child of node) visit(child); return }

  switch (node.type) {
    case 'Identifier':
      // Only bare references reach here; keys and members are filtered below.
      if (!resolve(node.name)) findings.push({ name: node.name, line: lineOf(node.start) })
      return
    case 'MemberExpression':
      visit(node.object)
      if (node.computed) visit(node.property)
      return
    case 'Property':
      if (node.computed) visit(node.key)
      visit(node.value)
      return
    case 'MethodDefinition':
    case 'PropertyDefinition':
      if (node.computed) visit(node.key)
      if (node.value) visit(node.value)
      return
    case 'LabeledStatement':
      visit(node.body)
      return
    case 'BreakStatement':
    case 'ContinueStatement':
      return
    case 'FunctionDeclaration':
    case 'FunctionExpression':
    case 'ArrowFunctionExpression':
      declareFunction(node)
      visit(node.body)
      pop()
      return
    case 'BlockStatement':
      push('block')
      hoist(node.body)
      for (const statement of node.body) visit(statement)
      pop()
      return
    case 'VariableDeclaration':
      for (const declaration of node.declarations) {
        declarePattern(declaration.id)
        if (declaration.init) visit(declaration.init)
      }
      return
    case 'ClassDeclaration':
    case 'ClassExpression':
      if (node.id) declare(node.id.name)
      if (node.superClass) visit(node.superClass)
      for (const member of node.body.body) visit(member)
      return
    case 'ImportDeclaration':
      for (const specifier of node.specifiers) declare(specifier.local.name)
      return
    case 'CatchClause':
      push('catch')
      if (node.param) declarePattern(node.param)
      visit(node.body)
      pop()
      return
    case 'ForOfStatement':
    case 'ForInStatement':
      push('block')
      if (node.left.type === 'VariableDeclaration') visit(node.left)
      else visit(node.left)
      visit(node.right)
      visit(node.body)
      pop()
      return
    case 'ExportNamedDeclaration':
      if (node.declaration) visit(node.declaration)
      return
    case 'TemplateLiteral':
      for (const expression of node.expressions) visit(expression)
      return
    default:
      break
  }

  for (const key of Object.keys(node)) {
    if (key === 'loc' || key === 'start' || key === 'end' || key === 'type') continue
    const value = node[key]
    if (value && typeof value === 'object') visit(value)
  }
}

push('module')
hoist(ast.body)
visit(ast)
pop()

const unique = new Map()
for (const finding of findings) {
  const key = `${finding.name}@${finding.line}`
  if (unique.has(key)) continue
  unique.set(key, finding)
}
const sorted = [...unique.values()].sort((a, b) => a.line - b.line)
for (const finding of sorted) console.log(`UNRESOLVED ${finding.name} at line ${finding.line}`)
console.log(sorted.length === 0 ? 'no unresolved identifiers' : `${sorted.length} unresolved reference(s)`)
process.exit(sorted.length === 0 ? 0 : 1)
