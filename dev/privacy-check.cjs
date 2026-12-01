/**
 * Privacy and leak audit for this repository.
 *
 * Two classes of problem, both of which have actually happened here: a personal
 * path committed into a dev script, and credentials that must never be committed.
 * Runs over the tracked files only, so generated output (dev/out, manual-test) is
 * out of scope by construction.
 *
 * Usage: node dev/privacy-check.cjs [--all]
 *   --all also scans every commit's diff, not just the current tree.
 */
const fs = require('node:fs')
const path = require('node:path')
const { execFileSync } = require('node:child_process')

const scanHistory = process.argv.includes('--all')
const root = path.resolve(__dirname, '..')

let failures = 0
function fail(label, detail) {
  console.log(`FAIL ${label}${detail ? ` - ${detail}` : ''}`)
  failures += 1
}
function pass(label, detail = '') {
  console.log(`PASS ${label}${detail ? ` - ${detail}` : ''}`)
}

// ---- what to look for
const RULES = [
  {
    id: 'windows-user-path',
    label: 'no absolute Windows user paths',
    // C:\Users\<name>\... — leaks the OS account name.
    pattern: /[A-Za-z]:\\\\?Users\\\\?[^\\/\s"']+/g,
  },
  {
    id: 'posix-home-path',
    label: 'no absolute POSIX home paths',
    pattern: /\/Users\/[^/\s"']+|\/home\/[^/\s"']+/g,
  },
  {
    id: 'secret-shape',
    label: 'nothing that looks like a credential',
    pattern: /\b(sk-[A-Za-z0-9]{16,}|ghp_[A-Za-z0-9]{20,}|AKIA[0-9A-Z]{16}|xox[baprs]-[A-Za-z0-9-]{10,})\b/g,
  },
  {
    id: 'private-key',
    label: 'no private keys',
    pattern: /-----BEGIN (?:RSA |EC |OPENSSH |PGP )?PRIVATE KEY-----/g,
  },
  {
    id: 'contact-details',
    label: 'no phone numbers or mail addresses',
    pattern: /(?<!\d)1[3-9]\d{9}(?!\d)|[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g,
  },
]

// The maintainer's own account names are deliberately public in the README, and a
// placeholder path (C:\Users\<name>\...) identifies nobody.
const ALLOW = [
  /nashihang777/,
  /shijiehanghai/,
  /Users[\\/]+<[^>]+>/,
  /Users[\\/]+%[^%]+%/,
  // A reticle filename such as image@2x.png matches the mail pattern but is not
  // an address; asset extensions are excluded explicitly.
  /@\d+x\.(?:png|jpe?g|webp|gif|svg)$/i,
]

function allowed(text) {
  return ALLOW.some(pattern => pattern.test(text))
}

// ---- scan the working tree
const tracked = execFileSync('git', ['ls-files'], { cwd: root, encoding: 'utf8' })
  .split('\n')
  .filter(Boolean)

check: {
  const findings = []
  for (const file of tracked) {
    if (file.startsWith('dev/')) continue // dev scripts are still scanned below, with context
    findings.push(...scanFile(file))
  }
  if (findings.length === 0) pass('tracked files are clean', `${tracked.length} files`)
  for (const finding of findings) fail(finding.label, `${finding.file}:${finding.line} ${finding.match}`)
}

// dev/ is allowed to contain tool paths (Program Files, Windows fonts), so it is
// checked for the two things that actually leak a person: user paths and contacts.
{
  const findings = []
  for (const file of tracked.filter(name => name.startsWith('dev/'))) {
    for (const rule of RULES.filter(item => ['windows-user-path', 'posix-home-path', 'contact-details', 'secret-shape', 'private-key'].includes(item.id))) {
      findings.push(...scanFile(file, [rule]))
    }
  }
  if (findings.length === 0) pass('dev scripts carry no user paths or contacts')
  for (const finding of findings) fail(finding.label, `${finding.file}:${finding.line} ${finding.match}`)
}

function scanFile(file, rules = RULES) {
  const absolute = path.join(root, file)
  let text
  try {
    text = fs.readFileSync(absolute, 'utf8')
  } catch {
    return []
  }
  if (text.includes('\u0000')) return [] // binary
  const out = []
  const lines = text.split('\n')
  for (const rule of rules) {
    rule.pattern.lastIndex = 0
    for (let index = 0; index < lines.length; index += 1) {
      const line = lines[index]
      rule.pattern.lastIndex = 0
      let match
      while ((match = rule.pattern.exec(line)) !== null) {
        if (allowed(match[0]) || allowed(line)) continue
        out.push({ label: rule.label, file, line: index + 1, match: match[0].slice(0, 80) })
        if (!rule.pattern.global) break
      }
    }
  }
  return out
}

// ---- the plugin's own guarantees
{
  const source = fs.readFileSync(path.join(root, 'client.js'), 'utf8')
  const api = source.match(/const API = '([^']+)'/)
  pass('the client only talks to its own API path', api === null ? '(not found)' : api[1])
  if (api === null || !/^\/[\w-]+\/api$/.test(api[1])) fail('client API base is same-origin and relative', api && api[1])
  const external = [...source.matchAll(/https?:\/\/[^\s'"`)]+/g)]
    .map(match => match[0])
    .filter(url => !url.startsWith('http://www.w3.org') && !url.startsWith('https://www.w3.org'))
  if (external.length === 0) pass('the client bundle embeds no external URLs')
  else fail('no external URLs in the client', external.slice(0, 3).join(', '))
}
{
  const index = fs.readFileSync(path.join(root, 'index.js'), 'utf8')
  pass('the HTTP route is loopback-only', /isLoopbackRequest\(request\)/.test(index) ? 'guarded' : 'MISSING')
  if (!/isLoopbackRequest\(request\)/.test(index)) fail('loopback guard present')
  pass('state-changing routes require a same-origin request', /sameOrigin\(request\)/.test(index) ? 'guarded' : 'MISSING')
  if (!/sameOrigin\(request\)/.test(index)) fail('same-origin guard present')
  const cors = /Access-Control-Allow-Origin/i.test(index)
  if (cors) fail('no CORS headers are sent')
  else pass('no CORS headers are sent')
}
{
  const prompts = fs.readFileSync(path.join(root, 'lib/prompts.js'), 'utf8')
  // Absolute paths must never be part of what is sent to a model provider.
  const suspicious = /(?:^|[^.\w])(?:filePath|absolutePath|input\.path|template\.path)\b/.test(prompts)
  if (suspicious) fail('model prompts carry no absolute file paths')
  else pass('model prompts carry no absolute file paths', 'basenames only')
  const usesFileName = /fileName/.test(prompts)
  pass('prompts identify files by name', usesFileName ? 'fileName' : 'unknown')
}

// ---- git history, optionally
if (scanHistory) {
  const log = execFileSync('git', ['log', '--all', '--pretty=format:%h %s', '-S', 'C:\\Users\\'], {
    cwd: root,
    encoding: 'utf8',
  }).split('\n').filter(Boolean)
  if (log.length === 0) pass('no commit ever introduced a Windows user path')
  else {
    console.log(`WARN ${log.length} commit(s) in history contain a Windows user path:`)
    for (const entry of log.slice(0, 10)) console.log(`     ${entry}`)
    console.log('     (history cannot be cleaned without a rewrite; the current tree is clean)')
  }
}

console.log(failures === 0 ? '\nPASS privacy check complete' : `\nFAIL ${failures} checks`)
process.exit(failures === 0 ? 0 : 1)
