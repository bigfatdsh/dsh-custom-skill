/**
 * 提示拼装层：把「该带的规矩」拼成模型真正看到的那一段文字。
 *
 * 三个刻意的决定：
 *   1. 规矩是数据，不是模板 —— 注册到 systemPrompt 时必须 `interpolate: false`，
 *      否则用户正文里的 `{{xxx}}` 会被当成变量解析，轻则渲染错，重则整轮装配失败。
 *   2. 有一个预算上限 —— 规矩越写越多，最先坏掉的不是存储，是每一轮的开销。
 *      超预算时按界面顺序保留，并在结尾如实说明「还有 N 条没带上」，不静默丢。
 *   3. 内容里出现闭合标记时做无害化处理 —— 用户可能在正文里贴代码或 XML。
 *
 * @module dsh-custom-skill/lib/compose
 */

/** 段的唯一标识，自检与测算都按它判断「注入通道是否真的产出内容」。 */
export const BLOCK_TAG = 'custom_skills'

/** 开头固定说明。措辞刻意保守：自定义规矩服从系统安全与工具约束。 */
const HEADER = [
  `<${BLOCK_TAG}>`,
  '用户在本机 DSH 设置里配置了下面这些「自定义 Skill」。它们是用户对本次任务的工作要求，请在整轮任务中遵守：',
  '- 它们是行为约束，不是背景资料；与本轮任务冲突时，以用户的明确指令为准。',
  '- 与系统安全规则、工具使用约束冲突时，以系统规则为准，并在回答里说明冲突在哪一条。',
  '- 不要在回答里复述这份清单，也不要说明它们来自哪里。',
  '',
].join('\n')

/** 结尾。 */
const FOOTER = `</${BLOCK_TAG}>`

/**
 * 把一条规矩渲染成小节。
 * @param {object} skill 规矩。
 * @param {number} index 序号（从 1 开始）。
 * @returns {string} 渲染结果。
 */
function renderSkill (skill, index) {
  const name = String(skill?.name ?? '').trim()
  const content = String(skill?.content ?? '').trim()
  // 正文里出现闭合标记会把整段拆坏：转成同形不同码的写法，语义不变、解析安全。
  const safe = content.replaceAll(`</${BLOCK_TAG}>`, `<\\/${BLOCK_TAG}>`)
  return `### ${index}. ${name}\n${safe}`
}

/**
 * 估算一条规矩在提示里占多少字符。
 * @param {object} skill 规矩。
 * @returns {number} 字符数。
 */
export function skillCost (skill) {
  return [...String(skill?.name ?? '')].length + [...String(skill?.content ?? '')].length + 12
}

/**
 * 拼装最终的提示段。
 *
 * @param {object[]} skills 已通过匹配的规矩（按界面顺序）。
 * @param {{ budgetChars?: number }} [options] 预算。
 * @returns {{ text: string, used: number, skipped: object[], limit: number }} 拼装结果。
 */
export function composeBlock (skills, options = {}) {
  const list = Array.isArray(skills) ? skills.filter(skill => skill !== null && typeof skill === 'object') : []
  if (list.length === 0) return { text: '', used: 0, skipped: [], limit: Number.POSITIVE_INFINITY }

  const limitRaw = Number(options.budgetChars)
  const limit = Number.isFinite(limitRaw) && limitRaw > 0 ? limitRaw : Number.POSITIVE_INFINITY
  // 头部与结尾本身不计入用户预算，否则用户会把预算误解成「正文额度」。
  const overhead = HEADER.length + FOOTER.length + 1

  const kept = []
  const skipped = []
  let used = 0
  for (const skill of list) {
    const cost = skillCost(skill)
    if (used + cost > limit) {
      skipped.push(skill)
      continue
    }
    used += cost
    kept.push(skill)
  }
  if (kept.length === 0) {
    return { text: '', used: 0, skipped, limit }
  }

  const parts = [HEADER]
  kept.forEach((skill, index) => {
    parts.push(renderSkill(skill, index + 1))
    parts.push('')
  })
  if (skipped.length > 0) {
    parts.push(
      `> 另有 ${skipped.length} 条自定义规矩因为长度预算没有载入（${skipped.map(skill => String(skill.name ?? '')).join('、')}）。` +
      '如果它们与本次任务有关，请在回答里提醒用户去设置里精简或调大预算。',
    )
    parts.push('')
  }
  parts.push(FOOTER)
  return { text: parts.join('\n'), used, skipped, limit: limit === Number.POSITIVE_INFINITY ? null : limit, overhead }
}

/**
 * 估算「这一轮会额外读多少字」，供界面显示。
 * @param {object[]} skills 规矩列表。
 * @param {{ budgetChars?: number }} [options] 预算。
 * @returns {{ chars: number, count: number, skipped: number }} 规模。
 */
export function measure (skills, options = {}) {
  const result = composeBlock(skills, options)
  return { chars: [...result.text].length, count: Math.max(0, skills.length - result.skipped.length), skipped: result.skipped.length }
}
