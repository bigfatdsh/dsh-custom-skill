/**
 * 规矩的数据模型：形状、边界、规范化与校验。
 *
 * 这一层只做纯函数，不碰文件系统、不碰 ctx。宿主、HTTP 接口和单元测试都走同一份实现，
 * 所以「界面上能存进去的」与「模型侧读到的」永远是同一个形状。
 *
 * @module dsh-custom-skill/lib/model
 */

/** 规矩的生效方式。 */
export const MODES = /** @type {const} */ (['always', 'when'])

/** 规矩面向谁：任何会话 / 只对主会话 / 只对后台小助手。 */
export const ACTORS = /** @type {const} */ (['any', 'main', 'sub'])

/**
 * 「干什么活」的固定词表。
 * id 参与匹配与存储，中英标签只用于展示；新增只能往后加，不能改已有 id。
 */
export const TASK_KINDS = /** @type {const} */ ([
  { id: 'code', zh: '写代码 / 改代码', en: 'Code' },
  { id: 'docs', zh: '写文档 / Word', en: 'Documents' },
  { id: 'sheet', zh: '表格 / 数据', en: 'Spreadsheets' },
  { id: 'slides', zh: '演示文稿 / PPT', en: 'Slides' },
  { id: 'research', zh: '查资料 / 调研', en: 'Research' },
  { id: 'writing', zh: '写文字 / 文案 / 翻译', en: 'Writing' },
])

/** 条件字段 → 存储键。顺序即界面顺序。 */
export const CONDITION_KEYS = /** @type {const} */ ([
  'models',
  'efforts',
  'workspaces',
  'presets',
  'sessions',
  'tasks',
  'keywords',
])

/** 数值边界：全部集中在这里，界面与校验共用。 */
export const LIMITS = Object.freeze({
  maxName: 80,
  maxContent: 20000,
  maxSkills: 200,
  maxTags: 40,
  maxTagLength: 200,
  maxBudgetChars: 60000,
  minBudgetChars: 500,
  maxKeywordLength: 60,
})

/** 默认预算：八千字，约等于一次任务开场多读两三千 token，绝大多数场景够用且不拖慢。 */
export const DEFAULT_BUDGET_CHARS = 8000

/** ISO 时间。 */
function nowIso () {
  return new Date().toISOString()
}

/**
 * 生成稳定的短 id。前缀让日志一眼看出对象类型。
 * @param {string} prefix 前缀，如 `cs`。
 * @returns {string} 形如 `cs_1717171717_ab12cd`。
 */
export function newId (prefix = 'cs') {
  const rand = Math.random().toString(36).slice(2, 8)
  return `${prefix}_${Date.now().toString(36)}_${rand}`
}

/**
 * 空条件：每个键都是空数组，表示「不限」。
 * @returns {{models: string[], efforts: string[], workspaces: string[], presets: string[], tasks: string[], keywords: string[]}}
 */
export function emptyScope () {
  return { models: [], efforts: [], workspaces: [], presets: [], sessions: [], tasks: [], keywords: [] }
}

/**
 * 去掉控制字符、统一换行、修剪行尾空白。
 * 保留行首缩进：用户可能故意用缩进组织正文。
 * @param {unknown} value 原始文本。
 * @returns {string} 规范化文本。
 */
export function normalizeText (value) {
  if (typeof value !== 'string') return ''
  const cleaned = value
    .replace(/\r\n?/g, '\n')
    // eslint-disable-next-line no-control-regex -- 只保留换行与制表符
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .split('\n')
    .map(line => line.replace(/[ \t]+$/u, ''))
    .join('\n')
    .replace(/\n{4,}/g, '\n\n\n')
  // 只去掉首尾的空行，不动行首缩进：用户可能是故意用缩进组织正文的。
  const lines = cleaned.split('\n')
  while (lines.length > 0 && lines[0].trim() === '') lines.shift()
  while (lines.length > 0 && lines[lines.length - 1].trim() === '') lines.pop()
  return lines.join('\n')
}

/**
 * 规范化标签数组：去空白、去重（大小写不敏感）、限长限量。
 * @param {unknown} value 原始数组。
 * @param {number} [maxLength] 单个标签最大长度。
 * @returns {string[]} 规范化数组。
 */
export function normalizeTags (value, maxLength = LIMITS.maxTagLength) {
  if (!Array.isArray(value)) return []
  const seen = new Set()
  const out = []
  for (const item of value) {
    if (typeof item !== 'string') continue
    const text = item.replace(/\s+/gu, ' ').trim().slice(0, maxLength)
    if (text === '') continue
    const key = text.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    out.push(text)
    if (out.length >= LIMITS.maxTags) break
  }
  return out
}

/**
 * 规范化条件。
 * @param {unknown} value 原始条件对象。
 * @returns {{models: string[], efforts: string[], workspaces: string[], presets: string[], tasks: string[], keywords: string[]}}
 */
export function normalizeScope (value) {
  const source = value !== null && typeof value === 'object' && !Array.isArray(value) ? value : {}
  /** @type {Record<string, string[]>} */
  const scope = emptyScope()
  for (const key of CONDITION_KEYS) {
    const max = key === 'keywords' ? LIMITS.maxKeywordLength : LIMITS.maxTagLength
    scope[key] = normalizeTags(source[key], max)
  }
  // 任务类型只接受词表内的 id：写错的值不会静默变成「永不命中」的幽灵条件。
  const known = new Set(TASK_KINDS.map(kind => kind.id))
  scope.tasks = scope.tasks.filter(id => known.has(id))
  return scope
}

/**
 * 一个条件是否为空（即「不限」）。
 * @param {Record<string, string[]>} scope 条件对象。
 * @param {string} key 条件键。
 * @returns {boolean} 空为 true。
 */
export function isConditionEmpty (scope, key) {
  return !Array.isArray(scope?.[key]) || scope[key].length === 0
}

/**
 * 整条规矩是否带任何条件。
 * @param {Record<string, string[]>} scope 条件对象。
 * @returns {boolean} 没有任何条件时为 true。
 */
export function isScopeEmpty (scope) {
  return CONDITION_KEYS.every(key => isConditionEmpty(scope, key))
}

/**
 * 规范化单条规矩。
 *
 * 永远不抛异常：坏输入被修正到边界内，同时把「修正了什么」记进 warnings，
 * 让界面能如实告诉用户，而不是悄悄吞掉。
 *
 * @param {unknown} input 原始对象。
 * @param {{ fallbackId?: string, now?: string, fallbackOrder?: number }} [options] 可选参数。
 * @returns {{ ok: boolean, value: object | null, errors: string[], warnings: string[] }}
 */
export function normalizeSkill (input, options = {}) {
  const errors = []
  const warnings = []
  const source = input !== null && typeof input === 'object' && !Array.isArray(input) ? input : {}

  const name = normalizeText(source.name).replace(/\s*\n\s*/gu, ' ').trim().slice(0, LIMITS.maxName)
  if (name === '') errors.push('EMPTY_NAME')

  let content = normalizeText(source.content)
  if (content === '') errors.push('EMPTY_CONTENT')
  if (content.length > LIMITS.maxContent) {
    content = content.slice(0, LIMITS.maxContent)
    warnings.push('CONTENT_TRUNCATED')
  }

  const id = typeof source.id === 'string' && /^cs_[A-Za-z0-9_-]{3,80}$/.test(source.id)
    ? source.id
    : (options.fallbackId ?? newId('cs'))
  if (id !== source.id && source.id !== undefined) warnings.push('ID_REPLACED')

  const mode = MODES.includes(source.mode) ? source.mode : 'always'
  if (source.mode !== undefined && !MODES.includes(source.mode)) warnings.push('MODE_RESET')

  const actor = ACTORS.includes(source.actor) ? source.actor : 'any'
  if (source.actor !== undefined && !ACTORS.includes(source.actor)) warnings.push('ACTOR_RESET')

  const scope = normalizeScope(source.scope)
  // 存成 when 但一个条件都没设，等于「永远不生效」——这是最容易让人以为插件坏了的状态，
  // 直接退回 always，并在 warnings 里说明。
  let effectiveMode = mode
  if (mode === 'when' && isScopeEmpty(scope) && actor === 'any') {
    effectiveMode = 'always'
    warnings.push('MODE_WITHOUT_SCOPE')
  }

  const now = options.now ?? nowIso()
  const createdAt = typeof source.createdAt === 'string' && !Number.isNaN(Date.parse(source.createdAt))
    ? source.createdAt
    : now

  const order = Number.isFinite(Number(source.order)) ? Math.round(Number(source.order)) : (options.fallbackOrder ?? 0)

  if (errors.length > 0) {
    return { ok: false, value: null, errors, warnings }
  }
  return {
    ok: true,
    errors,
    warnings,
    value: {
      id,
      name,
      content,
      enabled: source.enabled !== false,
      mode: effectiveMode,
      actor,
      scope,
      order,
      createdAt,
      updatedAt: now,
    },
  }
}

/**
 * 估算一段文本在提示里占的规模。用字符数而不是 token，是因为准确值依赖具体模型，
 * 而用户能直观感知的是「多少字」。
 * @param {string} text 文本。
 * @returns {number} 字符数（不含首尾空白）。
 */
export function charCount (text) {
  return typeof text === 'string' ? [...text.trim()].length : 0
}

/**
 * 空状态。
 * @param {{ budgetChars?: number, enabled?: boolean }} [settings] 初始设置。
 * @returns {object} 空状态。
 */
export function blankState (settings = {}) {
  return {
    version: 1,
    revision: 0,
    updatedAt: null,
    settings: {
      enabled: settings.enabled !== false,
      budgetChars: clampBudget(settings.budgetChars),
    },
    skills: [],
    stats: {},
  }
}

/**
 * 预算夹取。
 * @param {unknown} value 原始值。
 * @param {number} [fallback] 缺省值。
 * @returns {number} 合法预算。
 */
export function clampBudget (value, fallback = DEFAULT_BUDGET_CHARS) {
  const numeric = Number(value)
  if (!Number.isFinite(numeric)) return fallback
  return Math.max(LIMITS.minBudgetChars, Math.min(LIMITS.maxBudgetChars, Math.round(numeric)))
}

/**
 * 规范化整份状态。
 *
 * 坏条目被丢弃并记入 errors（形如 `skills[3]:EMPTY_NAME`），其余条目照常保留：
 * 一条坏规矩不能把用户另外二十条好规矩一起带死。
 *
 * @param {unknown} input 原始状态。
 * @param {{ settings?: object }} [options] 缺省设置。
 * @returns {{ ok: boolean, state: object, errors: string[], warnings: string[] }}
 */
export function normalizeState (input, options = {}) {
  const errors = []
  const warnings = []
  const source = input !== null && typeof input === 'object' && !Array.isArray(input) ? input : {}
  const base = blankState({ ...(options.settings ?? {}), ...(source.settings ?? {}) })

  base.settings.enabled = source.settings?.enabled !== false
  base.settings.budgetChars = clampBudget(source.settings?.budgetChars, base.settings.budgetChars)

  const rawSkills = Array.isArray(source.skills) ? source.skills : []
  const seenIds = new Set()
  const seenNames = new Set()
  const skills = []
  for (let index = 0; index < rawSkills.length; index += 1) {
    if (skills.length >= LIMITS.maxSkills) {
      errors.push(`skills:TOO_MANY (最多 ${LIMITS.maxSkills} 条)`)
      break
    }
    const result = normalizeSkill(rawSkills[index], { fallbackOrder: index, now: source.updatedAt ?? undefined })
    if (!result.ok) {
      errors.push(`skills[${index}]:${result.errors.join('+')}`)
      continue
    }
    const skill = result.value
    if (seenIds.has(skill.id)) {
      skill.id = newId('cs')
      warnings.push(`skills[${index}]:ID_DUPLICATE`)
    }
    seenIds.add(skill.id)
    const nameKey = skill.name.toLowerCase()
    if (seenNames.has(nameKey)) warnings.push(`skills[${index}]:NAME_DUPLICATE`)
    seenNames.add(nameKey)
    // 顺序按「收下的第几条」算，不按原始下标：跳过坏条目后不允许出现空洞，
    // 否则界面上的次序与提示里的编号会不一致。
    skill.order = skills.length
    skills.push(skill)
  }
  base.skills = skills

  const stats = source.stats !== null && typeof source.stats === 'object' && !Array.isArray(source.stats) ? source.stats : {}
  /** @type {Record<string, { uses: number, lastUsedAt: string | null }>} */
  const normalizedStats = {}
  for (const skill of skills) {
    const entry = stats[skill.id]
    normalizedStats[skill.id] = {
      uses: Number.isFinite(Number(entry?.uses)) ? Math.max(0, Math.round(Number(entry.uses))) : 0,
      lastUsedAt: typeof entry?.lastUsedAt === 'string' && !Number.isNaN(Date.parse(entry.lastUsedAt)) ? entry.lastUsedAt : null,
    }
  }
  base.stats = normalizedStats
  base.revision = Number.isFinite(Number(source.revision)) ? Math.max(0, Math.round(Number(source.revision))) : 0
  base.updatedAt = typeof source.updatedAt === 'string' && !Number.isNaN(Date.parse(source.updatedAt)) ? source.updatedAt : null

  return { ok: errors.length === 0, state: base, errors, warnings }
}

/**
 * 把任务类型 id 翻成当前语言的标签。
 * @param {string} id 任务类型 id。
 * @param {'zh' | 'en'} locale 语言。
 * @returns {string} 标签。
 */
export function taskLabel (id, locale = 'zh') {
  const kind = TASK_KINDS.find(item => item.id === id)
  if (kind === undefined) return id
  return locale === 'en' ? kind.en : kind.zh
}
