/**
 * 「干什么活」的推断。
 *
 * 用户不想每轮手动选任务类型，所以这里做一路启发式：看用户这句话怎么说，
 * 再叠上这个会话能用哪些工具。结果永远是可解释的（见 explainTask），
 * 界面里的「测算」会把命中的证据一并显示，避免变成一个黑箱。
 *
 * @module dsh-custom-skill/lib/tasks
 */

/**
 * 每个任务类型的判定证据。
 * 正则只写「一眼能判断是这类活」的词，不追求全，追求不误判。
 */
const TASK_SIGNALS = Object.freeze({
  code: [
    /\b(bug|fix|refactor|compile|typescript|javascript|python|function|class|api|regex|stack ?trace)\b/iu,
    /代码|报错|异常|重构|编译|函数|接口|脚本|单元测试|依赖|源码|补丁|合并冲突|类型错误/u,
  ],
  docs: [
    /\b(docx?|word|report|memo|contract|resume|cover letter)\b/iu,
    /文档|报告|公文|合同|简历|方案书|周报|会议纪要|写一份|起草/u,
  ],
  sheet: [
    /\b(xlsx?|excel|csv|spreadsheet|pivot|vlookup|formula|budget|ledger)\b/iu,
    /表格|数据表|透视表|财务报表|对账|台账|统计表|求和|排序/u,
  ],
  slides: [
    /\b(pptx?|powerpoint|slide|deck|presentation|keynote)\b/iu,
    /幻灯片|演示文稿|汇报材料|路演|做一页|讲稿/u,
  ],
  research: [
    /\b(research|survey|compare|investigate|look ?up|find out|latest|news)\b/iu,
    /调研|研究|查一下|查查|搜一下|对比|现状|趋势|资料|了解一下|最新/u,
  ],
  writing: [
    /\b(write|rewrite|polish|translate|copywrite|blog|email|post)\b/iu,
    /写|改写成|润色|翻译|文案|推送|微博|公众号|标题|口播|种草|摘要/u,
  ],
})

/**
 * 从一段用户文本里推断任务类型。
 * @param {string} text 用户这句话。
 * @returns {{ tasks: Set<string>, evidence: Record<string, string> }} 命中的任务类型与证据。
 */
export function inferTasks (text) {
  const tasks = new Set()
  /** @type {Record<string, string>} */
  const evidence = {}
  const haystack = typeof text === 'string' ? text : ''
  if (haystack === '') return { tasks, evidence }
  for (const [id, patterns] of Object.entries(TASK_SIGNALS)) {
    for (const pattern of patterns) {
      const match = haystack.match(pattern)
      if (match !== null) {
        tasks.add(id)
        evidence[id] = match[0]
        break
      }
    }
  }
  return { tasks, evidence }
}

/**
 * 把工具清单折算成任务类型的补充证据。
 *
 * 只在「用到了这类工具」时补一刀，从不因为工具而删掉已有的推断：
 * 一个会话同时挂了表格工具和文档工具很常见，两个类型都留着比猜一个更安全。
 *
 * @param {Iterable<string> | null | undefined} toolNames 可用工具名。
 * @returns {Set<string>} 补充命中的任务类型。
 */
export function tasksFromTools (toolNames) {
  const tasks = new Set()
  if (toolNames === null || toolNames === undefined) return tasks
  for (const raw of toolNames) {
    const name = String(raw ?? '').toLowerCase()
    if (name === '') continue
    if (/xlsx?|sheet|spreadsheet|csv/u.test(name)) tasks.add('sheet')
    if (/docx?|word|document/u.test(name)) tasks.add('docs')
    if (/pptx?|slide|deck/u.test(name)) tasks.add('slides')
    if (/web_search|web_fetch|search/u.test(name)) tasks.add('research')
    if (/write|edit|apply_patch|bash|shell|pwsh/u.test(name)) tasks.add('code')
  }
  return tasks
}

/**
 * 合并两路推断。
 * @param {Set<string>} fromText 文本推断。
 * @param {Set<string>} [fromTools] 工具推断。
 * @returns {{ tasks: Set<string>, evidence: Record<string, string> }} 合并结果。
 */
export function mergeTasks (fromText, fromTools) {
  const tasks = new Set(fromText)
  if (fromTools !== undefined) for (const id of fromTools) tasks.add(id)
  return { tasks, evidence: {} }
}
