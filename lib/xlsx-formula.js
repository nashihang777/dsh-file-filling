/**
 * A small spreadsheet formula evaluator.
 *
 * The plugin previews workbooks that were written by tools (openpyxl, our own
 * filler) which store formulas without cached results. Excel computes those on
 * open; a preview that shows nothing — or the formula text — does not look like
 * Excel. This evaluates the formulas that actually appear in office reports so the
 * render column shows the numbers a user expects.
 *
 * Deliberately not a full implementation: it is a preview helper, so unsupported
 * syntax fails loudly and the caller falls back to showing the formula. Supported:
 *   numbers, text, TRUE/FALSE, cell references, ranges, + - * / ^ &, comparisons,
 *   parentheses, and the functions in FUNCTIONS below.
 */

const MAX_DEPTH = 32

export class FormulaError extends Error {}

// --------------------------------------------------------------------- tokenizer

const OPERATORS = ['<=', '>=', '<>', '=', '<', '>', '+', '-', '*', '/', '^', '&', '%', ':']

function tokenize(source) {
  const tokens = []
  let index = 0
  const text = String(source ?? '')

  while (index < text.length) {
    const char = text[index]

    if (char === ' ' || char === '\t' || char === '\n' || char === '\r') {
      index += 1
      continue
    }

    if (char === '(' || char === ')' || char === ',') {
      tokens.push({ type: char, value: char })
      index += 1
      continue
    }

    // String literal: "text", with "" as an escaped quote.
    if (char === '"') {
      let value = ''
      index += 1
      while (index < text.length) {
        if (text[index] === '"') {
          if (text[index + 1] === '"') { value += '"'; index += 2; continue }
          index += 1
          break
        }
        value += text[index]
        index += 1
      }
      tokens.push({ type: 'string', value })
      continue
    }

    const numberMatch = /^\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/.exec(text.slice(index))
    if (numberMatch !== null) {
      tokens.push({ type: 'number', value: Number(numberMatch[0]) })
      index += numberMatch[0].length
      continue
    }

    const refMatch = /^(\$?)([A-Za-z]{1,3})(\$?)(\d{1,7})(?![\w(])/.exec(text.slice(index))
    if (refMatch !== null) {
      tokens.push({
        type: 'ref',
        value: refMatch[2].toUpperCase() + refMatch[4],
        row: Number(refMatch[4]),
        col: columnToIndex(refMatch[2]),
      })
      index += refMatch[0].length
      continue
    }

    const nameMatch = /^[A-Za-z_][A-Za-z0-9_.]*/.exec(text.slice(index))
    if (nameMatch !== null) {
      const upper = nameMatch[0].toUpperCase()
      tokens.push({ type: 'name', value: upper })
      index += nameMatch[0].length
      continue
    }

    const operator = OPERATORS.find(candidate => text.startsWith(candidate, index))
    if (operator !== undefined) {
      tokens.push({ type: 'op', value: operator })
      index += operator.length
      continue
    }

    throw new FormulaError(`无法识别的字符：${char}`)
  }

  return tokens
}

function columnToIndex(letters) {
  let value = 0
  for (const char of letters.toUpperCase()) value = value * 26 + (char.charCodeAt(0) - 64)
  return value
}

// ------------------------------------------------------------------------ parser

function parse(tokens) {
  let position = 0
  const peek = () => tokens[position]
  const take = () => tokens[position++]

  function parseExpression() {
    return parseComparison()
  }

  function parseComparison() {
    let left = parseConcat()
    while (true) {
      const token = peek()
      if (token === undefined || token.type !== 'op') break
      if (!['=', '<>', '<', '>', '<=', '>='].includes(token.value)) break
      take()
      left = { kind: 'binary', op: token.value, left, right: parseConcat() }
    }
    return left
  }

  function parseConcat() {
    let left = parseAdditive()
    while (peek() !== undefined && peek().type === 'op' && peek().value === '&') {
      take()
      left = { kind: 'binary', op: '&', left, right: parseAdditive() }
    }
    return left
  }

  function parseAdditive() {
    let left = parseMultiplicative()
    while (peek() !== undefined && peek().type === 'op' && (peek().value === '+' || peek().value === '-')) {
      const op = take().value
      left = { kind: 'binary', op, left, right: parseMultiplicative() }
    }
    return left
  }

  function parseMultiplicative() {
    let left = parsePower()
    while (peek() !== undefined && peek().type === 'op' && (peek().value === '*' || peek().value === '/')) {
      const op = take().value
      left = { kind: 'binary', op, left, right: parsePower() }
    }
    return left
  }

  function parsePower() {
    let left = parseUnary()
    while (peek() !== undefined && peek().type === 'op' && peek().value === '^') {
      take()
      left = { kind: 'binary', op: '^', left, right: parseUnary() }
    }
    return left
  }

  function parseUnary() {
    const token = peek()
    if (token !== undefined && token.type === 'op' && (token.value === '-' || token.value === '+')) {
      take()
      const operand = parseUnary()
      return token.value === '-' ? { kind: 'negate', operand } : operand
    }
    return parsePostfix()
  }

  function parsePostfix() {
    let node = parsePrimary()
    while (peek() !== undefined && peek().type === 'op' && peek().value === '%') {
      take()
      node = { kind: 'percent', operand: node }
    }
    return node
  }

  function parsePrimary() {
    const token = take()
    if (token === undefined) throw new FormulaError('公式不完整')

    if (token.type === 'number') return { kind: 'literal', value: token.value }
    if (token.type === 'string') return { kind: 'literal', value: token.value }

    if (token.type === '(') {
      const inner = parseExpression()
      const close = take()
      if (close === undefined || close.type !== ')') throw new FormulaError('括号不匹配')
      return inner
    }

    if (token.type === 'name') {
      const next = peek()
      if (next !== undefined && next.type === '(') {
        take()
        const args = []
        if (peek() !== undefined && peek().type !== ')') {
          while (true) {
            args.push(parseExpression())
            const separator = peek()
            if (separator !== undefined && separator.type === ',') { take(); continue }
            break
          }
        }
        const close = take()
        if (close === undefined || close.type !== ')') throw new FormulaError('函数参数括号不匹配')
        return { kind: 'call', name: token.value, args }
      }
      if (token.value === 'TRUE') return { kind: 'literal', value: true }
      if (token.value === 'FALSE') return { kind: 'literal', value: false }
      throw new FormulaError(`未知名称：${token.value}`)
    }

    if (token.type === 'ref') {
      // A1:B2 is a range, valid only as a whole function argument.
      const colon = peek()
      if (colon !== undefined && colon.type === 'op' && colon.value === ':') {
        take()
        const end = take()
        if (end === undefined || end.type !== 'ref') throw new FormulaError('区域写法不完整')
        return { kind: 'range', from: token, to: end }
      }
      return { kind: 'ref', ref: token.value, row: token.row, col: token.col }
    }

    throw new FormulaError(`无法解析的记号：${token.value}`)
  }

  const ast = parseExpression()
  if (position < tokens.length) throw new FormulaError('公式含有无法解析的尾部内容')
  return ast
}

// -------------------------------------------------------------------- evaluation

const FUNCTIONS = {
  SUM: (args) => flattenNumbers(args).reduce((sum, value) => sum + value, 0),
  AVERAGE: (args) => {
    const numbers = flattenNumbers(args)
    if (numbers.length === 0) throw new FormulaError('AVERAGE 没有数值')
    return numbers.reduce((sum, value) => sum + value, 0) / numbers.length
  },
  MIN: (args) => {
    const numbers = flattenNumbers(args)
    return numbers.length === 0 ? 0 : Math.min(...numbers)
  },
  MAX: (args) => {
    const numbers = flattenNumbers(args)
    return numbers.length === 0 ? 0 : Math.max(...numbers)
  },
  COUNT: (args) => flattenNumbers(args).length,
  COUNTA: (args) => args.flat(Infinity).filter((value) => value !== null && value !== undefined && value !== '').length,
  ROUND: (args) => {
    const value = toNumber(args[0])
    const digits = args.length > 1 ? Math.trunc(toNumber(args[1])) : 0
    const factor = 10 ** digits
    return Math.round((value + Number.EPSILON) * factor) / factor
  },
  ABS: (args) => Math.abs(toNumber(args[0])),
  IF: (args) => {
    const condition = toBoolean(args[0])
    if (condition) return args.length > 1 ? args[1] : true
    return args.length > 2 ? args[2] : false
  },
  IFERROR: (args) => args[0],
  AND: (args) => args.flat(Infinity).every((value) => toBoolean(value)),
  OR: (args) => args.flat(Infinity).some((value) => toBoolean(value)),
  NOT: (args) => !toBoolean(args[0]),
  CONCATENATE: (args) => args.flat(Infinity).map((value) => toText(value)).join(''),
  LEN: (args) => toText(args[0]).length,
  TRIM: (args) => toText(args[0]).trim(),
  LEFT: (args) => toText(args[0]).slice(0, args.length > 1 ? Math.trunc(toNumber(args[1])) : 1),
  RIGHT: (args) => {
    const text = toText(args[0])
    const count = args.length > 1 ? Math.trunc(toNumber(args[1])) : 1
    return count <= 0 ? '' : text.slice(-count)
  },
  ROUNDUP: (args) => {
    const value = toNumber(args[0])
    const digits = args.length > 1 ? Math.trunc(toNumber(args[1])) : 0
    const factor = 10 ** digits
    return Math.ceil(value * factor) / factor
  },
  ROUNDDOWN: (args) => {
    const value = toNumber(args[0])
    const digits = args.length > 1 ? Math.trunc(toNumber(args[1])) : 0
    const factor = 10 ** digits
    return Math.floor(value * factor) / factor
  },
}

/** A range argument: collected lazily so SUM(A1:A9) sees every cell. */
class Range {
  constructor(values) { this.values = values }
}

function flattenNumbers(args) {
  const out = []
  for (const arg of args.flat(Infinity)) {
    const value = arg instanceof Range ? null : arg
    if (arg instanceof Range) {
      for (const item of arg.values) {
        const number = toNumberOrNull(item)
        if (number !== null) out.push(number)
      }
      continue
    }
    const number = toNumberOrNull(value)
    if (number !== null) out.push(number)
  }
  return out
}

function toNumberOrNull(value) {
  if (value === null || value === undefined || value === '') return null
  if (typeof value === 'number') return Number.isFinite(value) ? value : null
  if (typeof value === 'boolean') return value ? 1 : 0
  const parsed = Number(String(value).replace(/,/g, '').trim())
  return Number.isFinite(parsed) ? parsed : null
}

function toNumber(value) {
  if (value instanceof Range) throw new FormulaError('区域不能作为单个数值使用')
  const number = toNumberOrNull(value)
  return number === null ? 0 : number
}

function toText(value) {
  if (value === null || value === undefined) return ''
  if (value instanceof Range) return value.values.map(toText).join('')
  if (typeof value === 'boolean') return value ? 'TRUE' : 'FALSE'
  return String(value)
}

function toBoolean(value) {
  if (value instanceof Range) throw new FormulaError('区域不能作为条件')
  if (typeof value === 'boolean') return value
  if (typeof value === 'number') return value !== 0
  if (value === null || value === undefined || value === '') return false
  const text = String(value).trim().toUpperCase()
  if (text === 'TRUE') return true
  if (text === 'FALSE') return false
  return toNumberOrNull(value) !== null ? toNumberOrNull(value) !== 0 : true
}

function compare(op, left, right) {
  const leftText = left instanceof Range ? '' : left
  const rightText = right instanceof Range ? '' : right
  const leftEmpty = leftText === '' || leftText === null || leftText === undefined
  const rightEmpty = rightText === '' || rightText === null || rightText === undefined
  const leftNumber = toNumberOrNull(leftText)
  const rightNumber = toNumberOrNull(rightText)

  // Excel treats an empty cell as 0 whenever it is compared with a number, so
  // =IF(D4=0,…) takes the zero branch on a blank row instead of dividing by zero.
  const numericContext = leftEmpty || rightEmpty
    || typeof leftText === 'number' || typeof rightText === 'number'
    || typeof leftText === 'boolean' || typeof rightText === 'boolean'
  if (numericContext) {
    const a = leftEmpty ? 0 : leftNumber
    const b = rightEmpty ? 0 : rightNumber
    if (a !== null && b !== null) {
      switch (op) {
        case '=': return a === b
        case '<>': return a !== b
        case '<': return a < b
        case '>': return a > b
        case '<=': return a <= b
        case '>=': return a >= b
        default: throw new FormulaError(`不支持的比较：${op}`)
      }
    }
  }

  const a = toText(leftText)
  const b = toText(rightText)
  switch (op) {
    case '=': return a === b
    case '<>': return a !== b
    case '<': return a < b
    case '>': return a > b
    case '<=': return a <= b
    case '>=': return a >= b
    default: throw new FormulaError(`不支持的比较：${op}`)
  }
}

function evaluateNode(node, context) {
  switch (node.kind) {
    case 'literal':
      return node.value

    case 'ref':
      return context.readCell(node.row, node.col)

    case 'negate':
      return -toNumber(evaluateNode(node.operand, context))

    case 'percent':
      return toNumber(evaluateNode(node.operand, context)) / 100

    case 'binary': {
      if (node.op === '&') {
        return toText(evaluateNode(node.left, context)) + toText(evaluateNode(node.right, context))
      }
      if (['=', '<>', '<', '>', '<=', '>='].includes(node.op)) {
        return compare(node.op, evaluateNode(node.left, context), evaluateNode(node.right, context))
      }
      const left = toNumber(evaluateNode(node.left, context))
      const right = toNumber(evaluateNode(node.right, context))
      switch (node.op) {
        case '+': return left + right
        case '-': return left - right
        case '*': return left * right
        case '/':
          if (right === 0) throw new FormulaError('除数为 0')
          return left / right
        case '^': return left ** right
        default: throw new FormulaError(`不支持的运算符：${node.op}`)
      }
    }

    case 'call': {
      const name = node.name
      const evalArg = (index) => (node.args[index] === undefined ? null : evaluateNode(node.args[index], context))
      const readRange = (range) => {
        const values = []
        for (let row = Math.min(range.from.row, range.to.row); row <= Math.max(range.from.row, range.to.row); row += 1) {
          for (let col = Math.min(range.from.col, range.to.col); col <= Math.max(range.from.col, range.to.col); col += 1) {
            values.push(context.readCell(row, col))
          }
        }
        return new Range(values)
      }

      // IF / IFERROR / AND / OR must not evaluate branches that are not taken:
      // =IF(B3=0,0,E3/B3*100) would otherwise report a division by zero.
      if (name === 'IF') {
        if (toBoolean(evalArg(0))) return node.args.length > 1 ? evalArg(1) : true
        return node.args.length > 2 ? evalArg(2) : false
      }
      if (name === 'IFERROR') {
        try {
          return evalArg(0)
        } catch {
          return node.args.length > 1 ? evalArg(1) : ''
        }
      }
      if (name === 'AND') return node.args.every((arg, index) => toBoolean(evalArg(index)))
      if (name === 'OR') return node.args.some((arg, index) => toBoolean(evalArg(index)))

      const handler = FUNCTIONS[name]
      if (handler === undefined) throw new FormulaError(`不支持的函数：${name}`)
      const args = node.args.map((arg) => (arg.kind === 'range' ? readRange(arg) : evaluateNode(arg, context)))
      return handler(args)
    }

    default:
      throw new FormulaError(`无法求值的节点：${node.kind}`)
  }
}

/**
 * Evaluate one formula.
 *
 * @param {string} formula            the formula text, with or without a leading '='
 * @param {(row:number, col:number) => any} readCell  1-based row/column lookup
 * @returns {{ ok: true, value: any } | { ok: false, error: string }}
 */
export function evaluateFormula(formula, readCell) {
  const source = String(formula ?? '').replace(/^=/, '').trim()
  if (source === '') return { ok: false, error: '空公式' }

  try {
    const ast = parse(tokenize(source))
    return { ok: true, value: evaluateNode(ast, { readCell: readCell ?? (() => null) }) }
  } catch (error) {
    return { ok: false, error: error instanceof FormulaError ? error.message : String(error?.message ?? error) }
  }
}

export const SUPPORTED_FUNCTIONS = Object.keys(FUNCTIONS)
