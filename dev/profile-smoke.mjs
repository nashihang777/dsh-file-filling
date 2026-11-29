/**
 * Host smoke test for the portable profile format: export, import (file and
 * pasted JSON), bundle import, duplicate, and the validation errors.
 */
import { mkdirSync, rmSync, writeFileSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { FileFillingService } from '../lib/service.js'

const root = resolve('dev/out/profile-smoke')
const userDir = resolve('dev/out/profile-smoke-user')
rmSync(root, { recursive: true, force: true })
rmSync(userDir, { recursive: true, force: true })
mkdirSync(userDir, { recursive: true })

let failures = 0
function check(label, condition, detail = '') {
  if (condition) console.log(`PASS ${label}`)
  else { failures += 1; console.log(`FAIL ${label}${detail ? ` - ${detail}` : ''}`) }
}
function expectError(label, fn, fragment) {
  try {
    fn()
    check(label, false, 'no error thrown')
  } catch (error) {
    const message = String(error?.message ?? error)
    check(label, message.includes(fragment), message)
  }
}

const service = new FileFillingService({ dataDir: root, config: { autoRegisterSkills: false } })
const created = service.createProfile({
  name: '张三 · 综合处',
  role: '综合处副主任',
  organization: '示例单位综合处',
  background: '本人姓名张三，负责月度统计。',
  responsibilities: '统计报表、月报',
  style: '简洁、正式',
  constraints: ['不得编造数据', '金额单位为万元'],
})

// ---- export
const exported = service.exportProfile(created.profileId)
check('export returns JSON text', typeof exported.json === 'string' && exported.json.includes('dsh-file-filling-profile'))
check('export file name ends with .profile.json', exported.fileName.endsWith('.profile.json'), exported.fileName)
const document = JSON.parse(exported.json)
check('export format envelope', document.format === 'dsh-file-filling-profile' && document.version === 1)
check('export has every field', ['name', 'role', 'organization', 'background', 'responsibilities', 'style', 'constraints'].every(key => document.profile[key] !== undefined))
check('export drops ids and timestamps', document.profile.id === undefined && document.profile.createdAt === undefined && document.profile.version === undefined)
check('export keeps constraints', document.profile.constraints.length === 2)

// ---- import from a file path
const filePath = join(userDir, 'team.profile.json')
writeFileSync(filePath, JSON.stringify({
  format: 'dsh-file-filling-profile',
  version: 1,
  profile: {
    name: '李四 · 项目负责人',
    role: '项目负责人',
    organization: '示例单位工程技术部',
    background: '负责设备安装与验收。',
    responsibilities: '项目进度、验收材料',
    style: '直述事实',
    constraints: '不夸大进度\n进度按周更新',
  },
}, null, 2))
const imported = service.importProfiles({ path: filePath })
check('file import creates one profile', imported.count === 1 && imported.imported[0].name === '李四 · 项目负责人')
const li = Object.values(service.db.profiles).find(profile => profile.name === '李四 · 项目负责人')
check('imported fields land', li.role === '项目负责人' && li.organization === '示例单位工程技术部')
check('newline-separated constraints are split', li.constraints.length === 2 && li.constraints[1] === '进度按周更新')
check('imported profile starts at v1', li.version === 1 && li.history.length === 0)
check('source recorded', typeof li.source === 'string' && li.source.includes('team.profile.json'))
check('import does not copy the file', readFileSync(filePath, 'utf8').includes('李四'))

// ---- name collision gets a suffix
const again = service.importProfiles({ path: filePath })
check('duplicate name gets a suffix', again.imported[0].name === '李四 · 项目负责人 (2)', again.imported[0].name)
check('collision reported', again.renamed === true)

// ---- dry run creates nothing
const before = Object.keys(service.db.profiles).length
const preview = service.importProfiles({ path: filePath, dryRun: true })
check('dry run reports contents', preview.count === 1 && preview.profiles[0].name === '李四 · 项目负责人')
check('dry run creates nothing', Object.keys(service.db.profiles).length === before)

// ---- pasted JSON
const pasted = service.importProfiles({
  json: JSON.stringify({ profile: { name: '王五 · 财务', role: '会计', constraints: ['只使用财务口径'] } }),
})
check('pasted JSON imports without envelope', pasted.count === 1)
const wang = Object.values(service.db.profiles).find(profile => profile.name === '王五 · 财务')
check('bare profile accepted', wang.role === '会计' && wang.constraints.length === 1)

// ---- bundle of many
const bundle = service.importProfiles({
  json: JSON.stringify({
    format: 'dsh-file-filling-profile',
    version: 1,
    profiles: [
      { name: '甲', role: 'A' },
      { name: '乙', role: 'B' },
      { name: '丙', role: 'C' },
    ],
  }),
})
check('bundle imports all three', bundle.count === 3)
check('bundle keeps order', bundle.imported.map(item => item.name).join(',') === '甲,乙,丙')

// ---- export all
const all = service.exportAllProfiles()
const allDocument = JSON.parse(all.json)
check('export all lists every profile', allDocument.profiles.length === Object.keys(service.db.profiles).length)
check('export all is importable', service.importProfiles({ json: all.json }).count === allDocument.profiles.length)

// ---- duplicate
const beforeCount = Object.keys(service.db.profiles).length
const copy = service.duplicateProfile(created.profileId, {})
const original = service.db.profiles[created.profileId]
const duplicated = service.db.profiles[copy.profileId]
check('duplicate creates a new profile', copy.ok === true && copy.profileId !== created.profileId)
check('duplicate defaults to 副本 name', copy.name === '张三 · 综合处 副本', copy.name)
check('duplicate copies every field', duplicated.role === original.role
  && duplicated.organization === original.organization
  && duplicated.background === original.background
  && duplicated.responsibilities === original.responsibilities
  && duplicated.style === original.style
  && duplicated.constraints.join('|') === original.constraints.join('|'))
check('duplicate starts at v1', duplicated.version === 1 && duplicated.history.length === 0)
check('duplicate records its origin', duplicated.copiedFrom === created.profileId)
check('profile count grew by one', Object.keys(service.db.profiles).length === beforeCount + 1)

// Editing the copy must not touch the original.
service.updateProfile(copy.profileId, { name: '张三 · 综合处（改）', style: '非常简洁' })
check('original untouched by copy edit', service.db.profiles[created.profileId].style === '简洁、正式')
check('copy edit applied', service.db.profiles[copy.profileId].style === '非常简洁')

const named = service.duplicateProfile(created.profileId, { name: '自定义名字' })
check('duplicate accepts a name', named.name === '自定义名字')
// The copy above was renamed, so the default name is free again; force a real clash.
service.duplicateProfile(created.profileId, { name: '同名副本' })
const clash = service.duplicateProfile(created.profileId, { name: '同名副本' })
check('duplicate avoids a name clash', clash.name === '同名副本 (2)', clash.name)

// ---- validation
expectError('rejects empty file', () => service.importProfiles({ path: join(userDir, 'empty.json') }), '文件不存在')
writeFileSync(join(userDir, 'empty.json'), '   ')
expectError('rejects empty content', () => service.importProfiles({ path: join(userDir, 'empty.json') }), '内容为空')
writeFileSync(join(userDir, 'bad.json'), '{ not json')
expectError('rejects broken JSON', () => service.importProfiles({ path: join(userDir, 'bad.json') }), '不是有效的 JSON')
writeFileSync(join(userDir, 'array.json'), '[1,2]')
expectError('rejects a JSON array', () => service.importProfiles({ path: join(userDir, 'array.json') }), 'JSON 对象')
writeFileSync(join(userDir, 'foreign.json'), JSON.stringify({ format: 'other-tool', profile: { name: 'x' } }))
expectError('rejects another tool format', () => service.importProfiles({ path: join(userDir, 'foreign.json') }), '不是本插件的档案文件')
writeFileSync(join(userDir, 'newer.json'), JSON.stringify({ format: 'dsh-file-filling-profile', version: 9, profile: { name: 'x' } }))
expectError('rejects a newer format version', () => service.importProfiles({ path: join(userDir, 'newer.json') }), '高于本插件支持')
expectError('rejects a profile without a name', () => service.importProfiles({ json: JSON.stringify({ profile: { role: 'x' } }) }), '缺少 name')
expectError('rejects an empty payload', () => service.importProfiles({}), '没有收到档案内容')
writeFileSync(join(userDir, 'notes.txt'), 'hello')
expectError('rejects a non-json file', () => service.importProfiles({ path: join(userDir, 'notes.txt') }), '不支持的文件类型')

// ---- persistence
const reopened = new FileFillingService({ dataDir: root, config: { autoRegisterSkills: false } })
check('imported profiles persisted', Object.keys(reopened.db.profiles).length === Object.keys(service.db.profiles).length)
check('duplicate origin persisted', reopened.db.profiles[copy.profileId].copiedFrom === created.profileId)

console.log(failures === 0 ? '\nPASS profile format smoke complete' : `\nFAIL ${failures} checks`)
process.exit(failures === 0 ? 0 : 1)
