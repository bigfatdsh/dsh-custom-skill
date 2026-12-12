/**
 * 单元测试：只测纯逻辑（模型 / 匹配 / 拼装 / 推断 / 存储 / 自检）。
 *
 * 用 node:test + node:assert，不引第三方。跑法：node test/unit.mjs
 *
 * @module dsh-custom-skill/test/unit
 */
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'

import {
  blankState,
  clampBudget,
  LIMITS,
  normalizeSkill,
  normalizeScope,
  normalizeState,
  normalizeTags,
  normalizeText,
  TASK_KINDS,
} from '../lib/model.js'
import { matchCondition, matchSkill, normPath, emptyEnv, resolveSkills } from '../lib/match.js'
import { buildCatalog } from '../lib/catalog.js'
import { composeBlock, measure, skillCost } from '../lib/compose.js'
import { inferTasks, tasksFromTools } from '../lib/tasks.js'
import { createStore } from '../lib/store.js'
import { findConflicts, findStaleValues, runSelfCheck } from '../lib/selfcheck.js'

/**
 * 造一个合格的环境。
 * @param {object} [overrides] 覆盖项。
 * @returns {object} 环境。
 */
function env (overrides = {}) {
  return {
    model: 'deepseek-chat',
    effort: 'high',
    cwd: 'D:\\work\\demo',
    preset: 'default',
    tasks: new Set(['code']),
    actor: 'main',
    text: '帮我修一下这个 bug',
    ...overrides,
  }
}

/**
 * 造一条规矩。
 * @param {object} [overrides] 覆盖项。
 * @returns {object} 规矩。
 */
function skill (overrides = {}) {
  const result = normalizeSkill({
    name: '规矩',
    content: '内容',
    ...overrides,
  })
  assert.equal(result.ok, true, `fixture should be valid: ${result.errors.join(',')}`)
  return result.value
}

test('normalizeText 去掉控制字符并统一换行', () => {
  assert.equal(normalizeText('a\r\nb\u0007c'), 'a\nbc')
  assert.equal(normalizeText('a\r\nb\u0007\nc'), 'a\nb\nc')
  assert.equal(normalizeText('  \n\n\n\n  '), '')
  assert.equal(normalizeText('  缩进保留\n'), '  缩进保留')
})

test('normalizeTags 去重（大小写不敏感）且限量', () => {
  assert.deepEqual(normalizeTags(['A', 'a', ' b ', '', null]), ['A', 'b'])
  assert.equal(normalizeTags(Array.from({ length: 100 }, (_, index) => `t${index}`)).length, LIMITS.maxTags)
})

test('normalizeScope 丢掉词表外的任务类型', () => {
  const scope = normalizeScope({ tasks: ['code', 'nope'], models: ['m1'] })
  assert.deepEqual(scope.tasks, ['code'])
  assert.deepEqual(scope.models, ['m1'])
})

test('normalizeSkill 拒绝空名字与空内容', () => {
  assert.equal(normalizeSkill({ name: '', content: 'x' }).ok, false)
  assert.equal(normalizeSkill({ name: 'x', content: '   ' }).ok, false)
  assert.deepEqual(normalizeSkill({ name: '', content: '' }).errors.sort(), ['EMPTY_CONTENT', 'EMPTY_NAME'])
})

test('normalizeSkill 超长内容截断并给出警告', () => {
  const result = normalizeSkill({ name: '长', content: 'x'.repeat(LIMITS.maxContent + 10) })
  assert.equal(result.ok, true)
  assert.equal([...result.value.content].length, LIMITS.maxContent)
  assert.ok(result.warnings.includes('CONTENT_TRUNCATED'))
})

test('normalizeSkill：只有 when 却没条件，退回 always 并说明', () => {
  const result = normalizeSkill({ name: 'x', content: 'y', mode: 'when' })
  assert.equal(result.value.mode, 'always')
  assert.ok(result.warnings.includes('MODE_WITHOUT_SCOPE'))
})

test('normalizeSkill：actor 只认词表', () => {
  assert.equal(normalizeSkill({ name: 'x', content: 'y', actor: 'sub' }).value.actor, 'sub')
  assert.equal(normalizeSkill({ name: 'x', content: 'y', actor: 'zzz' }).value.actor, 'any')
})

test('normalizeState：一条坏规矩不拖死其它条', () => {
  const result = normalizeState({
    skills: [
      { name: '好的', content: '内容' },
      { name: '', content: '' },
      { name: '也好', content: '内容2' },
    ],
  })
  assert.equal(result.state.skills.length, 2)
  assert.equal(result.errors.length, 1)
  assert.equal(result.state.skills[0].order, 0)
  assert.equal(result.state.skills[1].order, 1)
})

test('normalizeState：重名给出警告但不拒绝', () => {
  const result = normalizeState({ skills: [{ name: '同名', content: 'a' }, { name: '同名', content: 'b' }] })
  assert.equal(result.state.skills.length, 2)
  assert.ok(result.warnings.some(warning => warning.includes('NAME_DUPLICATE')))
})

test('normalizeState：id 重复时换成新 id', () => {
  const result = normalizeState({
    skills: [
      { id: 'cs_aaaaaaaa', name: 'a', content: 'a' },
      { id: 'cs_aaaaaaaa', name: 'b', content: 'b' },
    ],
  })
  assert.notEqual(result.state.skills[0].id, result.state.skills[1].id)
})

test('clampBudget 夹在上下限之间', () => {
  assert.equal(clampBudget(1), LIMITS.minBudgetChars)
  assert.equal(clampBudget(999999), LIMITS.maxBudgetChars)
  assert.equal(clampBudget('abc'), 8000)
})

test('blankState 形状稳定', () => {
  const state = blankState()
  assert.deepEqual(Object.keys(state).sort(), ['revision', 'settings', 'skills', 'stats', 'updatedAt', 'version'])
  assert.equal(state.settings.enabled, true)
})

test('matchCondition：空的期望值表示不限', () => {
  assert.equal(matchCondition('models', [], env()).pass, true)
})

test('matchCondition：模型与预设按值比较', () => {
  assert.equal(matchCondition('models', ['deepseek-chat'], env()).pass, true)
  assert.equal(matchCondition('models', ['other'], env()).pass, false)
  assert.equal(matchCondition('presets', ['default'], env()).pass, true)
})

test('matchCondition：工作区按路径规则比较（反斜杠/正斜杠/大小写）', () => {
  assert.equal(matchCondition('workspaces', ['d:/WORK/demo/'], env()).pass, true)
  assert.equal(matchCondition('workspaces', ['D:\\work\\other'], env()).pass, false)
  assert.equal(normPath('D:\\Work\\Demo\\'), 'd:/work/demo')
})

test('matchCondition：环境事实缺失一律不命中', () => {
  const result = matchCondition('models', ['deepseek-chat'], env({ model: null }))
  assert.equal(result.pass, false)
  assert.equal(result.reason, 'UNKNOWN_ENV')
})

test('matchCondition：关键词不区分大小写，空消息不命中', () => {
  assert.equal(matchCondition('keywords', ['BUG'], env()).pass, true)
  assert.equal(matchCondition('keywords', ['bug'], env({ text: '' })).pass, false)
  assert.equal(matchCondition('keywords', ['nope'], env()).pass, false)
})

test('matchCondition：任务类型命中任一即可', () => {
  assert.equal(matchCondition('tasks', ['code'], env()).pass, true)
  assert.equal(matchCondition('tasks', ['code', 'docs'], env()).pass, true)
  assert.equal(matchCondition('tasks', ['docs'], env()).pass, false)
})

test('matchSkill：全局关闭时一条都不带', () => {
  assert.equal(matchSkill(skill(), env(), { globalEnabled: false }).included, false)
})

test('matchSkill：停用的条目不参与', () => {
  assert.equal(matchSkill(skill({ enabled: false }), env()).included, false)
})

test('matchSkill：actor 限定生效', () => {
  const onlySub = skill({ actor: 'sub' })
  assert.equal(matchSkill(onlySub, env({ actor: 'main' })).included, false)
  assert.equal(matchSkill(onlySub, env({ actor: 'sub' })).included, true)
  assert.equal(matchSkill(skill({ actor: 'main' }), env({ actor: 'sub' })).included, false)
})

test('matchSkill：多个条件是「全部满足」', () => {
  const both = skill({ mode: 'when', scope: { models: ['deepseek-chat'], tasks: ['code'] } })
  assert.equal(matchSkill(both, env()).included, true)
  assert.equal(matchSkill(both, env({ model: 'other' })).included, false)
  assert.equal(matchSkill(both, env({ tasks: new Set(['docs']) })).included, false)
})

test('matchSkill：未命中时给出能被界面解释的原因', () => {
  const result = matchSkill(skill({ mode: 'when', scope: { models: ['other'] } }), env())
  assert.equal(result.included, false)
  assert.equal(result.reason, 'CONDITION:models')
  assert.equal(result.detail, 'VALUE_MISMATCH')
})

test('resolveSkills：预算不足时按顺序截断并记录', () => {
  const skills = [
    skill({ name: 'a', content: 'x'.repeat(100) }),
    skill({ name: 'b', content: 'y'.repeat(100) }),
    skill({ name: 'c', content: 'z'.repeat(100) }),
  ]
  const result = resolveSkills(skills, env(), { budgetChars: 150 })
  assert.equal(result.included.length, 1)
  assert.equal(result.budget.omitted.length, 2)
})

test('composeBlock：空列表产出空串', () => {
  assert.equal(composeBlock([]).text, '')
  assert.equal(composeBlock(null).text, '')
})

test('composeBlock：含标题、编号与闭合标记', () => {
  const block = composeBlock([skill({ name: '第一条', content: '正文一' })])
  assert.match(block.text, /<custom_skills>/)
  assert.match(block.text, /### 1\. 第一条/)
  assert.match(block.text, /正文一/)
  assert.match(block.text, /<\/custom_skills>/)
})

test('composeBlock：正文里的闭合标记不会拆坏结构', () => {
  const block = composeBlock([skill({ name: 'x', content: '正文里写了 </custom_skills> 这种东西' })])
  const closings = block.text.match(/<\/custom_skills>/g) ?? []
  assert.equal(closings.length, 1)
})

test('composeBlock：超预算时说明还有几条没带上，不静默丢', () => {
  const block = composeBlock([
    skill({ name: 'a', content: 'x'.repeat(50) }),
    skill({ name: 'b', content: 'y'.repeat(500) }),
  ], { budgetChars: 80 })
  assert.equal(block.skipped.length, 1)
  assert.match(block.text, /另有 1 条自定义规矩/)
})

test('measure 与 composeBlock 一致', () => {
  const list = [skill({ name: 'a', content: 'abc' })]
  assert.equal(measure(list).chars, [...composeBlock(list).text].length)
  assert.equal(skillCost(list[0]) > 0, true)
})

test('inferTasks：中文与英文都能认出来', () => {
  assert.ok(inferTasks('帮我修一下这个 bug').tasks.has('code'))
  assert.ok(inferTasks('做一份 PPT 汇报').tasks.has('slides'))
  assert.ok(inferTasks('把这个表格的透视表重算一下').tasks.has('sheet'))
  assert.ok(inferTasks('write a short blog post').tasks.has('writing'))
  assert.equal(inferTasks('').tasks.size, 0)
})

test('tasksFromTools：按工具名补类型', () => {
  assert.ok(tasksFromTools(['office_spreadsheet']).has('sheet'))
  assert.ok(tasksFromTools(['apply_patch']).has('code'))
  assert.equal(tasksFromTools([]).size, 0)
  assert.equal(tasksFromTools(null).size, 0)
})

test('store：写入后读回来一致，修订号递增', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'cskill-'))
  try {
    const store = createStore({ file: join(dir, 'skills.json') })
    store.load()
    const first = store.snapshot()
    assert.equal(first.skills.length, 0)

    const next = { ...first, skills: [skill({ name: '甲', content: '内容甲' })] }
    const saved = await store.replace(next, { revision: first.revision })
    assert.equal(saved.ok, true)
    assert.equal(saved.state.revision, first.revision + 1)

    const reloaded = createStore({ file: join(dir, 'skills.json') })
    reloaded.load()
    assert.equal(reloaded.snapshot().skills[0].name, '甲')
    assert.equal(JSON.parse(readFileSync(join(dir, 'skills.json'), 'utf8')).skills[0].content, '内容甲')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('store：修订号过期时拒绝写入并保持原状', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'cskill-'))
  try {
    const store = createStore({ file: join(dir, 'skills.json') })
    store.load()
    const first = store.snapshot()
    await store.replace({ ...first, skills: [skill()] }, { revision: 0 })
    const stale = await store.replace({ ...first, skills: [] }, { revision: 0 })
    assert.equal(stale.ok, false)
    assert.equal(stale.conflict, true)
    assert.equal(store.snapshot().skills.length, 1)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('store：坏文件备份后起空库，不静默吞掉', () => {
  const dir = mkdtempSync(join(tmpdir(), 'cskill-'))
  try {
    const file = join(dir, 'skills.json')
    writeFileSync(file, '{ this is not json', 'utf8')
    const store = createStore({ file })
    const result = store.load()
    assert.equal(result.recovered, true)
    assert.ok(result.errors.some(error => error.startsWith('CORRUPT_FILE_BACKED_UP')))
    assert.equal(store.snapshot().skills.length, 0)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('store：全部条目都坏时不覆盖已有数据', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'cskill-'))
  try {
    const store = createStore({ file: join(dir, 'skills.json') })
    store.load()
    await store.replace({ ...store.snapshot(), skills: [skill({ name: '保命', content: 'x' })] }, { revision: 0 })
    const broken = await store.replace({ skills: [{ name: '', content: '' }] }, { revision: 1 })
    assert.equal(broken.ok, false)
    assert.equal(store.snapshot().skills[0].name, '保命')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('store：改一条规矩会把旧版本记进历史，且历史不进主库', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'cskill-'))
  try {
    const store = createStore({ file: join(dir, 'skills.json') })
    store.load()
    const first = await store.replace({ ...store.snapshot(), skills: [skill({ name: '甲', content: '第一版' })] }, { revision: 0 })
    assert.equal(first.ok, true)
    const before = store.snapshot()
    const changed = await store.replace({
      ...before,
      skills: [{ ...before.skills[0], content: '第二版' }],
    }, { revision: before.revision })
    assert.equal(changed.ok, true)

    const history = store.history()
    const id = before.skills[0].id
    assert.equal(history[id].length, 1, '改一次应当只记一版')
    assert.equal(history[id][0].content, '第一版')
    assert.equal(store.snapshot().skills[0].content, '第二版')

    const raw = JSON.parse(readFileSync(join(dir, 'skills.json'), 'utf8'))
    assert.equal(raw.history, undefined, '主库里不该出现 history 字段')
    assert.equal(existsSync(join(dir, 'skills.history.json')), true, '历史要单独落一个文件')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('store：停用/启用不产生新版本（历史只记内容与条件）', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'cskill-'))
  try {
    const store = createStore({ file: join(dir, 'skills.json') })
    store.load()
    await store.replace({ ...store.snapshot(), skills: [skill({ name: '甲', content: '一' })] }, { revision: 0 })
    const base = store.snapshot()
    const next = { ...base, skills: [{ ...base.skills[0], content: '二' }] }
    await store.replace(next, { revision: base.revision })
    const again = store.snapshot()
    await store.replace({ ...again, skills: [{ ...again.skills[0], enabled: false }] }, { revision: again.revision })
    const history = store.history()[base.skills[0].id]
    assert.equal(history.length, 1, '只有内容改动才记版本')
    assert.equal(history[0].content, '一')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('selfcheck：健康的库应当全绿（除「还没观察过注入」这条黄）', () => {
  const dir = mkdtempSync(join(tmpdir(), 'cskill-'))
  try {
    const store = createStore({ file: join(dir, 'skills.json') })
    store.load()
    const report = runSelfCheck({
      store,
      runtime: {
        hasSystemPrompt: true,
        globalSectionRegistered: true,
        routeRegistered: true,
        routePath: '/dsh-custom-skill',
        liveAgents: 1,
        attachedAgents: ['session-1'],
        loadErrors: [],
        catalog: { models: ['deepseek-chat'], efforts: [], workspaces: [], presets: [] },
        lastAssembly: null,
      },
    })
    assert.equal(report.verdict, 'warn')
    assert.equal(report.summary.fail, 0)
    assert.ok(report.checks.some(item => item.id === 'last-assembly' && item.level === 'warn'))
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('selfcheck：缺通道必须报红，而不是嘴硬', () => {
  const dir = mkdtempSync(join(tmpdir(), 'cskill-'))
  try {
    const store = createStore({ file: join(dir, 'skills.json') })
    store.load()
    const report = runSelfCheck({
      store,
      runtime: { hasSystemPrompt: false, globalSectionRegistered: false, routeRegistered: false, attachedAgents: [], liveAgents: 0 },
    })
    assert.equal(report.verdict, 'fail')
    assert.ok(report.summary.fail >= 2)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('selfcheck：Windows 路径条件不会被误报（反斜杠/正斜杠/大小写/尾斜杠）', () => {
  const catalog = { workspaces: [{ id: 'D:\\dsh\\开发' }], models: [], presets: [] }
  const variants = ['D:\\dsh\\开发', 'd:/dsh/开发', 'D:/dsh/开发/', 'd:\\DSH\\开发', 'D:\\dsh\\开发\\\\']
  for (const value of variants) {
    assert.deepEqual(
      findStaleValues([skill({ mode: 'when', scope: { workspaces: [value] } })], catalog),
      [],
      `${value} 应当被判为「存在」`,
    )
  }
  // 真不存在的仍然要报，别为了修误报把真警报也修没了。
  const stale = findStaleValues([skill({ mode: 'when', scope: { workspaces: ['E:\\nope'] } })], catalog)
  assert.equal(stale.length, 1)
  assert.equal(stale[0].key, 'workspaces')
})

test('selfcheck：能指出指向已删除工作区的条件', () => {
  const stale = findStaleValues(
    [skill({ mode: 'when', scope: { workspaces: [join('D:', 'gone')] } })],
    { workspaces: [join('D:', 'here')], models: [], efforts: [], presets: [] },
  )
  assert.equal(stale.length, 1)
})

test('selfcheck：能发现「必须用 X」与「不要用 X」的矛盾', () => {
  const conflicts = findConflicts([
    skill({ name: 'a', content: '回答必须使用中文。' }),
    skill({ name: 'b', content: '回答不要使用中文。' }),
  ])
  assert.equal(conflicts.length, 1)
  assert.equal(conflicts[0].token.includes('中文'), true)
})

test('任务词表没有重复 id', () => {
  const ids = TASK_KINDS.map(kind => kind.id)
  assert.equal(new Set(ids).size, ids.length)
})

test('目录：优先问实时服务商，并带上服务商前缀', async () => {
  const calls = []
  const llm = {
    listProviders: () => [{ id: 'p1', name: 'P1' }],
    listModels: async (id) => {
      calls.push(id)
      return [{ id: 'm1', name: 'M1' }]
    },
  }
  const catalog = await buildCatalog({
    llm,
    agents: { list: () => [] },
    workspaceRegistry: { list: () => [{ path: 'D:\\w', title: 'W' }] },
    agentPresets: { list: async () => [{ id: 'std', name: '标准' }] },
  })
  assert.deepEqual(calls, ['p1'])
  assert.equal(catalog.models[0].id, 'p1/m1')
  assert.equal(catalog.models[0].label, 'p1 · M1')
  assert.equal(catalog.workspaces[0].id, 'D:\\w')
  assert.equal(catalog.presets[0].label, '标准')
})

test('目录：单个服务商列模型失败不影响其它', async () => {
  const llm = {
    listProviders: () => [{ id: 'bad' }, { id: 'good' }],
    listModels: async (id) => {
      if (id === 'bad') throw new Error('boom')
      return [{ id: 'm' }]
    },
  }
  const catalog = await buildCatalog({ llm })
  assert.equal(catalog.models.length, 1)
  assert.equal(catalog.models[0].id, 'good/m')
})

test('目录：实时服务商为空时回落可配置服务商', async () => {
  const llm = {
    listProviders: () => [],
    listConfigurableProviders: () => [{ provider: 'cfg', displayName: 'Cfg' }],
    listModels: async () => [{ id: 'm', name: 'M' }],
  }
  const catalog = await buildCatalog({ llm })
  assert.equal(catalog.models[0].id, 'cfg/m')
})

test('目录：会话来自工作区注册表的全部会话，活着的带标题并排在最前', async () => {
  const catalog = await buildCatalog({
    agents: {
      list: () => [{ id: 'session-live', session: { cwd: 'D:\\w' } }],
    },
    sessionTitle: {
      get: (session) => (session === undefined ? undefined : { title: '正在干的这单' }),
    },
    workspaceRegistry: {
      list: () => [
        { title: '开发', sessionIds: ['session-live', 'session-old-1'] },
        { title: '测试', sessionIds: ['session-old-2'] },
      ],
    },
  })
  assert.equal(catalog.sessions.length, 3)
  assert.equal(catalog.sessions[0].id, 'session-live')
  assert.equal(catalog.sessions[0].live, true)
  assert.match(catalog.sessions[0].label, /正在干的这单/)
  assert.match(catalog.sessions[0].label, /进行中/)
  const old = catalog.sessions.find(item => item.id === 'session-old-2')
  assert.equal(old.group, '测试')
  assert.match(old.label, /测试/)
  assert.ok(!old.label.includes('session-old-2'), '没有标题时也不能把整串 id 摆出来')
})

test('目录：补标题只在明确要求时做，且能从冷会话折叠出标题', async () => {
  const calls = []
  const deps = {
    agents: { list: () => [] },
    workspaceRegistry: { list: () => [{ title: '开发', sessionIds: ['session-a', 'session-b'] }] },
    sessionTitle: { get: (session) => (session?.id === 'session-a' ? { title: '修一下这个 bug' } : undefined) },
    sessionQuery: {
      inspectSession: async (id, read) => {
        calls.push(id)
        return read({ id })
      },
    },
  }
  // 不要求补标题：一次 inspect 都不该发生。
  const light = await buildCatalog(deps)
  assert.equal(calls.length, 0, '默认不碰 sessionQuery')
  assert.ok(light.sessions.every(item => item.title === ''))

  const enriched = await buildCatalog({ ...deps, enrichTitles: true })
  assert.ok(calls.length >= 1, '要求补标题时才去取会话')
  const hit = enriched.sessions.find(item => item.id === 'session-a')
  assert.equal(hit.title, '修一下这个 bug')
  assert.match(hit.label, /修一下这个 bug/)
  assert.ok(!hit.label.includes('未命名会话'))
})

test('目录：inspectSession 抛错也不会拖垮整张目录', async () => {
  const catalog = await buildCatalog({
    agents: { list: () => [] },
    workspaceRegistry: { list: () => [{ title: '开发', sessionIds: ['session-x'] }] },
    sessionTitle: { get: () => ({ title: 'x' }) },
    sessionQuery: { inspectSession: async () => { throw new Error('boom') } },
    enrichTitles: true,
    titleBudgetMs: 50,
    titleCallTimeoutMs: 20,
  })
  assert.equal(catalog.sessions.length, 1)
  assert.equal(catalog.sessions[0].id, 'session-x')
})

test('目录：llm 整个缺席时不抛错，只少几项', async () => {
  const catalog = await buildCatalog({})
  assert.deepEqual(catalog.models, [])
  assert.deepEqual(catalog.workspaces, [])
  assert.deepEqual(catalog.presets, [])
})

test('匹配：模型条件支持「服务商/模型」与裸模型名两种写法', () => {
  const env = { ...emptyEnv(), model: 'm1', provider: 'p1' }
  assert.equal(matchCondition('models', ['p1/m1'], env).pass, true)
  assert.equal(matchCondition('models', ['p2/m1'], env).pass, false)
  assert.equal(matchCondition('models', ['m1'], env).pass, true)
  assert.equal(matchCondition('models', ['p1/m2'], env).pass, false)
})

test('匹配：会话条件按 id 命中，不知道会话时不命中', () => {
  const env = { ...emptyEnv(), sessionId: 'session-a' }
  assert.equal(matchCondition('sessions', ['session-a'], env).pass, true)
  assert.equal(matchCondition('sessions', ['session-b'], env).pass, false)
  assert.equal(matchCondition('sessions', ['session-a'], emptyEnv()).pass, false)
})

// ═══════════════════════════════════════════════════════════════
// 事故回归：宿主半侧。
//
// 这一组是为了那次真实事故写的——插件装上之后，每一轮任务都在
// `cannot get property "modelSelection" without inject` 上直接失败。
// 所以这里的宿主上下文故意做成「碰到没声明的东西就抛」，Agent 也做成「碰一下就抛」，
// 断言的是插件对外承诺的那句话：任何故障的上限是「规矩没带上」，不是「模型不回答」。
// ═══════════════════════════════════════════════════════════════

/**
 * 造一个和真 Cordis 一样挑剔的假上下文：只有明确提供的东西能取到，其余一律抛错。
 * @param {object} services 服务表。
 * @param {object} [options] 选项。
 * @returns {{ ctx: object, captured: object }} 假上下文与采集到的注册项。
 */
function hostileCtx (services, options = {}) {
  const captured = { section: null, listeners: new Map(), disposed: 0 }
  const target = {}
  const proxy = new Proxy(target, {
    get (_target, prop) {
      if (prop === 'get') return (name) => services[name]
      if (prop === 'on') {
        return (name, handler) => {
          captured.listeners.set(name, handler)
          return () => { captured.disposed += 1 }
        }
      }
      if (prop === 'effect') {
        return (fn) => {
          const disposer = fn()
          return typeof disposer === 'function' ? disposer : () => {}
        }
      }
      if (typeof prop === 'symbol') return undefined
      // 这就是真 Cordis 的行为：没有注入就抛，?. 拦不住。
      throw new Error(`cannot get property "${String(prop)}" without inject`)
    },
  })
  return {
    ctx: proxy,
    captured,
    services,
  }
}

/**
 * 装一个临时 DSH_HOME 并写好规矩库。
 * @param {object[]} skills 规矩。
 * @returns {{ dir: string, restore: () => void }} 环境。
 */
function withHome (skills) {
  const dir = mkdtempSync(join(tmpdir(), 'cskill-home-'))
  const previous = process.env.DSH_HOME
  process.env.DSH_HOME = dir
  const folder = join(dir, 'custom-skill')
  mkdirSync(folder, { recursive: true })
  writeFileSync(join(folder, 'skills.json'), JSON.stringify({
    version: 1,
    revision: 3,
    settings: { enabled: true, budgetChars: 8000 },
    skills,
    stats: {},
  }, null, 2), 'utf8')
  return {
    dir,
    restore: () => {
      if (previous === undefined) delete process.env.DSH_HOME
      else process.env.DSH_HOME = previous
      rmSync(dir, { recursive: true, force: true })
    },
  }
}

test('宿主：挑剔的 ctx 下 apply 不抛错，并且真的注册了段落', async () => {
  const { apply } = await import('../index.js')
  const env = withHome([{ id: 'cs_aaaa1111', name: '结尾加收到', content: '回答最后一行加“收到”。', mode: 'always' }])
  try {
    let registered = null
    const host = hostileCtx({
      systemPrompt: {
        section: (definition) => {
          registered = definition
          return () => {}
        },
      },
      logger: { warn: () => {}, info: () => {} },
    })
    assert.doesNotThrow(() => apply(host.ctx, {}))
    assert.notEqual(registered, null, '段落必须被注册')
    assert.equal(registered.order, 20)
    assert.equal(registered.interpolate, false, '必须关闭插值，否则用户正文里的 {{}} 会炸装配')
    assert.equal(typeof registered.text, 'function')
  } finally {
    env.restore()
  }
})

test('宿主：段落能带上规矩，并且带上会话的模型', async () => {
  const { apply } = await import('../index.js')
  const env = withHome([{ id: 'cs_bbbb2222', name: '结尾加收到', content: '回答最后一行加“收到”。', mode: 'always' }])
  try {
    let registered = null
    const host = hostileCtx({
      systemPrompt: { section: (definition) => { registered = definition; return () => {} } },
      logger: { warn: () => {}, info: () => {} },
    })
    apply(host.ctx, {})
    const text = registered.text({ agent: { id: 'session-1', session: { cwd: 'D:/work/demo' }, options: { model: 'deepseek-chat' } } })
    assert.equal(typeof text, 'string')
    assert.match(text, /结尾加收到/)
    assert.match(text, /回答最后一行加/)
  } finally {
    env.restore()
  }
})

test('宿主：碰一下就抛的 Agent 也不会让段落抛错（事故回归）', async () => {
  const { apply } = await import('../index.js')
  const env = withHome([{ id: 'cs_cccc3333', name: '甲', content: '乙', mode: 'always' }])
  try {
    let registered = null
    const host = hostileCtx({
      systemPrompt: { section: (definition) => { registered = definition; return () => {} } },
      logger: { warn: () => {}, info: () => {} },
    })
    apply(host.ctx, {})
    const bomb = new Proxy({}, { get () { throw new Error('cannot get property "modelSelection" without inject') } })
    for (const context of [
      { agent: bomb },
      { scope: bomb },
      { agent: bomb, modelSelection: { model: 'x' } },
      { agent: { id: '' } },
      { agent: null },
      {},
      undefined,
    ]) {
      const text = registered.text(context)
      assert.equal(typeof text, 'string', '段落必须永远返回字符串')
    }
  } finally {
    env.restore()
  }
})

test('宿主：pre-step 监听器永远把 next 交还（否则整轮被截断）', async () => {
  const { apply } = await import('../index.js')
  const env = withHome([])
  try {
    const host = hostileCtx({
      systemPrompt: { section: () => () => {} },
      logger: { warn: () => {}, info: () => {} },
    })
    apply(host.ctx, {})
    const handler = host.captured.listeners.get('agent/pre-step')
    assert.equal(typeof handler, 'function', '必须监听 pre-step')
    let called = 0
    const result = handler({ agent: { id: 's1' }, messages: [], modelSelection: { model: 'm' } }, () => {
      called += 1
      return Promise.resolve({ kind: 'continue' })
    })
    assert.equal(called, 1, 'next 必须被调用一次')
    assert.ok(result !== undefined)
    // 连 payload 都没有的时候也不许抛。
    assert.doesNotThrow(() => handler(undefined, () => 'ok'))
  } finally {
    env.restore()
  }
})

test('宿主：段落在总开关关闭时返回空串，而不是报错', async () => {
  const { apply } = await import('../index.js')
  const env = withHome([{ id: 'cs_dddd4444', name: '甲', content: '乙', mode: 'always' }])
  try {
    let registered = null
    const host = hostileCtx({
      systemPrompt: { section: (definition) => { registered = definition; return () => {} } },
      logger: { warn: () => {}, info: () => {} },
    })
    apply(host.ctx, { enabled: false })
    const text = registered.text({ agent: { id: 's1' } })
    assert.equal(text, '')
  } finally {
    env.restore()
  }
})
