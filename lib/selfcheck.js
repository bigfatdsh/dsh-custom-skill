/**
 * 本地自检：不调模型、不花钱、只读。
 *
 * 设计原则是「宁可报黄也不要报绿」。这个按钮存在的意义是提前发现坏掉的东西，
 * 所以每一条检查都必须能给出「查了什么、看到什么、所以结论是什么」，
 * 而不是一句「一切正常」。
 *
 * @module dsh-custom-skill/lib/selfcheck
 */
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

import { measure } from './compose.js'
import { charCount, LIMITS, TASK_KINDS } from './model.js'
import { normPath } from './match.js'

/** 等级权重：总评取最差的一项。 */
const LEVEL_RANK = { pass: 0, warn: 1, fail: 2 }

/**
 * 造一条检查结果。
 * @param {string} id 检查项 id。
 * @param {'pass' | 'warn' | 'fail'} level 等级。
 * @param {string} title 一句话标题（中文，界面主文案）。
 * @param {string} detail 看到了什么。
 * @param {object} [extra] 附加数据。
 * @returns {object} 检查结果。
 */
function check (id, level, title, detail, extra = {}) {
  return { id, level, title, detail, ...extra }
}

/**
 * 目录可写探针：真写一个文件再删掉。
 * @param {string} dir 目录。
 * @returns {{ ok: boolean, error?: string }} 结果。
 */
function probeWritable (dir) {
  const file = join(dir, `.probe-${process.pid}-${Date.now()}`)
  try {
    writeFileSync(file, 'ok', 'utf8')
    const back = readFileSync(file, 'utf8')
    rmSync(file, { force: true })
    return back === 'ok' ? { ok: true } : { ok: false, error: 'PROBE_MISMATCH' }
  } catch (error) {
    try {
      rmSync(file, { force: true })
    } catch {
      // 清理失败不影响结论。
    }
    return { ok: false, error: error instanceof Error ? error.message : String(error) }
  }
}

/**
 * 冲突启发式：一条「必须用 X」对上另一条「不要用 X」。
 *
 * 只做高置信度的字面矛盾，命中就报黄，不报红——真冲突需要人看，
 * 而误报红的代价是用户不再信任这个按钮。
 *
 * @param {object[]} skills 全部规矩。
 * @returns {Array<{ a: string, b: string, token: string }>} 疑似冲突。
 */
export function findConflicts (skills) {
  const list = Array.isArray(skills) ? skills.filter(skill => skill?.enabled !== false) : []
  const positives = []
  const negatives = []
  const positivePattern = /(?:必须|一律|统一|都要|总是|始终)(?:使用|用|加上|带)?([^\s，。；、,.;!！?？]{1,8})/gu
  const negativePattern = /(?:不要|不用|禁止|避免|严禁|绝不)(?:使用|用|加上|带)?([^\s，。；、,.;!！?？]{1,8})/gu

  for (const skill of list) {
    const text = String(skill.content ?? '')
    for (const match of text.matchAll(positivePattern)) {
      const token = match[1]
      if (token !== undefined && token.length >= 2) positives.push({ id: skill.id, name: skill.name, token })
    }
    for (const match of text.matchAll(negativePattern)) {
      const token = match[1]
      if (token !== undefined && token.length >= 2) negatives.push({ id: skill.id, name: skill.name, token })
    }
  }

  const conflicts = []
  const seen = new Set()
  for (const positive of positives) {
    for (const negative of negatives) {
      if (positive.id === negative.id) continue
      if (!negative.token.includes(positive.token) && !positive.token.includes(negative.token)) continue
      const key = [positive.id, negative.id].sort().join('|') + positive.token
      if (seen.has(key)) continue
      seen.add(key)
      conflicts.push({ a: positive.name, b: negative.name, token: positive.token })
    }
  }
  return conflicts.slice(0, 20)
}

/**
 * 检查条件里引用的值是否还存在。
 * @param {object[]} skills 规矩列表。
 * @param {{ models: string[], efforts: string[], workspaces: string[], presets: string[] }} catalog 当前已知的值。
 * @returns {Array<{ skill: string, key: string, value: string }>} 失效引用。
 */
export function findStaleValues (skills, catalog) {
  const stale = []
  /**
   * 目录里的条目可能是字符串，也可能是 `{ id, model, provider }` 这种对象。
   *
   * 关键点：**建集合与取待检值必须用同一个规范化函数**。
   * 上一版建集合只做了 toLowerCase（反斜杠保留），比较时却用 normPath（反斜杠转正斜杠），
   * 于是任何 Windows 路径条件都被误报成「永远不命中」。
   *
   * @param {unknown} list 原始列表。
   * @param {(entry: any) => string[]} pick 取出这一项贡献的所有合法写法。
   * @param {(value: string) => string} [normalize] 规范化函数。
   * @returns {Set<string>} 规范化后的集合。
   */
  const toSet = (list, pick, normalize = value => value.toLowerCase()) => {
    const out = new Set()
    for (const entry of Array.isArray(list) ? list : []) {
      for (const value of pick(entry)) {
        if (typeof value === 'string' && value !== '') out.add(normalize(value))
      }
    }
    return out
  }
  const known = {
    models: toSet(catalog?.models, entry => (typeof entry === 'string'
      ? [entry]
      : [entry?.id, entry?.model])),
    workspaces: toSet(
      catalog?.workspaces,
      entry => [typeof entry === 'string' ? entry : entry?.id ?? entry?.path],
      normPath,
    ),
    presets: toSet(catalog?.presets, entry => [typeof entry === 'string' ? entry : entry?.id]),
  }
  for (const skill of Array.isArray(skills) ? skills : []) {
    const scope = skill?.scope ?? {}
    for (const key of ['models', 'workspaces', 'presets']) {
      const values = Array.isArray(scope[key]) ? scope[key] : []
      if (values.length === 0) continue
      const set = known[key]
      // 只检查有权威清单的四类；任务类型是词表、关键词与会话是自由/易变值，不在这里判死。
      if (set === undefined || set.size === 0) continue
      for (const value of values) {
        const probe = key === 'workspaces' ? normPath(value) : String(value).toLowerCase()
        if (!set.has(probe)) stale.push({ skill: skill.name, key, value })
      }
    }
  }
  return stale
}

/**
 * 执行整套自检。
 *
 * @param {{
 *   store: { file: string, dir: string, snapshot: () => object, load: () => object },
 *   runtime: object,
 *   now?: () => string,
 * }} input 依赖。
 * @returns {object} 报告。
 */
export function runSelfCheck (input) {
  const store = input.store
  const runtime = input.runtime ?? {}
  const at = (input.now ?? (() => new Date().toISOString()))()
  /** @type {object[]} */
  const checks = []

  // 1. 目录存在且可写。
  const dir = String(store?.dir ?? '')
  let dirExists = false
  try {
    dirExists = existsSync(dir)
  } catch {
    dirExists = false
  }
  const writable = dir !== '' ? probeWritable(dir) : { ok: false, error: 'NO_DIR' }
  checks.push(check(
    'storage-dir',
    writable.ok ? 'pass' : 'fail',
    '规矩库目录可写',
    writable.ok
      ? `已实测写入并删除一个临时文件：${dir}`
      : `写不进去：${dir || '(未解析到目录)'} → ${writable.error ?? '未知原因'}`,
    { path: dir, exists: dirExists },
  ))

  // 2. 读得回来，且文件是合法 JSON。
  const snapshot = store?.snapshot?.() ?? {}
  const fileOk = (() => {
    try {
      if (!existsSync(store.file)) return { ok: true, detail: '首次使用，还没有规矩文件（不算错误）' }
      const raw = readFileSync(store.file, 'utf8')
      JSON.parse(raw)
      return { ok: true, detail: `文件合法：${store.file}（${raw.length} 字节）` }
    } catch (error) {
      return { ok: false, detail: error instanceof Error ? error.message : String(error) }
    }
  })()
  checks.push(check(
    'store-roundtrip',
    fileOk.ok ? 'pass' : 'fail',
    '规矩库能读回来',
    fileOk.detail,
    { path: store.file },
  ))

  // 3. 装载阶段的错误（坏条目、被备份的坏文件）。
  const loadErrors = Array.isArray(runtime.loadErrors) ? runtime.loadErrors : []
  checks.push(check(
    'store-integrity',
    loadErrors.length === 0 ? 'pass' : 'warn',
    '装载阶段没有坏条目',
    loadErrors.length === 0 ? '没有丢弃或修正任何条目' : `装载时发现 ${loadErrors.length} 处问题：${loadErrors.slice(0, 5).join('；')}`,
    { errors: loadErrors },
  ))

  const skills = Array.isArray(snapshot.skills) ? snapshot.skills : []
  const enabled = skills.filter(skill => skill.enabled !== false)

  // 4. 名称与内容。
  const emptyName = skills.filter(skill => charCount(skill.name) === 0)
  const emptyContent = skills.filter(skill => charCount(skill.content) === 0)
  const seenNames = new Map()
  const duplicateNames = []
  for (const skill of skills) {
    const key = String(skill.name ?? '').toLowerCase()
    if (key === '') continue
    if (seenNames.has(key)) duplicateNames.push(skill.name)
    seenNames.set(key, true)
  }
  const shapeLevel = emptyName.length === 0 && emptyContent.length === 0 ? 'pass' : 'fail'
  checks.push(check(
    'skill-shape',
    shapeLevel,
    '每条规矩都有名字和内容',
    shapeLevel === 'pass'
      ? `${skills.length} 条规矩，名字与内容都不为空`
      : `空名字 ${emptyName.length} 条、空内容 ${emptyContent.length} 条——这些条带进提示只会变成噪音`,
    { emptyName: emptyName.map(skill => skill.id), emptyContent: emptyContent.map(skill => skill.id) },
  ))

  checks.push(check(
    'duplicate-names',
    duplicateNames.length === 0 ? 'pass' : 'warn',
    '没有重名规矩',
    duplicateNames.length === 0 ? '名字唯一' : `重名：${duplicateNames.slice(0, 5).join('、')}（不影响功能，但排查时容易认错）`,
    { duplicates: duplicateNames },
  ))

  // 5. 注入通道。
  const channelLevel = runtime.hasSystemPrompt === true && runtime.globalSectionRegistered === true ? 'pass' : 'fail'
  checks.push(check(
    'prompt-channel',
    channelLevel,
    '注入通道已接上',
    channelLevel === 'pass'
      ? 'systemPrompt 服务在位，兜底段落已注册：每次装配都会先读一遍规矩'
      : `缺件：systemPrompt=${String(runtime.hasSystemPrompt)}，兜底段落=${String(runtime.globalSectionRegistered)}`,
    { hasSystemPrompt: runtime.hasSystemPrompt === true, globalSectionRegistered: runtime.globalSectionRegistered === true },
  ))

  // 6. 会话能不能被认出来。
  //
  // 环境单元是「第一次装配时惰性建立」的，所以「活着的会话数」与「建过的单元数」
  // 天然不相等，拿两者相减报黄只会制造假警报。真正要回答的是：
  // 最近一次真实装配有没有认出是哪个会话——认出来了，按会话限定才可能生效。
  const liveAgents = Number(runtime.liveAgents ?? 0)
  const resolvedAgent = runtime.lastAssembly?.agentId ?? null
  const resolution = runtime.resolution ?? null
  checks.push(check(
    'agent-attachment',
    resolvedAgent !== null ? 'pass' : 'warn',
    '会话解析正常',
    resolvedAgent !== null
      ? `上一次真实装配认出了会话 ${resolvedAgent}（来源 ${resolution ?? 'unknown'}）；当前有 ${liveAgents} 个活着的会话`
      : `还没有在任何会话里装配过。跑一轮任务后这里会显示识别结果（当前 ${liveAgents} 个活着的会话）`,
    { liveAgents, resolvedAgent, resolution },
  ))

  // 7. 条件里引用的值还在不在。
  const stale = findStaleValues(skills, runtime.catalog ?? {})
  checks.push(check(
    'scope-values',
    stale.length === 0 ? 'pass' : 'warn',
    '条件里引用的值都还存在',
    stale.length === 0
      ? '没有指向已删除的模型 / 工作区 / 预设'
      : `${stale.length} 处指向已经不存在的东西：${stale.slice(0, 5).map(item => `${item.skill}·${item.value}`).join('；')}，这些条件会永远不命中`,
    { stale },
  ))

  // 8. 预算。
  const budgetChars = Number(snapshot.settings?.budgetChars ?? 0)
  const measured = measure(enabled, { budgetChars })
  const overBudget = measured.skipped > 0
  checks.push(check(
    'budget',
    overBudget ? 'warn' : 'pass',
    '规矩总量在预算内',
    overBudget
      ? `全部带上是 ${measured.chars} 字，超预算；这一轮会有 ${measured.skipped} 条被截掉。建议精简或调大预算（当前 ${budgetChars} 字）`
      : `全部带上约 ${measured.chars} 字（预算 ${budgetChars} 字），不会截断`,
    { chars: measured.chars, limit: budgetChars, skipped: measured.skipped, enabled: enabled.length },
  ))

  // 9. 冲突。
  const conflicts = findConflicts(skills)
  checks.push(check(
    'conflicts',
    conflicts.length === 0 ? 'pass' : 'warn',
    '没有明显互相打架的规矩',
    conflicts.length === 0
      ? '没有发现「必须用 X」与「不要用 X」这类字面矛盾'
      : `${conflicts.length} 处疑似打架：${conflicts.slice(0, 3).map(item => `「${item.a}」要 ${item.token} / 「${item.b}」不要 ${item.token}`).join('；')}`,
    { conflicts },
  ))

  // 10. 配置通道（设置页读写的那个口）。
  const routeOk = runtime.routeRegistered === true
  checks.push(check(
    'settings-channel',
    routeOk ? 'pass' : 'fail',
    '设置页通道已注册',
    routeOk
      ? `HTTP 通道在位：${String(runtime.routePath ?? '')}（设置页通过它读写规矩）`
      : 'web 服务不可用或路由未注册：设置页会打不开，但模型侧注入不受影响',
    { route: runtime.routeRegistered === true, path: runtime.routePath ?? null },
  ))

  // 11. 说明：任务是推断出来的。
  const taskCount = TASK_KINDS.length
  checks.push(check(
    'task-vocabulary',
    'pass',
    '任务类型词表完整',
    `${taskCount} 类：${TASK_KINDS.map(kind => kind.id).join(' / ')}；未推断出类型时，只带不限定任务类型的规矩`,
    {},
  ))

  // 12. 最近一次真实装配（有就报，没有就说没有）。
  const last = runtime.lastAssembly
  checks.push(check(
    'last-assembly',
    last !== null && last !== undefined ? 'pass' : 'warn',
    last !== undefined && last !== null ? '最近一次真实注入' : '还没有观察过真实注入',
    last !== null && last !== undefined
      ? `${last.at}：${last.count} 条 / ${last.chars} 字（会话 ${last.agentId ?? '未知'}）`
      : '装上之后跑一轮任务，这里会出现真实注入记录（不调模型，只是把最近一次装配的结果记下来）',
    { lastAssembly: last ?? null },
  ))

  // 12. 候选目录有没有真的拉到东西。
  // 这条是为了「模型列表只有当前会话那一个」的事故加的：目录空掉/瘦掉以前没人报，
  // 现在它自己会说「模型 0 个」。
  const catalog = runtime.catalog ?? null
  const count = (list) => (Array.isArray(list) ? list.length : 0)
  const modelCount = count(catalog?.models)
  const workspaceCount = count(catalog?.workspaces)
  const presetCount = count(catalog?.presets)
  const sessionCount = count(catalog?.sessions)
  const fetched = typeof catalog?.at === 'string'
  checks.push(check(
    'catalog',
    modelCount > 0 || fetched !== true ? 'pass' : 'warn',
    fetched ? '候选目录已拉到' : '候选目录尚未拉取',
    fetched !== true
      ? '打开设置页或面板页时会自动拉取（启动期刻意不做重活）'
      : modelCount > 0
        ? `模型 ${modelCount} · 工作区 ${workspaceCount} · 预设 ${presetCount} · 会话 ${sessionCount}`
        : '模型目录是空的：条件里「模型」将没有可选项（检查宿主 llm 服务与适配器）',
    { modelCount, workspaceCount, presetCount, sessionCount, fetched },
  ))

  // 13. 已下线的条件：思考深度。
  // 删掉一个条件会让老规矩的范围变宽，这种变化必须说出来，不能静默。
  const legacyEfforts = Array.isArray(runtime.legacy?.efforts) ? runtime.legacy.efforts : []
  checks.push(check(
    'legacy-efforts',
    legacyEfforts.length === 0 ? 'pass' : 'warn',
    '已下线的「思考深度」限定',
    legacyEfforts.length === 0
      ? '没有规矩依赖已下线的条件'
      : `${legacyEfforts.length} 条规矩原本靠「思考深度」限定，该条件已删除，它们的范围变宽了：${legacyEfforts.slice(0, 5).join('、')}。建议补一条别的条件，或改成「每次都带」。`,
    { skills: legacyEfforts },
  ))

  const worst = checks.reduce((level, item) => (LEVEL_RANK[item.level] > LEVEL_RANK[level] ? item.level : level), 'pass')
  return {
    ok: worst !== 'fail',
    at,
    summary: { total: checks.length, pass: checks.filter(item => item.level === 'pass').length, warn: checks.filter(item => item.level === 'warn').length, fail: checks.filter(item => item.level === 'fail').length },
    verdict: worst,
    checks,
    limits: LIMITS,
    counts: { skills: skills.length, enabled: enabled.length, budgetChars, charTotal: measured.chars },
  }
}
