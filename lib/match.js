/**
 * 匹配层：给定「当前这一轮的环境事实」，算出哪些规矩该带、哪些不该带、为什么。
 *
 * 纯函数，不依赖 ctx：单元测试覆盖的就是模型真正看到的那份判定逻辑。
 * 一条规矩的多个条件之间是「全部满足」（AND）；同一个条件里的多个值是「任一命中」（OR）。
 * 这个约定写在界面上，也写在这里，两边不许漂移。
 *
 * @module dsh-custom-skill/lib/match
 */
import { CONDITION_KEYS, isConditionEmpty, isScopeEmpty } from './model.js'

/**
 * @typedef {object} MatchEnv
 * @property {string | null} model 模型 id。
 * @property {string | null} effort 思考深度 id。
 * @property {string | null} cwd 会话工作目录。
 * @property {string | null} preset Agent 预设 id。
 * @property {Set<string>} tasks 这一轮被推断出的任务类型。
 * @property {'main' | 'sub'} actor 主会话还是后台小助手。
 * @property {string} text 这一轮用户说的话（用于关键词）。
 */

/** 条件键 → 展示用的中文名，用于「为什么没带上」的解释。 */
export const CONDITION_LABELS = Object.freeze({
  models: { zh: '模型', en: 'Model' },
  efforts: { zh: '思考深度', en: 'Reasoning effort' },
  workspaces: { zh: '工作区', en: 'Workspace' },
  presets: { zh: 'Agent 预设', en: 'Agent preset' },
  sessions: { zh: '会话', en: 'Session' },
  tasks: { zh: '任务类型', en: 'Task kind' },
  keywords: { zh: '关键词', en: 'Keywords' },
})

/**
 * 路径比较：统一分隔符与大小写（Windows 不区分大小写），并去掉尾部斜杠。
 * @param {string} value 路径。
 * @returns {string} 归一化路径。
 */
export function normPath (value) {
  return String(value ?? '')
    .replace(/\\/gu, '/')
    .replace(/\/+$/u, '')
    .toLowerCase()
}

/**
 * 一个值是「同一件事」的比较：大小写不敏感，路径按路径规则比较。
 * @param {string} a 左值。
 * @param {string} b 右值。
 * @returns {boolean} 是否相等。
 */
function sameValue (a, b) {
  const left = String(a ?? '').trim()
  const right = String(b ?? '').trim()
  if (left === '' || right === '') return false
  if (left.includes('/') || left.includes('\\') || right.includes('/') || right.includes('\\')) {
    return normPath(left) === normPath(right)
  }
  return left.toLowerCase() === right.toLowerCase()
}

/**
 * 判断单个条件是否命中。
 * @param {string} key 条件键。
 * @param {string[]} wanted 用户勾选的值（空数组表示不限）。
 * @param {MatchEnv} env 当前环境。
 * @returns {{ pass: boolean, reason?: string }} 命中结果与未命中原因。
 */
export function matchCondition (key, wanted, env) {
  if (wanted.length === 0) return { pass: true }
  if (key === 'keywords') {
    const haystack = String(env.text ?? '').toLowerCase()
    if (haystack === '') return { pass: false, reason: 'EMPTY_MESSAGE' }
    const hit = wanted.some(word => haystack.includes(String(word).toLowerCase()))
    return hit ? { pass: true } : { pass: false, reason: 'NO_KEYWORD' }
  }
  if (key === 'tasks') {
    const hit = wanted.some(id => env.tasks?.has(id) === true)
    return hit ? { pass: true } : { pass: false, reason: 'TASK_MISMATCH' }
  }
  // 模型：条目可以是「服务商/模型」精确写法，也可以只有模型名。
  // 后者是为了兼容老规矩——同一个模型换服务商时仍然命中。
  if (key === 'models') {
    const model = String(env.model ?? '').trim().toLowerCase()
    if (model === '') return { pass: false, reason: 'UNKNOWN_ENV' }
    const provider = String(env.provider ?? '').trim().toLowerCase()
    const hit = wanted.some(raw => {
      const value = String(raw ?? '').trim().toLowerCase()
      if (value === '') return false
      const slash = value.indexOf('/')
      if (slash > 0) return value.slice(0, slash) === provider && value.slice(slash + 1) === model
      return value === model
    })
    return hit ? { pass: true } : { pass: false, reason: 'VALUE_MISMATCH' }
  }
  if (key === 'sessions') {
    const id = String(env.sessionId ?? '').trim()
    if (id === '') return { pass: false, reason: 'UNKNOWN_ENV' }
    const hit = wanted.some(value => sameValue(value, id))
    return hit ? { pass: true } : { pass: false, reason: 'VALUE_MISMATCH' }
  }
  const actual = key === 'efforts'
    ? env.effort
    : key === 'workspaces'
      ? env.cwd
      : key === 'presets'
        ? env.preset
        : null
  if (actual === null || actual === undefined || actual === '') {
    // 环境事实缺失时按「不命中」处理：宁可少带一条细则，也不能在不知道是哪个工作区时
    // 把只给 A 项目写的规矩带到 B 项目去。
    return { pass: false, reason: 'UNKNOWN_ENV' }
  }
  const hit = wanted.some(value => sameValue(value, actual))
  return hit ? { pass: true } : { pass: false, reason: 'VALUE_MISMATCH' }
}

/**
 * 判定一条规矩在当前环境下的去留。
 * @param {object} skill 规矩。
 * @param {MatchEnv} env 环境事实。
 * @param {{ globalEnabled?: boolean }} [options] 全局开关。
 * @returns {{ included: boolean, reason: string, detail?: string }} 判定。
 */
export function matchSkill (skill, env, options = {}) {
  if (options.globalEnabled === false) return { included: false, reason: 'GLOBAL_OFF' }
  if (skill?.enabled === false) return { included: false, reason: 'DISABLED' }
  if (skill?.actor === 'main' && env.actor !== 'main') return { included: false, reason: 'ACTOR_MISMATCH', detail: 'main' }
  if (skill?.actor === 'sub' && env.actor !== 'sub') return { included: false, reason: 'ACTOR_MISMATCH', detail: 'sub' }
  if (skill?.mode !== 'when' || isScopeEmpty(skill?.scope)) return { included: true, reason: 'ALWAYS' }

  const scope = skill.scope ?? {}
  for (const key of CONDITION_KEYS) {
    const wanted = Array.isArray(scope[key]) ? scope[key] : []
    if (isConditionEmpty(scope, key)) continue
    const result = matchCondition(key, wanted, env)
    if (!result.pass) {
      return { included: false, reason: `CONDITION:${key}`, detail: result.reason }
    }
  }
  return { included: true, reason: 'MATCHED' }
}

/**
 * 一次性算出整份判定表。
 * @param {object[]} skills 规矩列表（已按界面顺序）。
 * @param {MatchEnv} env 环境事实。
 * @param {{ globalEnabled?: boolean, budgetChars?: number }} [options] 全局设置。
 * @returns {{ included: object[], excluded: object[], budget: { used: number, limit: number, overflow: string[], omitted: string[] } }} 判定结果。
 */
export function resolveSkills (skills, env, options = {}) {
  const included = []
  const excluded = []
  for (const skill of Array.isArray(skills) ? skills : []) {
    const verdict = matchSkill(skill, env, options)
    if (verdict.included) included.push({ skill, reason: verdict.reason })
    else excluded.push({ skill, reason: verdict.reason, detail: verdict.detail })
  }

  const limit = Number.isFinite(Number(options.budgetChars)) ? Number(options.budgetChars) : Number.POSITIVE_INFINITY
  let used = 0
  const kept = []
  const omitted = []
  for (const entry of included) {
    const cost = [...String(entry.skill.content ?? '')].length + String(entry.skill.name ?? '').length + 12
    if (used + cost > limit) {
      omitted.push(entry.skill.id)
      continue
    }
    used += cost
    kept.push(entry)
  }
  return {
    included: kept,
    excluded,
    budget: { used, limit, overflow: omitted, omitted },
  }
}

/**
 * 环境事实的默认值（用于自检和测算里「我不知道环境」的场合）。
 * @returns {MatchEnv} 空环境。
 */
export function emptyEnv () {
  return {
    model: null,
    provider: null,
    effort: null,
    cwd: null,
    preset: null,
    sessionId: null,
    tasks: new Set(),
    actor: 'main',
    text: '',
  }
}
