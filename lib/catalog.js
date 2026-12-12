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
import { asArray, safeAwait, safeCall } from './safe.js'

/** 模型条目的展示名：`服务商 · 模型名`。 */
const MODEL_SEPARATOR = ' · '

/** 历史会话标题的拉取上限：够用，又不会把宿主拖慢。 */
const TITLE_LOOKUP_CAP = 200

/**
 * 从会话记录上尽量读出标题（不同实现字段名可能不同，读不到就当没有）。
 * @param {unknown} record 会话记录。
 * @returns {{ id: string, title: string }} 结果。
 */
function readSessionRecord (record) {
  if (record === null || record === undefined || typeof record !== 'object') return { id: '', title: '' }
  const id = typeof record.id === 'string'
    ? record.id
    : (typeof record.sessionId === 'string' ? record.sessionId : '')
  const candidates = [record.title, record.name, record.header?.title, record.meta?.title]
  for (const candidate of candidates) {
    if (typeof candidate === 'string' && candidate !== '') return { id, title: candidate }
  }
  return { id, title: '' }
}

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

  // 历史会话的标题：官方入口是 sessionQuery.listSessions()（完整语料、最新在前）。
  // 给个上限与超时——标题不重要到值得把设置页拖住。
  const cached = deps.titleCache instanceof Map ? deps.titleCache : null
  if (cached !== null) {
    for (const [id, title] of cached) if (typeof title === 'string' && title !== '') titleOf.set(id, title)
  }
  if (typeof safeCall(deps.sessionQuery, 'listSessions') !== 'undefined') {
    const listing = await Promise.race([
      safeAwait(safeCall(deps.sessionQuery, 'listSessions')),
      new Promise(resolve => { setTimeout(() => resolve(undefined), 1500) }),
    ])
    let seen = 0
    for (const record of asArray(listing)) {
      if (seen >= TITLE_LOOKUP_CAP) break
      seen += 1
      const { id, title } = readSessionRecord(record)
      if (id === '' || title === '') continue
      titleOf.set(id, title)
      if (cached !== null) cached.set(id, title)
    }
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
      label: `${prefix}${head}${live ? '（当前）' : ''}`,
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
    },
  }
}
