const fs = require('node:fs')
const acorn = require('acorn')

const code = fs.readFileSync('client.js', 'utf8')
const tokenizer = acorn.tokenizer(code, { ecmaVersion: 'latest', sourceType: 'module', locations: true })
const pairs = { '(': ')', '[': ']', '{': '}', '${': '}' }
const stack = []
const from = Number(process.argv[2] ?? 0)
const to = Number(process.argv[3] ?? 1e9)
let token
let lastLine = 0
try {
  while (true) {
    token = tokenizer.getToken()
    if (token.type.label === 'eof') break
    const line = token.loc.start.line
    if (line !== lastLine) {
      if (line >= from && line <= to) console.log('line', line, 'depth', stack.length, 'top', stack[stack.length - 1]?.label + ':' + stack[stack.length - 1]?.line)
      lastLine = line
    }
    const label = token.type.label
    if (pairs[label]) stack.push({ label, line })
    else if (label === ')' || label === ']' || label === '}') {
      const top = stack[stack.length - 1]
      if (top !== undefined && pairs[top.label] === label) stack.pop()
      else console.log('MISMATCH', label, 'line', line, 'top', top?.label, top?.line)
    }
  }
} catch (error) {
  console.log('tokenizer stopped:', error.message)
}
console.log('remaining', stack.map(item => item.label + ':' + item.line).join(' '))
