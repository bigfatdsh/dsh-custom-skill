/**
 * 候选目录：把「DSH 里到底有哪些模型 / 思考深度 / 工作区 / 预设 / 会话」问出来。
 *
 * 上一版的病根就在这里：候选只从「此刻活着的会话正在用什么」里凑，
 * 于是设置页里永远只看得见当前那一个模型。正确做法是跟 DSH 自己的
 * 模型选择器同源——也就是宿主 llm 服务：
 *
 *   llm.listProviders()            → [{ id, name }]
 *   llm.listConfigurableProviders()→ [{ provider, displayName }]   （实时路由为空时回落）
 *   await llm.listModels(provider) → [{ id, name, ... }]
 *
 * 单个服务商列不出来只让它自己空着，绝不拖垮整张清单。
 *
 * @module dsh-custom-skill/lib/catalog
 */
import { asArray, safeAwait, safeCall, safeGet } from './safe.js'

/** 模型条目的展示名：`服务商 · 模型名`。 */
const MODEL_SEPARATOR = ' · '

/** 历史会话标题的拉取上限：够用，又不会把宿主拖慢。 */
const TITLE_LOOKUP_CAP = 200
/**
 * 把一条模型映射成条目。
 * @param {string} provider 服务商 id。
 * @param {{ id?: unknown, name?: unknown }} raw 原始模型。
 * @returns {{ id: string, provider: string, model: string, label: string } | null} 条目。
 */
function toModelEntry (provider, raw) {
  const model = typeof raw === 'string' ? raw : String(raw?.id ?? '')
  if (model === '') return null
  const name = typeof raw === 'object' && raw !== null && typeof raw.name === 'string' && raw.name !== '' ? raw.name : model
  const pid = String(provider ?? '')
  return {
    // id 里带上服务商，条件才分得清「同名模型来自不同服务商」。
    id: pid === '' ? model : `${pid}/${model}`,
    provider: pid,
    model,
    label: pid === '' ? name : `${pid}${MODEL_SEPARATOR}${name}`,
  }
}

/**
 * 给没有标题的会话补标题。
 *
 * 标题在会话日志里，必须由 SessionTitleService 折叠出来，而它只吃 **Session 对象**；
 * 所以只能借 `sessionQuery.inspectSession()` 拿一次会话（不 attach、不 resume）。
 * 这是重活：限条数、限并发、限总时长，结果进缓存，下次再补剩下的。
 * 绝不能在插件激活时调用。
 *
 * @param {object} deps 服务袋。
 * @param {object[]} sessions 会话候选（就地补 title 与 label）。
 * @returns {Promise<void>} 完成。
 */
async function enrichSessionTitles (deps, sessions) {
  const query = deps.sessionQuery
  const titleService = deps.sessionTitle
  // 存在性检查只读属性，不能调用方法（调用会白白跑一次，还可能带副作用）。
  if (typeof safeGet(query, 'inspectSession') !== 'function') return
  if (typeof safeGet(titleService, 'get') !== 'function') return
  const missing = sessions.filter(item => item.title === '').slice(0, TITLE_LOOKUP_CAP)
  if (missing.length === 0) return
  const cache = deps.titleCache instanceof Map ? deps.titleCache : null
  const budget = Number.isFinite(deps.titleBudgetMs) ? Number(deps.titleBudgetMs) : 1800
  const perCall = Number.isFinite(deps.titleCallTimeoutMs) ? Number(deps.titleCallTimeoutMs) : 700
  const startedAt = Date.now()
  let cursor = 0
  const worker = async () => {
    while (cursor < missing.length && Date.now() - startedAt < budget) {
      const item = missing[cursor]
      cursor += 1
      const value = await Promise.race([
        safeAwait(safeCall(query, 'inspectSession', item.id, (session) => {
          const snapshot = safeCall(titleService, 'get', session)
          return typeof snapshot === 'string' ? snapshot : (typeof snapshot?.title === 'string' ? snapshot.title : '')
        })),
        new Promise(resolve => { setTimeout(() => resolve(undefined), perCall) }),
      ])
      if (typeof value !== 'string' || value === '') continue
      item.title = value
      item.label = `${item.group === '' ? '' : `${item.group}${MODEL_SEPARATOR}`}${value}`
      if (cache !== null) cache.set(item.id, value)
    }
  }
  await Promise.all([worker(), worker(), worker()])
}

/**
 * 构建整套候选目录。
 *
 * @param {{
 *   llm?: object,
 *   workspaceRegistry?: object,
 *   agentPresets?: object,
 *   agents?: object,
 *   agentDefaultModel?: object,
 *   sessionTitle?: object,
 *   now?: () => string,
 * }} deps 服务袋（都是可选，缺了就少几项）。
 * @returns {Promise<object>} 目录。
 */
export async function buildCatalog (deps = {}) {
  const models = []
  const seen = new Set()

  const pushModel = (entry) => {
    if (entry === null) return
    const key = `${entry.provider}::${entry.model}`
    if (seen.has(key)) return
    seen.add(key)
    models.push(entry)
  }

  // 1. 服务商 → 模型
  const llm = deps.llm
  let providers = asArray(safeCall(llm, 'listProviders'))
    .map(item => ({ id: String(item?.id ?? ''), name: String(item?.name ?? '') }))
    .filter(item => item.id !== '')
  if (providers.length === 0) {
    providers = asArray(safeCall(llm, 'listConfigurableProviders'))
      .map(item => ({ id: String(item?.provider ?? ''), name: String(item?.displayName ?? '') }))
      .filter(item => item.id !== '')
  }

  for (const provider of providers) {
    const list = await safeAwait(safeCall(llm, 'listModels', provider.id))
    for (const raw of asArray(list)) {
      pushModel(toModelEntry(provider.id, raw))
    }
  }

  // 2. 会话里实际用过的模型：目录为空的兜底，也是「你正在用的」那几项
  const liveAgents = asArray(safeCall(deps.agents, 'list'))
  for (const agent of liveAgents) {
    const selection = agent?.modelSelection ?? agent?.options ?? null
    if (selection !== null && typeof selection === 'object' && typeof selection.model === 'string' && selection.model !== '') {
      pushModel(toModelEntry(String(selection.provider ?? ''), { id: selection.model }))
    }
  }
  const fallback = safeCall(deps.agentDefaultModel, 'currentSelection')
  if (fallback !== null && typeof fallback === 'object' && typeof fallback.model === 'string' && fallback.model !== '') {
    pushModel(toModelEntry(String(fallback.provider ?? ''), { id: fallback.model }))
  }

  // 3. 工作区：问注册表，而不是问「谁正在用」
  const workspaceList = asArray(safeCall(deps.workspaceRegistry, 'list'))
  const workspaces = workspaceList.map(item => {
    const path = String(item?.path ?? '')
    const title = String(item?.title ?? '')
    return { id: path, path, title, label: title === '' ? path : `${title}${MODEL_SEPARATOR}${path}` }
  }).filter(item => item.id !== '')

  // 4. Agent 预设
  const presets = asArray(await safeAwait(safeCall(deps.agentPresets, 'list'))).map(item => {
    const id = typeof item?.id === 'string' ? item.id : String(item?.name ?? '')
    return { id, label: typeof item?.name === 'string' && item.name !== '' ? item.name : id }
  }).filter(item => item.id !== '')

  // 5. 会话：**全部**会话（活着的 + 工作区登记过的历史会话），标题能取到就取。
  //
  // 上一版只取活着的 Agent，所以列表里永远只有当前这一个；而且标签直接用了会话 id。
  // 标题只有活着的会话拿得到（SessionTitleService.get 吃 Session 对象），
  // 其余会话退回「工作区名 · 短id」，绝不把整串 id 摆到界面上。
  const titleOf = new Map()
  for (const agent of liveAgents) {
    const id = String(agent?.id ?? '')
    if (id === '') continue
    const snapshot = safeCall(deps.sessionTitle, 'get', agent?.session)
    const title = typeof snapshot === 'string'
      ? snapshot
      : (typeof snapshot?.title === 'string' ? snapshot.title : '')
    if (title !== '') titleOf.set(id, title)
  }

  // 历史会话的标题：只吃缓存。
  //
  // 标题不是「会话记录」的一部分，而是会话日志里的一个事件，得由 SessionTitleService
  // 折叠出来，而它只接受 Session 对象。所以真正的补标题动作放在 enrichSessionTitles()
  // 里，只在**打开设置页/面板页**时按预算跑，并且结果进缓存——
  // 绝不能放在插件激活路径上（上一版就是死在「启动期干重活」）。
  const titleCache = deps.titleCache instanceof Map ? deps.titleCache : null
  if (titleCache !== null) {
    for (const [id, title] of titleCache) if (typeof title === 'string' && title !== '') titleOf.set(id, title)
  }
  const sessions = []
  const sessionSeen = new Set()
  /**
   * 追加一个会话候选。
   * @param {string} id 会话 id。
   * @param {string} group 所属工作区标题。
   * @param {boolean} live 是否正在运行。
   * @returns {void}
   */
  const pushSession = (id, group, live) => {
    const sid = String(id ?? '')
    if (sid === '' || sessionSeen.has(sid)) return
    sessionSeen.add(sid)
    const title = titleOf.get(sid) ?? ''
    // 没有标题时用「未命名会话 · 尾4位」而不是整串 id：界面上不该出现一坨代码。
    const head = title === '' ? `未命名会话 · ${sid.slice(-4)}` : title
    const prefix = group === '' ? '' : `${group}${MODEL_SEPARATOR}`
    sessions.push({
      id: sid,
      live,
      title,
      group,
      label: `${prefix}${head}${live ? '（进行中）' : ''}`,
    })
  }
  for (const agent of liveAgents) pushSession(String(agent?.id ?? ''), '', true)
  for (const workspace of workspaceList) {
    const groupTitle = String(workspace?.title ?? '')
    for (const id of asArray(workspace?.sessionIds)) pushSession(String(id), groupTitle, sessionSeen.has(String(id)))
  }
  // 活着的排最前，其余按工作区分组。
  sessions.sort((left, right) => {
    if (left.live !== right.live) return left.live ? -1 : 1
    return String(left.group).localeCompare(String(right.group), 'zh')
  })

  // 补标题：只在调用方明确要求时做（打开设置页/面板页），有上限、有预算、并发受限。
  if (deps.enrichTitles === true) await enrichSessionTitles(deps, sessions)

  return {
    at: (deps.now ?? (() => new Date().toISOString()))(),
    models,
    workspaces,
    presets,
    sessions,
    sources: {
      providers: providers.length,
      llm: llm !== undefined,
      workspaces: workspaces.length,
      sessions: sessions.length,
      enrich: deps.enrichTitles === true,
    },
  }
}
