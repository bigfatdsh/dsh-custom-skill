/**
 * 设置页 ↔ 宿主的 HTTP 通道。
 *
 * 为什么走 webServer 路由而不是 Typert Remote：这个插件要装进任何 DSH 发行版，
 * 而 Remote 的命名空间由 TypeScript 装饰器在构建期生成。一条同源 HTTP 路由
 * 不依赖任何编译产物，升级 DSH 也不会断；代价是要自己做请求校验——下面就做了。
 *
 * @module dsh-custom-skill/lib/server
 */
import { composeBlock } from './compose.js'
import { emptyEnv, matchSkill, resolveSkills } from './match.js'
import { LIMITS, TASK_KINDS } from './model.js'
import { runSelfCheck } from './selfcheck.js'
import { inferTasks } from './tasks.js'

/** 挂载路径。浏览器侧按 document.baseURI 拼同名路径，改动要同步 client.js。 */
export const ROUTE_PATH = '/dsh-custom-skill'

/** 请求体上限：一条规矩最大两万字，两百条也不过几兆。 */
const BODY_LIMIT = 4 * 1024 * 1024

/**
 * 组装 API 处理器（与 HTTP 无关，便于单测）。
 * @param {{ store: object, runtime: () => object, log?: object }} deps 依赖。
 * @returns {{ handle: (request: { method: string, path: string, body?: unknown }) => Promise<{ status: number, body: object }> }} 处理器。
 */
export function createApi (deps) {
  const store = deps.store
  const runtime = deps.runtime ?? (() => ({}))
  const temp = deps.temp ?? { list: () => [], add: () => null, remove: () => false, clear: () => 0 }
  const taskPin = deps.taskPin ?? { list: () => [], set: () => [] }
  const catalogRefresh = deps.catalog?.refresh ?? (async () => {})

  /**
   * 任务类型词表与限制：界面据此渲染，不必在前端再抄一份。
   * @returns {object} 元数据。
   */
  function meta () {
    return {
      route: ROUTE_PATH,
      limits: LIMITS,
      tasks: TASK_KINDS,
      version: 1,
    }
  }

  /**
   * 当前环境清单：给界面的下拉框用，全部来自宿主真实状态。
   * @returns {object} 清单。
   */
  function envCatalog () {
    const live = runtime()
    return live.catalog ?? { models: [], efforts: [], workspaces: [], presets: [], tools: [] }
  }

  /**
   * 整份状态（含界面需要的附属信息）。
   * @returns {object} 响应体。
   */
  function stateResponse () {
    const state = store.snapshot()
    const live = runtime()
    return {
      ok: true,
      state,
      temp: temp.list(),
      taskPin: taskPin.list(),
      history: typeof store.history === 'function' ? store.history() : {},
      catalog: envCatalog(),
      meta: meta(),
      runtime: {
        attachedAgents: live.attachedAgents ?? [],
        liveAgents: live.liveAgents ?? 0,
        lastAssembly: live.lastAssembly ?? null,
        lastEnv: live.lastEnv ?? null,
        loadErrors: live.loadErrors ?? [],
        hasSystemPrompt: live.hasSystemPrompt === true,
        routeRegistered: live.routeRegistered === true,
      },
    }
  }

  /**
   * 复盘「最近一次真实注入」：用当时的环境把判定重算一遍，给出逐条原因。
   * 侧栏页靠它回答「这一轮到底带了什么、为什么没带别的」。
   * @returns {object} 响应体。
   */
  function liveReport () {
    const state = store.snapshot()
    const live = runtime()
    const env = live.lastEnv ?? null
    if (env === null) {
      return { ok: true, assembled: false, at: null, env: null, included: [], excluded: [], budget: null, block: '' }
    }
    const tempList = temp.list().map(item => ({
      id: item.id,
      name: item.name,
      content: item.content,
      enabled: true,
      mode: 'always',
      actor: 'any',
    }))
    const skills = [...tempList, ...state.skills]
    // 手动固定的任务类型要同时体现在「判定」和「展示」上，否则面板里会自相矛盾。
    const tasks = [...new Set([...(Array.isArray(env.tasks) ? env.tasks : []), ...taskPin.list()])]
    const resolved = resolveSkills(skills, {
      model: env.model ?? null,
      provider: env.provider ?? null,
      sessionId: env.sessionId ?? null,
      effort: env.effort ?? null,
      cwd: env.cwd ?? null,
      preset: env.preset ?? null,
      tasks: new Set(tasks),
      actor: env.actor === 'sub' ? 'sub' : 'main',
      text: String(env.text ?? ''),
    }, {
      globalEnabled: state.settings.enabled !== false,
      budgetChars: state.settings.budgetChars,
    })
    const block = composeBlock(resolved.included.map(entry => entry.skill), { budgetChars: state.settings.budgetChars })
    return {
      ok: true,
      assembled: true,
      at: live.lastAssembly?.at ?? null,
      env: { ...env, tasks },
      temp: tempList.length,
      included: resolved.included.map(entry => ({ id: entry.skill.id, name: entry.skill.name, reason: entry.reason, temp: entry.skill.id.startsWith('tmp_') })),
      excluded: resolved.excluded.map(entry => ({ id: entry.skill.id, name: entry.skill.name, reason: entry.reason, detail: entry.detail ?? null })),
      budget: { used: block.used, limit: block.limit, chars: [...block.text].length, skipped: block.skipped.length },
      block: block.text,
    }
  }

  /**
   * 测算：给一组条件，看这一轮会带上哪些、漏掉哪些、为什么。
   * @param {object} payload 请求体。
   * @returns {object} 响应体。
   */
  function preview (payload) {
    const state = store.snapshot()
    const skills = Array.isArray(payload?.skills) ? payload.skills : state.skills
    const input = payload?.env ?? {}
    const inferred = inferTasks(String(input.text ?? ''))
    const env = {
      ...emptyEnv(),
      model: input.model ?? null,
      provider: input.provider ?? null,
      sessionId: input.sessionId ?? null,
      effort: input.effort ?? null,
      cwd: input.cwd ?? null,
      preset: input.preset ?? null,
      actor: input.actor === 'sub' ? 'sub' : 'main',
      text: String(input.text ?? ''),
      tasks: new Set([...(Array.isArray(input.tasks) ? input.tasks : []), ...inferred.tasks]),
    }
    const settings = { ...state.settings, ...(payload?.settings ?? {}) }
    const resolved = resolveSkills(skills, env, {
      globalEnabled: settings.enabled !== false,
      budgetChars: settings.budgetChars,
    })
    const block = composeBlock(resolved.included.map(entry => entry.skill), { budgetChars: settings.budgetChars })
    return {
      ok: true,
      env: {
        model: env.model,
        effort: env.effort,
        cwd: env.cwd,
        preset: env.preset,
        actor: env.actor,
        tasks: [...env.tasks],
        inferredTasks: [...inferred.tasks],
        evidence: inferred.evidence,
      },
      included: resolved.included.map(entry => ({ id: entry.skill.id, name: entry.skill.name, reason: entry.reason })),
      excluded: resolved.excluded.map(entry => ({ id: entry.skill.id, name: entry.skill.name, reason: entry.reason, detail: entry.detail ?? null })),
      skipped: block.skipped.map(skill => ({ id: skill.id, name: skill.name })),
      budget: { used: block.used, limit: block.limit, chars: [...block.text].length },
      block: block.text,
    }
  }

  /**
   * 处理一次调用。
   * @param {{ method: string, path: string, body?: unknown }} request 请求。
   * @returns {Promise<{ status: number, body: object }>} 响应。
   */
  async function handle (request) {
    const method = String(request?.method ?? 'GET').toUpperCase()
    const path = String(request?.path ?? '/').split('?')[0]

    if (path === `${ROUTE_PATH}/api/health`) {
      return { status: 200, body: { ok: true, at: new Date().toISOString(), version: meta().version } }
    }
    if (path === `${ROUTE_PATH}/api/state` && method === 'GET') {
      return { status: 200, body: stateResponse() }
    }
    if (path === `${ROUTE_PATH}/api/state` && (method === 'PUT' || method === 'POST')) {
      const payload = request.body !== null && typeof request.body === 'object' ? request.body : {}
      const result = await store.replace(payload.state, { revision: payload.revision })
      if (result.conflict === true) {
        return { status: 409, body: { ok: false, error: 'REVISION_CONFLICT', ...stateResponse() } }
      }
      if (result.ok !== true) {
        return { status: 400, body: { ok: false, error: 'INVALID_STATE', errors: result.errors, ...stateResponse() } }
      }
      return { status: 200, body: { ok: true, warnings: result.warnings ?? [], ...stateResponse() } }
    }
    if (path === `${ROUTE_PATH}/api/selfcheck` && (method === 'POST' || method === 'GET')) {
      const live = runtime()
      const report = runSelfCheck({
        store,
        runtime: { ...live, loadErrors: live.loadErrors ?? [] },
      })
      return { status: 200, body: { ok: true, report, state: store.snapshot(), catalog: envCatalog(), meta: meta() } }
    }
    if (path === `${ROUTE_PATH}/api/preview` && method === 'POST') {
      try {
        return { status: 200, body: preview(request.body) }
      } catch (error) {
        return { status: 400, body: { ok: false, error: error instanceof Error ? error.message : String(error) } }
      }
    }
    if (path === `${ROUTE_PATH}/api/skill` && method === 'POST') {
      // 单条判定：界面在编辑时即时显示「这条现在会不会带上」。
      const payload = request.body !== null && typeof request.body === 'object' ? request.body : {}
      const state = store.snapshot()
      const env = { ...emptyEnv(), model: payload.model ?? null, effort: payload.effort ?? null, cwd: payload.cwd ?? null, preset: payload.preset ?? null, actor: 'main', text: String(payload.text ?? ''), tasks: inferTasks(String(payload.text ?? '')).tasks }
      const verdict = matchSkill(payload.skill, env, { globalEnabled: state.settings.enabled !== false })
      return { status: 200, body: { ok: true, verdict } }
    }
    if (path === `${ROUTE_PATH}/api/live` && (method === 'POST' || method === 'GET')) {
      return { status: 200, body: liveReport() }
    }
    if (path === `${ROUTE_PATH}/api/temp` && method === 'POST') {
      const payload = request.body !== null && typeof request.body === 'object' ? request.body : {}
      const action = String(payload.action ?? '')
      if (action === 'add') {
        const name = String(payload.name ?? '').trim().slice(0, LIMITS.maxName)
        const content = String(payload.content ?? '').trim().slice(0, LIMITS.maxContent)
        if (name === '' || content === '') {
          return { status: 400, body: { ok: false, error: 'TEMP_INVALID', message: '临时规矩需要名字和内容' } }
        }
        temp.add(name, content)
        return { status: 200, body: { ok: true, temp: temp.list(), ...liveReport() } }
      }
      if (action === 'remove') {
        temp.remove(String(payload.id ?? ''))
        return { status: 200, body: { ok: true, temp: temp.list() } }
      }
      if (action === 'clear') {
        temp.clear()
        return { status: 200, body: { ok: true, temp: temp.list() } }
      }
      return { status: 400, body: { ok: false, error: 'TEMP_UNKNOWN_ACTION', action } }
    }
    if (path === `${ROUTE_PATH}/api/catalog` && (method === 'POST' || method === 'GET')) {
      // 界面打开时拉一次全量候选：模型/思考深度/工作区/预设/会话都从宿主真实来源问。
      await catalogRefresh()
      return { status: 200, body: { ok: true, ...stateResponse() } }
    }
    if (path === `${ROUTE_PATH}/api/task` && method === 'POST') {
      // 手动固定任务类型：只接受词表里的 id，未知值直接丢弃，避免造出「永不命中」的条件。
      const payload = request.body !== null && typeof request.body === 'object' ? request.body : {}
      const known = new Set(TASK_KINDS.map(kind => kind.id))
      const wanted = Array.isArray(payload.tasks) ? payload.tasks.map(String).filter(id => known.has(id)) : []
      const next = taskPin.set(wanted)
      return { status: 200, body: { ok: true, taskPin: next, ...liveReport() } }
    }
    return { status: 404, body: { ok: false, error: 'NOT_FOUND', path } }
  }

  return { handle, meta }
}

/**
 * 读取请求体。
 * @param {import('node:http').IncomingMessage} req 请求。
 * @returns {Promise<unknown>} 解析后的 JSON（空体为 null）。
 */
async function readJsonBody (req) {
  const chunks = []
  let size = 0
  for await (const chunk of req) {
    size += chunk.length
    if (size > BODY_LIMIT) {
      const error = new Error('body too large')
      error.code = 'BODY_TOO_LARGE'
      throw error
    }
    chunks.push(chunk)
  }
  if (size === 0) return null
  const text = Buffer.concat(chunks).toString('utf8')
  if (text.trim() === '') return null
  return JSON.parse(text)
}

/**
 * 写 JSON 响应。
 * @param {import('node:http').ServerResponse} res 响应。
 * @param {number} status 状态码。
 * @param {object} body 响应体。
 * @returns {void}
 */
function sendJson (res, status, body) {
  const payload = JSON.stringify(body)
  res.statusCode = status
  res.setHeader('content-type', 'application/json; charset=utf-8')
  res.setHeader('charset', 'utf-8')
  res.setHeader('cache-control', 'no-store')
  res.end(payload)
}

/**
 * 把路由挂到宿主 webServer。
 * @param {object} ctx 宿主上下文。
 * @param {{ api: { handle: Function }, log?: object }} deps 依赖。
 * @returns {{ registered: boolean, dispose: (() => void) | null, reason?: string }} 结果。
 */
export function registerRoutes (ctx, deps) {
  let webServer
  try {
    // 只走 ctx.get：属性访问在未声明注入时会抛错，而这里没有任何注入声明。
    webServer = typeof ctx.get === 'function' ? ctx.get('webServer') : undefined
  } catch {
    webServer = undefined
  }
  if (webServer === undefined || webServer === null || typeof webServer.register !== 'function') {
    return { registered: false, dispose: null, reason: 'WEB_SERVER_UNAVAILABLE' }
  }

  const handler = async (req, res) => {
    try {
      const body = req.method === 'PUT' || req.method === 'POST' ? await readJsonBody(req) : null
      const result = await deps.api.handle({ method: req.method ?? 'GET', path: req.url ?? '/', body })
      sendJson(res, result.status, result.body)
    } catch (error) {
      const code = error?.code
      if (code === 'BODY_TOO_LARGE') {
        sendJson(res, 413, { ok: false, error: 'BODY_TOO_LARGE', message: '请求体太大（上限 4 MiB）' })
        return
      }
      deps.log?.warn?.(`[custom-skill] route failed: ${error instanceof Error ? error.message : String(error)}`)
      if (!res.writableEnded) {
        sendJson(res, 400, { ok: false, error: 'BAD_REQUEST', message: '请求无法解析（不是合法 JSON 或字段缺失）' })
      }
    }
  }

  try {
    const dispose = webServer.register({ kind: 'prefix', path: ROUTE_PATH, handler })
    return { registered: true, dispose: typeof dispose === 'function' ? dispose : () => {} }
  } catch (error) {
    return { registered: false, dispose: null, reason: error instanceof Error ? error.message : String(error) }
  }
}
