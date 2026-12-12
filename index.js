/**
 * dsh-custom-skill —— Host 半侧。
 *
 * 它做四件事，顺序固定：
 *   1. 把用户写的规矩从磁盘读进内存（坏文件不丢，见 store.js）。
 *   2. 在 systemPrompt 上注册一个段落。段落的 text 是函数，每次装配重算：
 *      装配上下文里带着 `agent` 与 `modelSelection`，于是模型、工作区、预设、任务类型
 *      都不必提前绑定，中途换模型也不会失效。
 *   3. 挂一条同源 HTTP 路由（等 web 服务就绪再挂），设置页与侧栏页通过它读写规矩。
 *   4. 记录「最近一次真实注入」的完整环境，供自检和侧栏页复盘。
 *
 * 三条硬性纪律，全部来自一次真实事故：
 *   - **绝不在 ctx 上取属性。** Cordis 的 Context 是 Proxy，读取未声明注入的属性会抛错，
 *     `?.` 拦不住。所有服务一律走 `ctx.get(name)`，并且包在 try 里。
 *   - **段落 text 的每一个字节都在 try 里。** 连参数求值也必须在内层——
 *     上次就是 `buildText(cellFromScope(context))`，实参先求值先抛，外层 try 根本没接住，
 *     结果是每一轮对话直接 error。
 *   - **这个插件任何故障的上限是「规矩没带上」，绝不能是「模型不回答」。**
 *
 * @module dsh-custom-skill
 */
import { clampBudget, DEFAULT_BUDGET_CHARS } from './lib/model.js'
import { composeBlock } from './lib/compose.js'
import { resolveSkills } from './lib/match.js'
import { createStore } from './lib/store.js'
import { ensureDataDir, dataDir, stateFile } from './lib/paths.js'
import { createApi, registerRoutes, ROUTE_PATH } from './lib/server.js'
import { inferTasks, tasksFromTools } from './lib/tasks.js'

/** Cordis 插件名。 */
export const name = 'custom-skill'

/**
 * 只硬依赖 systemPrompt：任何会跑 Agent 的组合都有它，所以这个插件在 CLI 与 Web 里都能激活。
 * 其它服务（webServer / agents / agentPresets / agentDefaultModel / logger）一律可选，
 * 缺了就降级并让自检如实上报，绝不让插件整体不加载。
 */
export const inject = ['systemPrompt']

/** 段名。 */
export const SECTION_NAME = 'custom-skill:rules'

/**
 * 段落顺序：0 是人格前缀，20 紧跟其后。
 * 规矩是用户对本轮任务的要求，必须比工具说明更早被读到。
 */
export const SECTION_ORDER = 20

/** 统计节流：同一个会话五分钟内只记一次，避免每一步都写盘。 */
const STATS_INTERVAL_MS = 5 * 60 * 1000

/**
 * 在对象上安全地调用一个方法：属性读取和方法调用都在 try 里。
 * @param {object} target 目标。
 * @param {string} key 方法名。
 * @param {...unknown} args 参数。
 * @returns {any} 结果或 undefined。
 */
function safeCall (target, key, ...args) {
  if (target === null || target === undefined) return undefined
  try {
    const fn = target[key]
    if (typeof fn !== 'function') return undefined
    return fn.apply(target, args)
  } catch {
    return undefined
  }
}

/**
 * 无注入读服务。这是读服务的唯一入口：绝不用 `ctx.xxx` 属性访问。
 * @param {object} ctx 上下文。
 * @param {string} key 服务名。
 * @returns {any} 服务或 undefined。
 */
function readService (ctx, key) {
  const value = safeCall(ctx, 'get', key)
  return value === null ? undefined : value
}

/**
 * 配置兜底。
 * @param {object} raw 原始配置。
 * @returns {{ enabled: boolean, budgetChars: number, logLevel: string }} 配置。
 */
function normalizeConfig (raw) {
  const source = raw !== null && typeof raw === 'object' ? raw : {}
  return {
    enabled: source.enabled !== false,
    budgetChars: clampBudget(source.budgetChars, DEFAULT_BUDGET_CHARS),
    logLevel: typeof source.logLevel === 'string' ? source.logLevel : 'warn',
  }
}

/**
 * 从一段可能嵌套的 message content 里取出可读文本。
 * @param {object} message 消息。
 * @returns {string} 文本。
 */
function extractText (message) {
  if (message === null || message === undefined) return ''
  try {
    if (typeof message.text === 'string') return message.text
    if (typeof message.content === 'string') return message.content
    if (Array.isArray(message.content)) {
      return message.content
        .map(part => (typeof part === 'string' ? part : typeof part?.text === 'string' ? part.text : ''))
        .filter(text => text !== '')
        .join('\n')
    }
  } catch {
    // 读不出原文就当空。
  }
  return ''
}

/**
 * 从模型选择对象里读出 model 与 reasoningEffort。
 * @param {object | null | undefined} selection 选择。
 * @returns {{ model: string | null, effort: string | null }} 结果。
 */
function selectionToEnv (selection) {
  try {
    if (selection === null || selection === undefined || typeof selection !== 'object') return { model: null, effort: null }
    return {
      model: typeof selection.model === 'string' && selection.model !== '' ? selection.model : null,
      effort: typeof selection.reasoningEffort === 'string' && selection.reasoningEffort !== '' ? selection.reasoningEffort : null,
    }
  } catch {
    return { model: null, effort: null }
  }
}

/**
 * 会话工作目录。只读普通对象属性，读不到就当未知。
 * @param {object} agent 活着的 Agent。
 * @returns {string | null} 绝对路径。
 */
function readCwd (agent) {
  try {
    const candidates = [agent?.session?.cwd, agent?.session?.header?.cwd, agent?.cwd, agent?.meta?.cwd]
    for (const candidate of candidates) {
      if (typeof candidate === 'string' && candidate !== '') return candidate
    }
  } catch {
    // 未知。
  }
  return null
}

/**
 * 主会话还是后台小助手。判定不出来就按主会话算：宁可多带，不可少带。
 * @param {object} agent 活着的 Agent。
 * @returns {'main' | 'sub'} 身份。
 */
function detectActor (agent) {
  try {
    if (typeof agent?.parentSessionId === 'string' && agent.parentSessionId !== '') return 'sub'
    if (typeof agent?.session?.parentId === 'string' && agent.session.parentId !== '') return 'sub'
    if (agent?.isSubagent === true) return 'sub'
  } catch {
    // 主会话。
  }
  return 'main'
}

/**
 * 从 Agent 上读模型选择。
 *
 * 只碰普通属性：`agent.model` 是公开的 Model API，`agent.options` 是普通对象。
 * `agent.ctx` 是 Cordis Context —— 上次就是在这里抛的，永久禁止访问。
 *
 * @param {object} agent Agent。
 * @returns {{ model: string | null, effort: string | null }} 选择。
 */
function readSelectionSafe (agent) {
  try {
    const current = safeCall(agent?.model, 'current')
    const env = selectionToEnv(current)
    if (env.model !== null) return env
  } catch {
    // 继续兜底。
  }
  try {
    const env = selectionToEnv(agent?.options)
    if (env.model !== null) return env
  } catch {
    // 继续兜底。
  }
  return { model: null, effort: null }
}

/**
 * 激活插件。
 * @param {object} ctx Cordis 上下文。
 * @param {object} [rawConfig] 行配置。
 * @returns {void}
 */
export function apply (ctx, rawConfig = {}) {
  const config = normalizeConfig(rawConfig)
  const log = makeLogger(ctx, config)

  let dir = ''
  try {
    dir = ensureDataDir()
  } catch (error) {
    log.warn(`数据目录不可写：${error instanceof Error ? error.message : String(error)}`)
    dir = dataDir()
  }

  const store = createStore({
    file: stateFile(),
    defaults: { enabled: config.enabled, budgetChars: config.budgetChars },
  })
  const loaded = store.load()

  /**
   * 临时规矩：只活在这一次 DSH 运行里，不落盘、不进规矩库。
   * 用来应急（"这次先这样"），也是侧栏页区别于设置页的那件事。
   */
  const tempSkills = []

  /** 运行时事实：自检、设置页、侧栏页读的都是这一份。 */
  const runtime = {
    hasSystemPrompt: false,
    globalSectionRegistered: false,
    routeRegistered: false,
    routePath: ROUTE_PATH,
    resolution: null,
    lastAssembly: null,
    lastEnv: null,
    /** 手动固定的任务类型（本次运行内对所有会话生效，清空即恢复自动推断）。 */
    taskOverride: [],
    loadErrors: loaded.errors ?? [],
    attachedAgents: [],
    liveAgents: 0,
    catalog: { models: [], efforts: [], workspaces: [], presets: [], tools: [] },
  }

  /** agentId → 环境单元。 */
  const cells = new Map()
  /** agentId → 上次记统计的时间戳。 */
  const statsAt = new Map()

  /**
   * 构建一份当前生效的状态快照。
   * @returns {object} 状态。
   */
  function currentState () {
    const state = store.snapshot()
    state.settings.budgetChars = clampBudget(state.settings.budgetChars, config.budgetChars)
    if (config.enabled === false) state.settings.enabled = false
    return state
  }

  /**
   * 取（或建）一个会话的环境单元。
   * @param {object} agent 活着的 Agent。
   * @returns {object | null} 单元。
   */
  function cellOf (agent) {
    const id = typeof agent?.id === 'string' ? agent.id : ''
    if (id === '') return null
    let cell = cells.get(id)
    if (cell === undefined) {
      const selection = readSelectionSafe(agent)
      cell = {
        id,
        agent,
        model: selection.model,
        effort: selection.effort,
        cwd: readCwd(agent),
        preset: readPreset(agent),
        tasks: new Set(),
        text: '',
        actor: detectActor(agent),
      }
      cells.set(id, cell)
      runtime.attachedAgents = [...cells.keys()]
    } else if (cell.agent !== agent && agent !== null && agent !== undefined) {
      cell.agent = agent
    }
    return cell
  }

  /**
   * 取会话的 Agent 预设 id。走可选服务，读不到就未知。
   * @param {object} agent Agent。
   * @returns {string | null} 预设 id。
   */
  function readPreset (agent) {
    const service = readService(ctx, 'agentPresets')
    const preset = safeCall(service, 'presetForSession', agent?.session ?? agent)
    return typeof preset === 'string' && preset !== '' ? preset : null
  }

  /**
   * 从装配上下文里认出这一次是哪个会话，并顺带取用装配上下文自带的模型选择。
   *
   * 装配上下文现在扩展进了 `agent` 与 `modelSelection`（`assembleContextFor` 返回
   * `{ agent, scope: agent }`），所以完全不必去 Agent 的 ctx 上翻东西。
   *
   * @param {object} context 装配上下文。
   * @returns {object | null} 会话环境单元。
   */
  function cellFromAssemble (context) {
    const agent = context?.agent ?? context?.scope ?? null
    if (agent === null || typeof agent !== 'object') return null
    const cell = cellOf(agent)
    if (cell === null) return null
    runtime.resolution = context?.agent !== undefined ? 'assemble-agent' : 'assemble-scope'
    const env = selectionToEnv(context?.modelSelection)
    if (env.model !== null) {
      cell.model = env.model
      cell.effort = env.effort
    }
    return cell
  }

  /**
   * 把临时规矩包装成正常规矩的形状。
   * @returns {object[]} 规矩列表。
   */
  function tempAsSkills () {
    return tempSkills.map(item => ({
      id: item.id,
      name: item.name,
      content: item.content,
      enabled: true,
      mode: 'always',
      actor: 'any',
      order: -1,
      createdAt: item.createdAt,
      updatedAt: item.createdAt,
    }))
  }

  /**
   * 拼出一段提示文字。任何异常都被吃掉并返回空串。
   * @param {object | null} cell 会话单元；null 表示认不出会话，走兜底。
   * @returns {string} 提示文字。
   */
  function buildText (cell) {
    try {
      const state = currentState()
      if (state.settings.enabled === false) return ''
      const skills = [...tempAsSkills(), ...(Array.isArray(state.skills) ? state.skills : [])]

      if (cell === null) {
        // 兜底：只放无条件、面向所有人的规矩，不猜环境。
        const always = skills.filter(skill => skill.enabled !== false && skill.mode !== 'when' && skill.actor !== 'sub')
        const block = composeBlock(always, { budgetChars: state.settings.budgetChars })
        runtime.lastAssembly = {
          at: new Date().toISOString(),
          agentId: null,
          count: always.length - block.skipped.length,
          chars: [...block.text].length,
          model: null,
          preset: null,
          cwd: null,
          source: 'fallback',
        }
        runtime.lastEnv = null
        return block.text
      }

      const env = {
        model: cell.model,
        effort: cell.effort,
        cwd: cell.cwd,
        preset: cell.preset,
        // 手动固定的类型压过自动推断：用户说「这次算什么活」时，猜错就该让位。
        tasks: new Set([...cell.tasks, ...runtime.taskOverride]),
        actor: cell.actor,
        text: cell.text,
      }
      const resolved = resolveSkills(skills, env, { globalEnabled: true, budgetChars: state.settings.budgetChars })
      const block = composeBlock(resolved.included.map(entry => entry.skill), { budgetChars: state.settings.budgetChars })
      runtime.lastAssembly = {
        at: new Date().toISOString(),
        agentId: cell.id,
        count: resolved.included.length - block.skipped.length,
        chars: [...block.text].length,
        model: cell.model,
        preset: cell.preset,
        cwd: cell.cwd,
        source: runtime.resolution ?? 'agent',
      }
      runtime.lastEnv = {
        model: cell.model,
        effort: cell.effort,
        cwd: cell.cwd,
        preset: cell.preset,
        tasks: [...cell.tasks],
        actor: cell.actor,
        text: cell.text,
      }
      bumpStats(cell.id, resolved.included.map(entry => entry.skill.id))
      return block.text
    } catch (error) {
      log.warn(`拼装提示失败（已忽略这一段）：${error instanceof Error ? error.message : String(error)}`)
      return ''
    }
  }

  /**
   * 段落 text 的最外层闸门：连取会话的动作都在 try 里。
   * @param {object} context 装配上下文。
   * @returns {string} 提示文字。
   */
  function safeText (context) {
    try {
      let cell = null
      try {
        cell = cellFromAssemble(context)
      } catch {
        cell = null
      }
      return buildText(cell)
    } catch (error) {
      log.warn(`段落求值失败（已忽略）：${error instanceof Error ? error.message : String(error)}`)
      return ''
    }
  }

  /**
   * 记录命中统计。节流到五分钟一次，避免每一步都写盘。
   * @param {string} agentId 会话 id。
   * @param {string[]} ids 这一轮带上的规矩。
   * @returns {void}
   */
  function bumpStats (agentId, ids) {
    if (ids.length === 0) return
    const now = Date.now()
    const last = statsAt.get(agentId) ?? 0
    if (now - last < STATS_INTERVAL_MS) return
    statsAt.set(agentId, now)
    void store.bumpStats(ids)
  }

  // ── 1. 注册段落 ──────────────────────────────────────────────────
  const systemPrompt = readService(ctx, 'systemPrompt')
  const section = safeCall(systemPrompt, 'section', {
    name: SECTION_NAME,
    order: SECTION_ORDER,
    // 用户正文里可能出现 {{name}}：不关闭插值会把它们当成提示变量解析，
    // 轻则渲染错，重则整轮装配失败。
    interpolate: false,
    text: (context) => safeText(context),
  })
  if (typeof section === 'function') {
    runtime.hasSystemPrompt = true
    runtime.globalSectionRegistered = true
    safeCall(ctx, 'effect', () => section)
  } else {
    log.warn('systemPrompt 服务不可用：规矩无法进入提示（设置页仍可用）')
  }

  // ── 2. 观察会话事件 ──────────────────────────────────────────────
  const disposers = []
  const on = (event, handler) => {
    const dispose = safeCall(ctx, 'on', event, handler)
    if (typeof dispose === 'function') disposers.push(dispose)
  }

  on('agent/created', (payload) => {
    try {
      cellOf(payload?.agent)
      refreshLiveAgents()
    } catch (error) {
      log.warn(`新会话登记失败：${error instanceof Error ? error.message : String(error)}`)
    }
  })

  on('agent/disposed', (payload) => {
    try {
      const id = typeof payload?.agent?.id === 'string' ? payload.agent.id : ''
      if (id !== '') cells.delete(id)
      refreshLiveAgents()
    } catch {
      // 清理失败不影响其它会话。
    }
  })

  // pre-step 是 waterfall：无论发生什么都必须把 next 交还，
  // 否则整轮任务会被这一个旁观者截断。
  on('agent/pre-step', (payload, next) => {
    try {
      const cell = cellOf(payload?.agent)
      if (cell !== null) {
        const env = selectionToEnv(payload?.modelSelection)
        if (env.model !== null) {
          cell.model = env.model
          cell.effort = env.effort
        }
        const messages = Array.isArray(payload?.messages) ? payload.messages : []
        const lastUser = [...messages].reverse().find(message => message?.role === 'user')
        if (lastUser !== undefined) applyMessage(cell, extractText(lastUser))
      }
    } catch {
      // 采事实失败不影响这一轮，只是条件匹配会退回「环境未知」。
    }
    return typeof next === 'function' ? next() : undefined
  })

  on('agent/inbox/claimed', (payload) => {
    try {
      const cell = cellOf(payload?.agent)
      if (cell !== null) applyMessage(cell, extractText(payload?.message))
    } catch {
      // 纯观察。
    }
  })

  on('agent-preset/selected', () => refreshCatalog())

  safeCall(ctx, 'effect', () => () => {
    for (const dispose of disposers.splice(0)) {
      try {
        if (typeof dispose === 'function') dispose()
      } catch {
        // 逐个清理。
      }
    }
    cells.clear()
    runtime.attachedAgents = []
  })

  /**
   * 把一条用户消息变成这台会话的关键词与任务类型证据。
   * @param {object} cell 会话单元。
   * @param {string} text 消息原文。
   * @returns {void}
   */
  function applyMessage (cell, text) {
    if (text === '') return
    cell.text = text
    const inferred = inferTasks(text)
    cell.tasks = new Set([...inferred.tasks, ...tasksFromTools(availableTools(cell.agent))])
  }

  // ── 3. HTTP 路由：等 web 服务就绪再挂 ───────────────────────────
  const api = createApi({
    store,
    runtime: () => runtime,
    log,
    temp: {
      list: () => tempSkills.map(item => ({ ...item })),      add: (name, content) => {
        const record = {
          id: `tmp_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
          name,
          content,
          createdAt: new Date().toISOString(),
        }
        tempSkills.push(record)
        return { ...record }
      },
      remove: (id) => {
        const index = tempSkills.findIndex(item => item.id === id)
        if (index >= 0) tempSkills.splice(index, 1)
        return index >= 0
      },
      clear: () => {
        const count = tempSkills.length
        tempSkills.length = 0
        return count
      },
    },
    taskPin: {
      list: () => [...runtime.taskOverride],
      set: (list) => {
        runtime.taskOverride = Array.isArray(list) ? [...list] : []
        return [...runtime.taskOverride]
      },
    },
  })

  const attachRoute = () => {
    if (runtime.routeRegistered) return
    const route = registerRoutes(ctx, { api, log })
    runtime.routeRegistered = route.registered
    runtime.routePath = ROUTE_PATH
    if (route.registered) safeCall(ctx, 'effect', () => route.dispose)
    else log.warn(`设置页通道未注册：${route.reason ?? 'unknown'}`)
  }

  if (readService(ctx, 'webServer') !== undefined) attachRoute()
  else if (safeCall(ctx, 'inject', ['webServer'], () => attachRoute()) === undefined) {
    // ctx.inject 不存在时退化为「现在就试一次」：读不到服务会安全失败。
    if (!runtime.routeRegistered) attachRoute()
  }

  // ── 4. 环境清单 ────────────────────────────────────────────────
  refreshCatalog()
  refreshLiveAgents()

  /**
   * 读一个 Agent 能用的工具名（用于「任务类型」的第二路证据）。
   * @param {object} agent Agent。
   * @returns {string[]} 工具名。
   */
  function availableTools (agent) {
    try {
      const tools = agent?.tools
      if (tools === null || tools === undefined) return []
      const list = safeCall(tools, 'list')
      if (Array.isArray(list)) return list.map(item => (typeof item === 'string' ? item : String(item?.name ?? ''))).filter(Boolean)
      const names = safeCall(tools, 'names')
      if (Array.isArray(names)) return names.map(String)
    } catch {
      // 读不到就当没有。
    }
    return []
  }

  /**
   * 刷新活着的会话数。
   * @returns {void}
   */
  function refreshLiveAgents () {
    const registry = readService(ctx, 'agents')
    const list = safeCall(registry, 'list')
    if (Array.isArray(list)) {
      runtime.liveAgents = list.length
      runtime.attachedAgents = [...cells.keys()]
    }
  }

  /**
   * 刷新下拉框候选。全部来自宿主真实状态，读不到就少几个候选，不影响功能。
   * @returns {void}
   */
  function refreshCatalog () {
    const models = new Set()
    const efforts = new Set()
    const workspaces = new Set()
    const presets = new Set()

    const registry = readService(ctx, 'agents')
    const list = safeCall(registry, 'list')
    for (const agent of Array.isArray(list) ? list : []) {
      const selection = readSelectionSafe(agent)
      if (selection.model !== null) models.add(selection.model)
      if (selection.effort !== null) efforts.add(selection.effort)
      const cwd = readCwd(agent)
      if (cwd !== null) workspaces.add(cwd)
      const preset = readPreset(agent)
      if (preset !== null) presets.add(preset)
    }

    const defaultModel = readService(ctx, 'agentDefaultModel')
    const selection = selectionToEnv(safeCall(defaultModel, 'currentSelection'))
    if (selection.model !== null) models.add(selection.model)
    if (selection.effort !== null) efforts.add(selection.effort)

    const presetService = readService(ctx, 'agentPresets')
    const promise = safeCall(presetService, 'list')
    if (promise !== undefined && promise !== null && typeof promise.then === 'function') {
      promise.then(result => {
        const merged = new Set(runtime.catalog.presets ?? [])
        for (const preset of Array.isArray(result) ? result : []) {
          const id = typeof preset?.id === 'string' ? preset.id : (typeof preset?.name === 'string' ? preset.name : '')
          if (id !== '') merged.add(id)
        }
        runtime.catalog = { ...runtime.catalog, presets: [...merged].sort() }
      }).catch(() => {})
    }

    runtime.catalog = {
      models: [...models].sort(),
      efforts: [...efforts].sort(),
      workspaces: [...workspaces].sort(),
      presets: [...presets].sort(),
      tools: runtime.catalog.tools ?? [],
    }
  }
}

/**
 * 日志壳：拿得到宿主日志就用它，否则退回 console。
 * @param {object} ctx 上下文。
 * @param {{ logLevel: string }} config 配置。
 * @returns {{ warn: (message: string) => void, info: (message: string) => void }} 日志。
 */
function makeLogger (ctx, config) {
  const prefix = '[custom-skill] '
  const service = readService(ctx, 'logger')
  let named = service
  if (typeof service === 'function') {
    try {
      named = service('custom-skill')
    } catch {
      named = undefined
    }
  }
  return {
    warn: (message) => {
      try {
        if (typeof named?.warn === 'function') {
          named.warn(message)
          return
        }
      } catch {
        // 落到 console。
      }
      console.warn(prefix + message)
    },
    info: (message) => {
      if (config.logLevel === 'silent') return
      try {
        if (typeof named?.info === 'function') {
          named.info(message)
          return
        }
      } catch {
        // 落到 console。
      }
      if (config.logLevel === 'debug') console.info(prefix + message)
    },
  }
}
