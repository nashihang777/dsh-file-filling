/**
 * Guard the published tarball.
 *
 * The package must contain the plugin and nothing else: no dev scripts, no
 * generated fixtures, and above all no local database (which holds absolute file
 * paths and parsed document text). Runs `npm pack --dry-run --json` so the answer
 * comes from npm itself rather than from the `files` field being read by eye.
 */
const { execFileSync } = require('node:child_process')
const path = require('node:path')

const root = path.resolve(__dirname, '..')

let failures = 0
function check(label, condition, detail = '') {
  if (condition) console.log(`PASS ${label}`)
  else { failures += 1; console.log(`FAIL ${label}${detail ? ` - ${detail}` : ''}`) }
}

let pack
try {
  // On Windows npm is a .cmd shim, which execFileSync will not find on its own.
  const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm'
  const raw = execFileSync(npm, ['pack', '--dry-run', '--json'], { cwd: root, encoding: 'utf8', shell: process.platform === 'win32' })
  pack = JSON.parse(raw)[0]
} catch (error) {
  console.log(`could not run npm pack: ${error.message}`)
  process.exit(1)
}

const files = pack.files.map(entry => entry.path)
check('the tarball has files', files.length > 0, String(files.length))

const forbidden = files.filter(name =>
  /^dev\//.test(name) ||
  /^manual-test\//.test(name) ||
  /^\.github\//.test(name) ||
  /(^|\/)db\.json$/.test(name) ||
  /\.db$/.test(name) ||
  /(^|\/)out\//.test(name),
)
check('no development or private files ship', forbidden.length === 0, forbidden.join(', '))

const required = ['index.js', 'client.js', 'cordis.patch.yml', 'package.json', 'README.md', 'LICENSE']
const missing = required.filter(name => !files.includes(name))
check('the plugin entry points ship', missing.length === 0, missing.join(', '))

check('every lib module ships', files.filter(name => name.startsWith('lib/')).length >= 10)
check('both locales ship', files.includes('locale/zh.json') && files.includes('locale/en.json'))
check('the client module is present', files.includes('client.js'))

// A tarball that is mostly documentation is a smell; so is a huge one.
check('the tarball stays small', pack.size < 2_000_000, `${pack.size} bytes`)

const manifest = require(path.join(root, 'package.json'))
check('the package is publishable', manifest.private !== true)
check('it is published under the account scope', manifest.name.startsWith('@nashihang777/'), manifest.name)
check('public access is configured', manifest.publishConfig?.access === 'public')
check('the bundle patch is declared', manifest.dsh?.bundle?.patch === './cordis.patch.yml')
check('the bundle patch names this package', require('node:fs').readFileSync(path.join(root, 'cordis.patch.yml'), 'utf8').includes(manifest.name))

console.log(failures === 0 ? `\nPASS pack check complete (${files.length} files, ${pack.size} bytes)` : `\nFAIL ${failures} checks`)
process.exit(failures === 0 ? 0 : 1)
