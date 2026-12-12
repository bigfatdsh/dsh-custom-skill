/**
 * 存储层：一份 JSON、原子写入、串行化、带修订号。
 *
 * 关键取舍：
 *   - 原子写（临时文件 + rename）：写到一半断电不会把用户二十条规矩变成半截 JSON。
 *   - 坏文件不丢弃：解析失败时改名备份再起空库，并把这个事实报到界面上。
 *   - 修订号（revision）：界面提交时带上它，宿主发现版本落后就拒绝并让界面重载，
 *     避免两个标签页各改一半互相覆盖。
 *   - 写入串行：HTTP 请求是并发的，读改写交错会丢数据。
 *
 * @module dsh-custom-skill/lib/store
 */
import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'

import { ensureDataDir } from './paths.js'
import { blankState, clampBudget, normalizeState } from './model.js'

/**
 * 读取文件；不存在时返回 null。
 * @param {string} file 文件路径。
 * @returns {string | null} 内容。
 */
function readIfExists (file) {
  if (!existsSync(file)) return null
  return readFileSync(file, 'utf8')
}

/**
 * 建立存储。
 * @param {{ file: string, defaults?: { budgetChars?: number, enabled?: boolean }, now?: () => string }} options 选项。
 * @returns {object} 存储句柄。
 */
export function createStore (options) {
  const file = options.file
  const defaults = options.defaults ?? {}
  const now = options.now ?? (() => new Date().toISOString())

  /**
   * 历史版本单独存一个文件。
   *
   * 刻意不放进 skills.json：主库的结构是用户的规矩本体，版本历史只是旁路数据，
   * 混进去以后主库一旦解析失败就等于连历史一起坏。分开存，坏掉也只丢历史。
   */
  const historyFile = `${file.replace(/\.json$/u, '')}.history.json`
  const HISTORY_LIMIT = 5
  /** @type {Record<string, object[]>} skillId → 版本列表（最新在前） */
  let history = {}

  /** @type {object} */
  let state = blankState({ ...defaults, revision: 0 })
  /** @type {string[]} */
  let loadErrors = []
  let loaded = false
  /** @type {Promise<void>} */
  let queue = Promise.resolve()

  /**
   * 读历史文件。坏掉就当没有：历史是旁路数据，不值得让插件起不来。
   * @returns {Record<string, object[]>} 历史。
   */
  function loadHistory () {
    try {
      if (!existsSync(historyFile)) return {}
      const parsed = JSON.parse(readFileSync(historyFile, 'utf8'))
      if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) return {}
      /** @type {Record<string, object[]>} */
      const out = {}
      for (const [id, list] of Object.entries(parsed)) {
        if (!Array.isArray(list)) continue
        out[id] = list
          .filter(item => item !== null && typeof item === 'object' && typeof item.content === 'string')
          .slice(0, HISTORY_LIMIT)
      }
      return out
    } catch {
      return {}
    }
  }

  /**
   * 写历史文件。原子替换，失败静默（历史写不进去不该影响保存）。
   * @returns {void}
   */
  function persistHistory () {
    try {
      ensureDataDir()
      const tmp = `${historyFile}.tmp-${process.pid}`
      writeFileSync(tmp, `${JSON.stringify(history, null, 2)}\n`, 'utf8')
      renameSync(tmp, historyFile)
    } catch {
      // 旁路数据，忽略。
    }
  }

  /**
   * 对比新旧状态，把被改掉的那一版记进历史。
   * @param {object} previous 旧状态。
   * @param {object} next 新状态。
   * @returns {void}
   */
  function captureHistory (previous, next) {
    const before = new Map((previous.skills ?? []).map(skill => [skill.id, skill]))
    const alive = new Set()
    for (const skill of next.skills ?? []) {
      alive.add(skill.id)
      const old = before.get(skill.id)
      if (old === undefined) continue
      const oldScope = JSON.stringify(old.scope ?? {})
      const newScope = JSON.stringify(skill.scope ?? {})
      if (old.name === skill.name && old.content === skill.content && old.mode === skill.mode && old.actor === skill.actor && oldScope === newScope) continue
      const list = history[skill.id] ?? []
      const head = list[0]
      // 连续保存同样的内容不重复记：撤销一次后回到原样，历史里不该出现两条一样的。
      if (head !== undefined && head.content === old.content && head.name === old.name && JSON.stringify(head.scope ?? {}) === oldScope) continue
      list.unshift({
        name: old.name,
        content: old.content,
        mode: old.mode,
        actor: old.actor,
        scope: structuredClone(old.scope ?? {}),
        savedAt: now(),
      })
      history[skill.id] = list.slice(0, HISTORY_LIMIT)
    }
    for (const id of Object.keys(history)) {
      if (!alive.has(id)) delete history[id]
    }
  }

  /**
   * 从磁盘装载。失败一律降级为「空库 + 错误清单」，绝不抛。
   * @returns {{ state: object, errors: string[], recovered: boolean }} 装载结果。
   */
  function load () {
    loadErrors = []
    history = loadHistory()
    let raw = null
    try {
      raw = readIfExists(file)
    } catch (error) {
      loadErrors.push(`READ_FAILED:${error instanceof Error ? error.message : String(error)}`)
      state = blankState(defaults)
      loaded = true
      return { state, errors: loadErrors, recovered: false }
    }
    if (raw === null || raw.trim() === '') {
      state = blankState(defaults)
      loaded = true
      return { state, errors: loadErrors, recovered: false }
    }
    let parsed
    try {
      parsed = JSON.parse(raw)
    } catch {
      // 坏文件先留证据再起空库：用户手改坏了也能自己捞回来。
      const backup = `${file}.corrupt-${Date.now()}.json`
      try {
        renameSync(file, backup)
        loadErrors.push(`CORRUPT_FILE_BACKED_UP:${backup}`)
      } catch {
        loadErrors.push('CORRUPT_FILE')
      }
      state = blankState(defaults)
      loaded = true
      return { state, errors: loadErrors, recovered: true }
    }
    // 已下线的条件「思考深度」：先记下来再让规范化把它丢掉，
    // 这样自检能提醒「这几条的范围变宽了」，而不是悄悄改变行为。
    const legacy = {
      efforts: Array.isArray(parsed?.skills)
        ? parsed.skills
          .filter(item => Array.isArray(item?.scope?.efforts) && item.scope.efforts.length > 0)
          .map(item => String(item?.name ?? ''))
        : [],
    }
    const result = normalizeState(parsed, { settings: defaults })
    state = { ...result.state, settings: { ...result.state.settings } }
    loadErrors = result.errors
    loaded = true
    return { state, errors: loadErrors, recovered: false, legacy }
  }

  /**
   * 落盘。原子替换，写入失败抛出（调用方负责告诉用户）。
   * @returns {void}
   */
  function persist () {
    ensureDataDir()
    const payload = `${JSON.stringify(state, null, 2)}\n`
    const tmp = `${file}.tmp-${process.pid}`
    writeFileSync(tmp, payload, 'utf8')
    renameSync(tmp, file)
  }

  /**
   * 串行执行一次写操作。
   * @param {() => void} operation 写操作。
   * @returns {Promise<void>} 完成。
   */
  function enqueue (operation) {
    const run = queue.then(operation, operation)
    queue = run.then(() => undefined, () => undefined)
    return run
  }

  /**
   * 当前状态的深拷贝：调用方拿到的永远是可以自由修改的快照。
   * @returns {object} 快照。
   */
  function snapshot () {
    if (!loaded) load()
    return structuredClone(state)
  }

  /**
   * 整份替换。
   * @param {unknown} next 新状态。
   * @param {{ revision?: number }} [revisionCheck] 期望的旧修订号。
   * @returns {Promise<{ ok: boolean, state: object, errors: string[], conflict?: boolean, warnings: string[] }>} 结果。
   */
  async function replace (next, revisionCheck = {}) {
    let outcome = null
    await enqueue(() => {
      if (!loaded) load()
      if (Number.isFinite(Number(revisionCheck.revision)) && Number(revisionCheck.revision) !== state.revision) {
        outcome = { ok: false, state: snapshot(), errors: ['REVISION_CONFLICT'], warnings: [], conflict: true }
        return
      }
      const result = normalizeState(next, { settings: defaults })
      if (!result.ok && result.state.skills.length === 0 && Array.isArray(next?.skills) && next.skills.length > 0) {
        // 一条都没能收下：这明显是坏请求，不落盘，不让用户丢现有的。
        outcome = { ok: false, state: snapshot(), errors: result.errors, warnings: result.warnings }
        return
      }
      const previous = state
      state = {
        ...result.state,
        revision: state.revision + 1,
        updatedAt: now(),
        settings: {
          enabled: result.state.settings.enabled,
          budgetChars: clampBudget(result.state.settings.budgetChars),
        },
      }
      try {
        persist()
      } catch (error) {
        state = previous
        outcome = {
          ok: false,
          state: snapshot(),
          errors: [`WRITE_FAILED:${error instanceof Error ? error.message : String(error)}`],
          warnings: result.warnings,
        }
        return
      }
      outcome = { ok: true, state: snapshot(), errors: result.errors, warnings: result.warnings }
      captureHistory(previous, state)
      persistHistory()
    })
    return outcome
  }

  /**
   * 改动设置（不动规矩列表）。
   * @param {object} patch 设置补丁。
   * @returns {Promise<object>} 替换结果。
   */
  async function patchSettings (patch) {
    const next = snapshot()
    next.settings = { ...next.settings, ...(patch ?? {}) }
    return replace(next)
  }

  /**
   * 记一次命中（用在提示里出现过的那一批规矩）。
   * @param {string[]} ids 规矩 id。
   * @returns {Promise<void>} 完成。
   */
  async function bumpStats (ids) {
    const list = Array.isArray(ids) ? ids.filter(id => typeof id === 'string') : []
    if (list.length === 0) return
    await enqueue(() => {
      if (!loaded) load()
      const at = now()
      for (const id of list) {
        const entry = state.stats[id]
        if (entry === undefined) continue
        entry.uses += 1
        entry.lastUsedAt = at
      }
      try {
        persist()
      } catch {
        // 统计是旁路数据：写不进去也不该影响这一轮的回答。
      }
    })
  }

  return {
    file,
    load,
    snapshot,
    replace,
    patchSettings,
    bumpStats,
    /**
     * 版本历史的副本（最新在前）。侧栏/设置页的「恢复上一版」用它。
     * @returns {Record<string, object[]>} 历史。
     */
    history: () => structuredClone(history),
    /** 当前修订号。 */
    get revision () {
      return state.revision
    },
    /** 目录存在性（自检用）。 */
    dir: dirname(file),
  }
}
