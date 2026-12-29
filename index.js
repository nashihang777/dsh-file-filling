/**
 * Host half of the file-filling workbench.
 *
 * - one local JSON database under the DSH profile
 * - category skills registered into the DSH skill registry
 * - one loopback-only HTTP API for the full-page Client workbench
 * - one agent tool sharing the same service operations
 */
import { createReadStream, existsSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { isAbsolute, join } from 'node:path'
import { FileFillingService } from './lib/service.js'
import { MAX_BODY_BYTES } from './lib/constants.js'

export const inject = ['tools']

function resolveDataDir(config) {
  if (typeof config?.dataDir === 'string' && config.dataDir.trim() !== '' && isAbsolute(config.dataDir.trim())) {
    return config.dataDir.trim()
  }
  const profileDir = process.env.DSH_PROFILE_DIR
    || join(homedir(), '.dsh', 'profiles', process.env.DSH_PROFILE || 'desktop')
  return join(profileDir, 'file-filling')
}

function sameOrigin(request) {
  const origin = request.headers.origin
  if (typeof origin !== 'string' || origin === '') return true
  const host = request.headers.host
  try {
    return new URL(origin).host === host
  } catch {
    return false
  }
}

function isLoopbackRequest(request) {
  const address = request.socket?.remoteAddress ?? ''
  return address === ''
    || address === '::1'
    || address === '127.0.0.1'
    || address.startsWith('127.')
    || address === '::ffff:127.0.0.1'
    || address.endsWith('::1')
}

function sendJson(response, status, body) {
  const text = JSON.stringify(body)
  response.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'content-length': Buffer.byteLength(text),
  })
  response.end(text)
}

async function readJsonBody(request, limit = MAX_BODY_BYTES * 2 + 1024) {
  let size = 0
  const chunks = []
  for await (const chunk of request) {
    size += chunk.length
    if (size > limit) throw new Error('请求体过大')
    chunks.push(chunk)
  }
  if (chunks.length === 0) return {}
  return JSON.parse(Buffer.concat(chunks).toString('utf8'))
}

function contentDisposition(name, inline) {
  const raw = String(name)
  // Browsers prefer the RFC 5987 `filename*` value; the ASCII fallback only
  // needs to stay a legal header token, so a fully non-ASCII name collapses to
  // "<stem>.<ext>" rather than a row of underscores.
  let ascii = raw.replace(/[^\x20-\x7e]/g, ' ').replace(/["\\]/g, '_').replace(/\s+/g, ' ').trim()
  const extension = /\.([A-Za-z0-9]{1,8})$/.exec(raw)
  const stem = extension === null ? ascii : ascii.slice(0, Math.max(0, ascii.length - extension[0].length))
  if (stem.replace(/[^A-Za-z0-9]/g, '').length < 2) {
    ascii = `document${extension === null ? '' : `.${extension[1]}`}`
  } else if (ascii.startsWith('.')) {
    ascii = `document${ascii}`
  }
  const encoded = encodeURIComponent(raw)
  return `${inline ? 'inline' : 'attachment'}; filename="${ascii}"; filename*=UTF-8''${encoded}`
}

function serveFile(request, response, file, { inline }) {
  let size = file.size
  try {
    size = statSync(file.absolute).size
  } catch {
    sendJson(response, 404, { ok: false, error: '文件已不在本地' })
    return
  }
  const headers = {
    'content-type': file.mime,
    'content-disposition': contentDisposition(file.name, inline),
    'cache-control': 'private, no-store',
    'accept-ranges': 'bytes',
  }
  const range = /^bytes=(\d*)-(\d*)$/.exec(String(request.headers.range ?? ''))
  if (range !== null) {
    const start = range[1] === '' ? 0 : Number(range[1])
    const end = range[2] === '' ? size - 1 : Math.min(size - 1, Number(range[2]))
    if (!Number.isFinite(start) || !Number.isFinite(end) || start > end || start >= size) {
      response.writeHead(416, { 'content-range': `bytes */${size}` })
      response.end()
      return
    }
    response.writeHead(206, {
      ...headers,
      'content-range': `bytes ${start}-${end}/${size}`,
      'content-length': end - start + 1,
    })
    if (request.method === 'HEAD') {
      response.end()
      return
    }
    const stream = createReadStream(file.absolute, { start, end })
    stream.on('error', () => { try { response.destroy() } catch { /* closed */ } })
    stream.pipe(response)
    return
  }
  response.writeHead(200, { ...headers, 'content-length': size })
  if (request.method === 'HEAD') {
    response.end()
    return
  }
  const stream = createReadStream(file.absolute)
  stream.on('error', () => { try { response.destroy() } catch { /* closed */ } })
  stream.pipe(response)
}

function toolDefinition(service) {
  return {
    name: 'file_filling',
    description: [
      'Work with the local file-filling workbench: list profiles, task categories and filling tasks; read one task brief (profile, category skill, the template the user pointed at, parsed requirements/references, previous review marks, output directory); create a task; ask the workbench model to generate a version; or register files you produced yourself as a new version.',
      'Typical main-agent flow: file_filling { action: "get_task", taskId } → rewrite the working file it returns in place (or write a new file and pass its path) → file_filling { action: "submit_edit", taskId, files: [absolute paths], summary, changes }. The plugin keeps every version on a timeline and never deletes one; editing from an older version forks the timeline.',
      'Templates are not stored: a task keeps the absolute path the user chose and the plugin reads that file from its own location when it fills a version.',
      'Task, profile, skill and history data stay in the local DSH profile database. Filling and parsing run through the model route configured in DSH, so the relevant content (profile fields, template structure and text, parsed material, previous version text and review marks) is sent to that provider while the call runs.',
      'Category skills are registered as `file-filling-*`; load one with the skill tool when you need the full filling standards.',
    ].join(' '),
    parameters: {
      type: 'object',
      properties: {
        action: {
          type: 'string',
          enum: ['overview', 'list_tasks', 'get_task', 'create_task', 'start_generation', 'job_status', 'submit_edit', 'list_skills'],
          description: 'Operation to perform.',
        },
        taskId: { type: 'string', description: 'Filling task id.' },
        jobId: { type: 'string', description: 'Job id returned by start_generation.' },
        name: { type: 'string', description: 'For create_task: task name.' },
        categoryId: { type: 'string', description: 'For create_task: category id (general, daily-stats, task-book, or a custom id).' },
        profileId: { type: 'string', description: 'For create_task: profile id.' },
        files: { type: 'array', items: { type: 'string' }, description: 'For submit_version: absolute paths of .docx/.xlsx/.pdf/.doc files you generated.' },
        summary: { type: 'string', description: 'For submit_version: one-line description of this version.' },
        changes: { type: 'array', items: { type: 'string' }, description: 'For submit_version: concrete changes compared with the previous version.' },
        formats: { type: 'array', items: { type: 'string' }, description: 'For start_generation: desired formats (docx, pdf, doc, xlsx).' },
      },
      required: ['action'],
    },
    output: {
      schema: {
        type: 'object',
        properties: {
          ok: { type: 'boolean' },
          summary: { type: 'string' },
        },
      },
      render: (_args, value) => [{ type: 'text', text: String(value?.summary ?? '完成。') }],
    },
    async execute(args) {
      const action = String(args?.action ?? '')
      if (action === 'overview') return service.toolOverview()
      if (action === 'list_tasks') {
        const tasks = service.toolOverview().tasks
        return {
          ok: true,
          summary: tasks.length === 0 ? '还没有填写任务。' : tasks.map(task => `${task.name}（${task.categoryName}，v${task.currentVersionNumber}，${task.openMarks} 条待沉淀标记）`).join('；'),
          tasks,
        }
      }
      if (action === 'list_skills') {
        const skills = service.snapshot().skills.map(skill => ({
          id: skill.id,
          key: skill.key,
          name: skill.name,
          description: skill.description,
          version: skill.current?.version ?? 1,
          categoryIds: skill.categoryIds,
        }))
        return { ok: true, summary: skills.map(skill => `${skill.key}（v${skill.version}）：${skill.name}`).join('；'), skills }
      }
      if (action === 'get_task') {
        if (typeof args?.taskId !== 'string' || args.taskId === '') throw new Error('get_task 需要 taskId')
        const result = service.toolGetTask(args.taskId)
        return { ...result, summary: result.brief }
      }
      if (action === 'create_task') {
        const result = service.createTask({
          name: args?.name,
          categoryId: args?.categoryId,
          profileId: args?.profileId,
        })
        const taskId = result.taskId
        return { ok: true, taskId, summary: `已创建填写任务 ${taskId}。` }
      }
      if (action === 'start_generation') {
        if (typeof args?.taskId !== 'string' || args.taskId === '') throw new Error('start_generation 需要 taskId')
        const result = service.startGeneration(args.taskId, { formats: args?.formats })
        return { ok: true, jobId: result.jobId, summary: `已开始生成，jobId=${result.jobId}。完成后用 action="job_status" 查看结果。` }
      }
      if (action === 'job_status') {
        if (typeof args?.jobId !== 'string' || args.jobId === '') throw new Error('job_status 需要 jobId')
        const result = service.getJob(args.jobId)
        if (!result.ok) return result
        const job = result.job
        return { ...result, summary: `作业 ${job.status}：${job.stage}${job.error ? `（${job.error}）` : ''}` }
      }
      if (action === 'submit_edit' || action === 'submit_version') {
        if (typeof args?.taskId !== 'string' || args.taskId === '') throw new Error('submit_edit 需要 taskId')
        const result = service.submitEdit(args.taskId, {
          files: args?.files,
          summary: args?.summary,
          changes: args?.changes,
        })
        return {
          ...result,
          summary: `已在时间轴上登记版本 ${result.sequence}（${result.files.map(file => file.format).join('、')}）${result.warnings.length > 0 ? `；警告：${result.warnings.join('；')}` : ''}`,
        }
      }
      throw new Error(`未知操作：${action}`)
    },
  }
}

function actionHandler(service) {
  return async (type, payload) => {
    switch (type) {
      case 'profile.create': return service.createProfile(payload)
      case 'profile.update': return service.updateProfile(payload.profileId, payload)
      case 'profile.delete': return service.deleteProfile(payload.profileId)
      case 'profile.import': return service.importProfiles(payload)
      case 'profile.export': return service.exportProfile(payload.profileId)
      case 'profile.exportAll': return service.exportAllProfiles()
      case 'profile.duplicate': return service.duplicateProfile(payload.profileId, payload)
      case 'file.pick': return service.pickFile(payload)
      case 'dir.list': return service.listDirectory(payload?.path)
      case 'template.inspect': return service.inspectTemplatePath(payload?.path)
      case 'task.create': return service.createTask(payload)
      case 'task.update': return service.updateTask(payload.taskId, payload)
      case 'task.delete': return service.deleteTask(payload.taskId)
      case 'task.archive': return service.archiveTasks(payload.taskIds, true)
      case 'task.unarchive': return service.archiveTasks(payload.taskIds, false)
      case 'task.deleteMany': return service.deleteTasks(payload.taskIds)
      case 'task.openDir': return service.openTaskDirectory(payload.taskId)
      case 'data.openDir': return service.openDataDirectory()
      case 'task.template.add': return service.addTaskTemplate(payload.taskId, payload)
      case 'task.template.remove': return service.removeTaskTemplate(payload.taskId, payload.templateRefId)
      case 'task.template.primary': return service.setPrimaryTemplate(payload.taskId, payload.templateRefId)
      case 'task.template.inspect': return service.inspectTaskTemplate(payload.taskId, payload.templateRefId)
      case 'task.input.add': return service.addTaskInput(payload.taskId, payload)
      case 'task.input.addText': return service.addTaskText(payload.taskId, payload)
      case 'task.input.remove': return service.removeTaskInput(payload.taskId, payload.inputId)
      case 'task.input.parse': return service.parseInput(payload.taskId, payload.inputId)
      case 'task.input.parseAll': return service.parseAllInputs(payload.taskId)
      case 'task.generate': return service.startGeneration(payload.taskId, payload)
      case 'task.convert': return service.retryConversion(payload.taskId, payload.nodeId)
      case 'node.get': return service.nodeDetail(payload.taskId, payload.nodeId)
      case 'node.checkout': return service.checkoutNode(payload.taskId, payload.nodeId)
      case 'node.branch': return service.switchBranch(payload.taskId, payload.forkId, payload.childId)
      case 'recognition.create': return service.createRecognition(payload)
      case 'recognition.list': return { ok: true, recognitions: service.listRecognitions() }
      case 'recognition.get': return service.recognitionDetail(payload.recognitionId)
      case 'recognition.delete': return service.deleteRecognition(payload.recognitionId)
      case 'recognition.run': return service.startRecognition(payload.recognitionId)
      case 'recognition.select': return service.selectRecognitionAttempt(payload.recognitionId, payload.attemptId)
      case 'review.mark.add': return service.addMark(payload.taskId, payload)
      case 'review.mark.update': return service.updateMark(payload.taskId, payload.markId, payload)
      case 'review.mark.delete': return service.deleteMark(payload.taskId, payload.markId)
      case 'review.propose': return service.proposeSkill(payload.taskId, payload)
      case 'review.apply': return service.applySkillProposal(payload.taskId, payload.proposalId, payload)
      case 'skill.update': return service.updateSkill(payload.skillId, payload)
      case 'skill.restore': return service.restoreSkill(payload.skillId, payload.version)
      case 'skill.create': return service.createSkill(payload)
      case 'category.create': return service.createCategory(payload)
      case 'category.delete': return service.deleteCategory(payload.categoryId)
      case 'settings.update': return service.updateSettings(payload)
      case 'job.get': return service.getJob(payload.jobId)
      case 'job.cancel': return service.cancelJob(payload.jobId)
      default: throw new Error(`未知操作：${type}`)
    }
  }
}

export function apply(ctx, config = {}) {
  const dataDir = resolveDataDir(config)

  let skillDisposers = []
  const disposeSkills = () => {
    for (const dispose of skillDisposers) {
      try { dispose() } catch { /* already disposed */ }
    }
    skillDisposers = []
  }
  const refreshSkills = () => {
    disposeSkills()
    if (config.autoRegisterSkills === false) return
    const skillsService = typeof ctx.get === 'function' ? ctx.get('skills') : undefined
    if (skillsService === undefined || typeof skillsService.register !== 'function') return
    for (const skill of service.listSkillsForRegistration()) {
      if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(skill.key)) continue
      try {
        const dispose = skillsService.register({
          name: skill.key,
          description: skill.description,
          whenToUse: skill.whenToUse,
          content: skill.content,
          source: 'runtime',
          metadata: {
            plugin: '@nashihang777/dsh-file-filling',
            skillId: skill.id,
            version: skill.version,
            localOnly: true,
          },
          invocation: { modelInvocable: true, userInvocable: true },
        })
        skillDisposers.push(dispose)
      } catch { /* a duplicate or invalid registration must not block the plugin */ }
    }
  }

  const service = new FileFillingService({
    dataDir,
    config,
    getLlm: () => (typeof ctx.get === 'function' ? ctx.get('llm') : undefined),
    getDefaultSelection: () => {
      const agentDefaultModel = typeof ctx.get === 'function' ? ctx.get('agentDefaultModel') : undefined
      try {
        return agentDefaultModel?.currentSelection?.()
      } catch {
        return undefined
      }
    },
    onSkillsChanged: refreshSkills,
  })

  ctx.effect(() => {
    refreshSkills()
    return () => disposeSkills()
  }, 'file filling: category skills')

  const webServer = typeof ctx.get === 'function' ? ctx.get('webServer') : undefined
  if (webServer !== undefined && typeof webServer.register === 'function') {
    const handleAction = actionHandler(service)
    ctx.effect(() => webServer.register({
      kind: 'prefix',
      path: '/dsh-file-filling',
      // The workbench holds private local data, so it gates access itself:
      // loopback peers only, same-origin mutations, no CORS headers. The route
      // is anonymous at the carrier level so that in-page fetch and plain
      // <a href> downloads (PDF preview, file downloads) behave identically.
      auth: 'anonymous',
      handler: async (request, response) => {
        const url = new URL(request.url ?? '/', 'http://localhost')
        if (!url.pathname.startsWith('/dsh-file-filling/api/')) {
          sendJson(response, 404, { ok: false, error: 'not found' })
          return
        }
        if (!['GET', 'HEAD', 'POST'].includes(request.method ?? 'GET')) {
          response.writeHead(405, { allow: 'GET, HEAD, POST' })
          response.end()
          return
        }
        if (!isLoopbackRequest(request)) {
          sendJson(response, 403, { ok: false, error: 'local callers only' })
          return
        }
        if (request.method === 'POST' && !sameOrigin(request)) {
          sendJson(response, 403, { ok: false, error: 'untrusted origin' })
          return
        }
        const route = url.pathname.slice('/dsh-file-filling/api/'.length)
        try {
          if (request.method === 'GET' || request.method === 'HEAD') {
            if (route === 'health') {
              sendJson(response, 200, { ok: true, version: '0.11.6', runtime: 'local' })
              return
            }
            if (route === 'state') {
              const taskId = url.searchParams.get('taskId') ?? undefined
              sendJson(response, 200, service.snapshot(taskId))
              return
            }
            if (route.startsWith('file/')) {
              const file = service.resolveNodeFile(route.slice('file/'.length))
              serveFile(request, response, file, { inline: url.searchParams.get('inline') === '1' })
              return
            }
            sendJson(response, 404, { ok: false, error: 'not found' })
            return
          }
          if (route === 'action') {
            const body = await readJsonBody(request)
            const result = await handleAction(String(body?.type ?? ''), body?.payload ?? {})
            sendJson(response, 200, result)
            return
          }
          sendJson(response, 404, { ok: false, error: 'not found' })
        } catch (error) {
          sendJson(response, 400, {
            ok: false,
            error: String(error?.message ?? error),
            details: Array.isArray(error?.details) ? error.details : undefined,
          })
        }
      },
    }), 'file filling: local API')
  } else {
    ctx.logger?.warn?.('file-filling: webServer service unavailable; the Client page cannot reach the local API')
  }

  ctx.effect(() => ctx.tools.register(toolDefinition(service)), 'file filling: file_filling tool')
}
