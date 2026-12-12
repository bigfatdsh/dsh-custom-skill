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
 * 从模型对象上抠出思考深度候选。
 * @param {unknown} raw 原始模型。
 * @param {Set<string>} sink 收集器。
 * @returns {void}
 */
function collectEfforts (raw, sink) {
  if (raw === null || raw === undefined || typeof raw !== 'object') return
  for (const key of ['reasoningEfforts', 'efforts', 'reasoning_efforts']) {
    const list = raw[key]
    if (!Array.isArray(list)) continue
    for (const item of list) {
      const id = typeof item === 'string' ? item : String(item?.id ?? '')
      if (id !== '') sink.add(id)
    }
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
 *   now?: () => string,
 * }} deps 服务袋（都是可选，缺了就少几项）。
 * @returns {Promise<object>} 目录。
 */
export async function buildCatalog (deps = {}) {
  const models = []
  const efforts = new Set()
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
      collectEfforts(raw, efforts)
    }
  }

  // 2. 会话里实际出现过的模型与思考深度：目录为空的兜底，也是「你正在用的」那几项
  const liveAgents = asArray(safeCall(deps.agents, 'list'))
  for (const agent of liveAgents) {
    const selection = agent?.modelSelection ?? agent?.options ?? null
    if (selection !== null && typeof selection === 'object' && typeof selection.model === 'string' && selection.model !== '') {
      pushModel(toModelEntry(String(selection.provider ?? ''), { id: selection.model }))
      if (typeof selection.reasoningEffort === 'string' && selection.reasoningEffort !== '') efforts.add(selection.reasoningEffort)
    }
  }
  const fallback = safeCall(deps.agentDefaultModel, 'currentSelection')
  if (fallback !== null && typeof fallback === 'object' && typeof fallback.model === 'string' && fallback.model !== '') {
    pushModel(toModelEntry(String(fallback.provider ?? ''), { id: fallback.model }))
    if (typeof fallback.reasoningEffort === 'string' && fallback.reasoningEffort !== '') efforts.add(fallback.reasoningEffort)
  }

  // 3. 工作区：问注册表，而不是问「谁正在用」
  const workspaces = asArray(safeCall(deps.workspaceRegistry, 'list')).map(item => {
    const path = String(item?.path ?? '')
    const title = String(item?.title ?? '')
    return { id: path, path, title, label: title === '' ? path : `${title}${MODEL_SEPARATOR}${path}` }
  }).filter(item => item.id !== '')

  // 4. Agent 预设
  const presets = asArray(await safeAwait(safeCall(deps.agentPresets, 'list'))).map(item => {
    const id = typeof item?.id === 'string' ? item.id : String(item?.name ?? '')
    return { id, label: typeof item?.name === 'string' && item.name !== '' ? item.name : id }
  }).filter(item => item.id !== '')

  // 5. 会话：真实存在的会话 id（活着的 + 工作区登记过的），用来做「只对某个会话生效」
  const sessions = []
  const sessionSeen = new Set()
  for (const agent of liveAgents) {
    const id = String(agent?.id ?? '')
    if (id === '' || sessionSeen.has(id)) continue
    sessionSeen.add(id)
    const cwd = String(agent?.session?.cwd ?? '')
    sessions.push({ id, live: true, label: cwd === '' ? id : `${id.slice(0, 18)}… · ${cwd}` })
  }

  return {
    at: (deps.now ?? (() => new Date().toISOString()))(),
    models,
    efforts: [...efforts].sort().map(id => ({ id, label: id })),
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
