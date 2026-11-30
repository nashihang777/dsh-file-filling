/** Fix declaration order and the recognition-tab handler. */
import { createRequire } from 'node:module'
import { readFileSync, writeFileSync } from 'node:fs'

const require = createRequire(import.meta.url)
const acorn = require('acorn')

const path = 'client.js'
let text = readFileSync(path, 'utf8')

function functionRange(name) {
  const ast = acorn.parse(text, { ecmaVersion: 'latest', sourceType: 'module', locations: true })
  let found = null
  const walk = (node) => {
    if (!node || typeof node !== 'object' || found !== null) return
    if (Array.isArray(node)) { node.forEach(walk); return }
    if (node.type === 'FunctionDeclaration' && node.id?.name === name) { found = { start: node.start, end: node.end }; return }
    for (const key of Object.keys(node)) {
      if (key === 'loc' || key === 'start' || key === 'end') continue
      walk(node[key])
    }
  }
  walk(ast)
  if (found === null) throw new Error(`function not found: ${name}`)
  return found
}

function cut(text, startMarker, endMarker, label) {
  const start = text.indexOf(startMarker)
  if (start < 0) throw new Error(`missing start: ${label}`)
  const end = text.indexOf(endMarker, start)
  if (end < 0) throw new Error(`missing end: ${label}`)
  return { start, end: end + endMarker.length, block: text.slice(start, end + endMarker.length) }
}

// ---- 1. TaskDetail: move chooseFile below the two functions it calls.
{
  const block = cut(text,
    `      // One system dialog per add; the in-page browser is only a fallback for`,
    `      }, [addTemplateByPath, addInputByPath, notify])`,
    'task chooseFile')
  text = text.slice(0, block.start) + text.slice(block.end)

  const anchor = `      const addInputByPath = async (path, kind) => {`
  const anchorIndex = text.indexOf(anchor)
  if (anchorIndex < 0) throw new Error('addInputByPath not found')
  // Insert after the whole addInputByPath declaration.
  const tail = `      }\n`
  const afterInput = text.indexOf(tail, anchorIndex)
  if (afterInput < 0) throw new Error('addInputByPath end not found')
  const insertAt = afterInput + tail.length
  text = text.slice(0, insertAt) + '\n' + block.block + '\n' + text.slice(insertAt)
}

// ---- 2. ProfileImportModal: previewPath must come before chooseFile.
{
  const block = cut(text,
    `      const chooseFile = async () => {
        try {
          const chosen = await pickNativeFile('profile')`,
    `      // A dry run shows what the file contains before anything is created.
      const previewPath = async (target) => {`,
    'profile chooseFile')
  // Split chooseFile from the previewPath header that terminated the cut.
  const header = `      // A dry run shows what the file contains before anything is created.
      const previewPath = async (target) => {`
  const chooseOnly = block.block.slice(0, block.block.length - header.length)
  text = text.slice(0, block.start) + header.slice(0) + text.slice(block.start + block.block.length)

  // Now place chooseFile after previewPath's body.
  const previewStart = text.indexOf(header)
  const previewEnd = text.indexOf(`      const submitPath = async () => {`, previewStart)
  if (previewStart < 0 || previewEnd < 0) throw new Error('previewPath body not found')
  text = text.slice(0, previewEnd) + chooseOnly + '\n' + text.slice(previewEnd)
}

// ---- 3. RecognizeTab: the tab has no path state of its own; open the create
//         dialog with the chosen file instead.
{
  const range = functionRange('RecognizeTab')
  let body = text.slice(range.start, range.end)
  const find = `      const chooseFile = async () => {
        try {
          const chosen = await pickNativeFile('recognize')
          if (chosen === null) return
          setPath(chosen)
        } catch (failure) {
          if (failure?.unavailable === true) { setPicker(true); return }
          notify(String(failure?.message ?? failure), 'error')
        }
      }
`
  if (!body.includes(find)) throw new Error('recognize chooseFile not found')
  body = body.replace(find, `      // The dialog returns the file; the create dialog then confirms the name.
      const chooseFile = async () => {
        try {
          const chosen = await pickNativeFile('recognize')
          if (chosen === null) return
          await create(chosen)
        } catch (failure) {
          if (failure?.unavailable === true) { setPicker(true); return }
          notify(String(failure?.message ?? failure), 'error')
        }
      }
`)
  text = text.slice(0, range.start) + body + text.slice(range.end)
}

writeFileSync(path, text)
console.log('declaration order fixed')
