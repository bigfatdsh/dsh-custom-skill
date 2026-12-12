/**
 * dsh-custom-skill —— 浏览器半侧（设置页「自定义 Skill」）。
 *
 * 这是插件的门面：用户全部的操作都在这一页完成。
 * 要求它像 DSH 原装的设置页：只用主题 token、只在自己的组件树里渲染、
 * 卸载时把自己加的东西全带走（样式随组件渲染，节点随组件卸载）。
 *
 * 没有构建步骤：宿主页面通过 window.__ModuleLoader__ 提供 React，这里手写 createElement。
 *
 * @module dsh-custom-skill/client
 */
window.__ModuleLoader__.load({
  id: 'dsh-custom-skill',
  factory (require) {
    const React = require('react')
    const { useCallback, useEffect, useMemo, useRef, useState } = React
    const h = React.createElement

    // ══════════════════════════════════════════════════════════════
    // 文案
    // ══════════════════════════════════════════════════════════════
    const DICT = {
      zh: {
        nav: '自定义 Skill',
        title: '自定义 Skill',
        subtitle: '写一次，每次任务开始前自动送到模型面前。它们是行为约束，不是背景资料。',
        badgeBeta: '测试版',
        loading: '正在读取规矩库…',
        loadFailed: '读不到规矩库',
        loadFailedHint: '宿主侧的设置页通道没有响应。模型侧的注入可能仍然正常，但这里改不了东西。',
        retry: '重试',
        crashTitle: '这一页出错了',
        crashHint: '页面本身还在，是插件在这一页渲染时抛了异常。点「重试」可以重来；如果反复出现，把下面这句话发给我。',
        crashUnknown: '未知错误',
        total: '条规矩',
        enabledCount: '条生效',
        chars: '字/轮',
        globalOn: '总开关：开',
        globalOff: '总开关：关',
        globalHintOn: '每次任务都会先读一遍下面的规矩。',
        globalHintOff: '已全部停用：一条都不会送进模型，规矩本身还在。',
        search: '搜索名字或内容',
        add: '新建规矩',
        selfcheck: '自检',
        simulate: '测算',
        more: '更多',
        exportJson: '导出备份',
        importJson: '导入备份',
        stopAll: '全部停用',
        startAll: '全部启用',
        emptyTitle: '还没有规矩',
        emptyHint: '先写一条试试。比如：「每次回答的最后一行，单独加一句“收到”。」',
        emptyCta: '写第一条',
        sample: '用示例规矩开始',
        nothingFound: '没有匹配的规矩',
        nothingFoundHint: '换个词试试，或者清空搜索框。',
        alwaysOn: '每次都带',
        scoped: '按条件带',
        edit: '编辑',
        duplicate: '复制',
        remove: '删除',
        moveUp: '上移',
        moveDown: '下移',
        confirmRemove: '确定删除这条规矩？',
        confirmRemoveYes: '删除',
        confirmRemoveNo: '取消',
        removed: '已删除',
        undo: '撤销',
        restored: '已恢复',
        saved: '已保存',
        saveFailed: '保存失败，改动没有落盘',
        conflict: '别处已经改过这份规矩库，已为你重新读取',
        name: '名字',
        namePlaceholder: '比如：回答结尾加一句“收到”',
        content: '内容',
        contentPlaceholder: '写你希望模型遵守的话。纯文本，写清楚「什么时候做、做什么、不要做什么」效果最好。',
        whenTitle: '什么时候带上它',
        modeAlways: '每次都带',
        modeAlwaysHint: '最简单，也最不容易漏。',
        modeWhen: '满足条件才带',
        modeWhenHint: '只在合适的时候带上，省字数也省得跑偏。',
        conditions: '生效条件',
        conditionsHint: '设了的条件必须全部满足；一组里勾多个是「任意一个」；不设就是「不限」。',
        cModel: '模型',
        cWorkspace: '工作区',
        cPreset: 'Agent 预设',
        cSession: '会话',
        cTask: '任务类型',
        cKeyword: '关键词',
        cActor: '对谁生效',
        actorAny: '主会话和后台都生效',
        actorMain: '只在主会话',
        actorSub: '只在后台小助手',
        addValue: '添加',
        customValue: '自定义…',
        noOptions: '没有可选项，直接输入即可',
        removeTag: '移除',
        charCount: '字',
        cancel: '取消',
        save: '保存',
        saveAndClose: '保存并关闭',
        dirtyHint: '有未保存的修改，再按一次 Esc 才关闭',
        newSkillName: '未命名规矩',
        duplicateSuffix: '副本',
        checking: '正在自检…',
        checkTitle: '本地自检',
        checkHint: '只读、不调模型、不花钱。查的是「存得进、读得出、送得到」。',
        checkRun: '重新自检',
        checkCopy: '复制报告',
        checkCopied: '报告已复制',
        checkPass: '通过',
        checkWarn: '注意',
        checkFail: '不通',
        verdictPass: '全部正常',
        verdictWarn: '能用，有 {n} 处要注意',
        verdictFail: '有 {n} 处不通，需要处理',
        checkNotRun: '还没跑过自检',
        dragHint: '拖动可以调整顺序（越靠上越先被读到）',
        versionsCount: '{n} 个旧版本',
        restoreVersion: '恢复这一版',
        neverUsed: '还没用过',
        usedTimes: '用过 {n} 次',
        justNow: '刚刚',
        hoursAgo: '{n} 小时前',
        daysAgo: '{n} 天前',
        simTitle: '测算这一轮会带上什么',
        simHint: '挑一组条件，看哪些规矩会带上、哪些会漏、为什么。不调模型。',
        simEnv: '当前环境',
        simText: '这一轮用户说的话',
        simTextPlaceholder: '比如：帮我把这份表格的公式修一下',
        simRun: '算一下',
        simIncluded: '会带上',
        simExcluded: '不会带',
        simSkipped: '因预算被截掉',
        simEmpty: '这一轮一条都不会带上。',
        simBlock: '模型实际看到的样子',
        simNone: '（空）',
        simWhy: '为什么',
        rGlobalOff: '总开关关着',
        rDisabled: '这条被停用了',
        rAlways: '每次都带',
        rMatched: '条件全部命中',
        rActorMain: '只在主会话生效',
        rActorSub: '只在后台小助手生效',
        rValueMismatch: '值不符',
        rUnknownEnv: '当前环境不知道这一项，按不带处理',
        rNoKeyword: '这句话里没有关键词',
        rEmptyMessage: '这一轮还没有用户消息',
        rTaskMismatch: '任务类型不符',
        rNoTask: '没推断出任务类型',
        rCondition: '{name}不符',
        cActor: '对谁生效',
        importDone: '已导入 {n} 条',
        importFailed: '导入失败：文件不是这份规矩库的备份',
        exportDone: '已导出',
        storageHint: '存在本机 DSH 目录，不上传任何地方。',
        budgetLabel: '每轮字数预算',
        budgetHint: '全部规矩合计超过预算时，按顺序保留，多出来的会在提示里如实说明。',
        overBudget: '超出预算，这一轮有 {n} 条会被截掉',
        attachOk: '{n} 个会话已挂上',
        attachNone: '还没有会话挂上',
        footerNote: '自检为纯本地检查：不调用模型、不花费额度、不改动任何规矩。',
      },
      en: {
        nav: 'Custom skill',
        title: 'Custom skill',
        subtitle: 'Write once. Before every task, the model reads these rules first. They are behavioural constraints, not background reading.',
        badgeBeta: 'beta',
        loading: 'Reading your rulebook…',
        loadFailed: 'Cannot read the rulebook',
        loadFailedHint: 'The settings channel on the host did not answer. Injection may still work, but nothing can be edited here.',
        retry: 'Retry',
        crashTitle: 'This page crashed',
        crashHint: 'The page itself is fine — the plugin threw while rendering this view. Press Retry; if it keeps happening, send me the message below.',
        crashUnknown: 'Unknown error',
        total: 'rules',
        enabledCount: 'active',
        chars: 'chars/turn',
        globalOn: 'Master switch: on',
        globalOff: 'Master switch: off',
        globalHintOn: 'Every task starts by reading the rules below.',
        globalHintOff: 'All rules are switched off: nothing reaches the model, and nothing is deleted.',
        search: 'Search name or content',
        add: 'New rule',
        selfcheck: 'Self-check',
        simulate: 'Simulate',
        more: 'More',
        exportJson: 'Export backup',
        importJson: 'Import backup',
        stopAll: 'Disable all',
        startAll: 'Enable all',
        emptyTitle: 'No rules yet',
        emptyHint: 'Start with one. For example: “End every answer with the single line: got it.”',
        emptyCta: 'Write the first rule',
        sample: 'Start from an example',
        nothingFound: 'No matching rules',
        nothingFoundHint: 'Try another word, or clear the search box.',
        alwaysOn: 'Always',
        scoped: 'Conditional',
        edit: 'Edit',
        duplicate: 'Duplicate',
        remove: 'Delete',
        moveUp: 'Move up',
        moveDown: 'Move down',
        confirmRemove: 'Delete this rule?',
        confirmRemoveYes: 'Delete',
        confirmRemoveNo: 'Cancel',
        removed: 'Deleted',
        undo: 'Undo',
        restored: 'Restored',
        saved: 'Saved',
        saveFailed: 'Save failed, nothing was written',
        conflict: 'The rulebook changed elsewhere; reloaded for you',
        name: 'Name',
        namePlaceholder: 'e.g. End every answer with “got it”',
        content: 'Content',
        contentPlaceholder: 'Plain text. Say when to apply it, what to do, and what not to do.',
        whenTitle: 'When does it apply',
        modeAlways: 'Always',
        modeAlwaysHint: 'Simplest, and hardest to miss.',
        modeWhen: 'Only when conditions match',
        modeWhenHint: 'Load it only where it belongs: fewer characters and fewer stray instructions.',
        conditions: 'Conditions',
        conditionsHint: 'Every condition you set must match; several values inside one group mean “any of them”; leave a group empty for “any”.',
        cModel: 'Model',
        cWorkspace: 'Workspace',
        cPreset: 'Agent preset',
        cSession: 'Session',
        cTask: 'Task kind',
        cKeyword: 'Keywords',
        cActor: 'Applies to',
        actorAny: 'Main sessions and background agents',
        actorMain: 'Main sessions only',
        actorSub: 'Background agents only',
        addValue: 'Add',
        customValue: 'Custom…',
        noOptions: 'No options here — just type a value',
        removeTag: 'Remove',
        charCount: 'chars',
        cancel: 'Cancel',
        save: 'Save',
        saveAndClose: 'Save and close',
        dirtyHint: 'Unsaved changes — press Esc again to discard',
        newSkillName: 'Untitled rule',
        duplicateSuffix: 'copy',
        checking: 'Running self-check…',
        checkTitle: 'Local self-check',
        checkHint: 'Read-only, no model call, no cost. It checks that rules can be stored, read back, and delivered.',
        checkRun: 'Run again',
        checkCopy: 'Copy report',
        checkCopied: 'Report copied',
        checkPass: 'pass',
        checkWarn: 'note',
        checkFail: 'fail',
        verdictPass: 'All good',
        verdictWarn: 'Usable, {n} thing(s) to look at',
        verdictFail: '{n} problem(s) to fix',
        checkNotRun: 'Self-check has not run yet',
        dragHint: 'Drag to reorder (higher rules are read first)',
        versionsCount: '{n} saved version(s)',
        restoreVersion: 'Restore this version',
        neverUsed: 'Never loaded yet',
        usedTimes: 'Loaded {n}×',
        justNow: 'just now',
        hoursAgo: '{n}h ago',
        daysAgo: '{n}d ago',
        simTitle: 'Simulate what this turn would load',
        simHint: 'Pick a scenario and see which rules load, which do not, and why. No model call.',
        simEnv: 'Environment',
        simText: 'What the user says this turn',
        simTextPlaceholder: 'e.g. Fix the formulas in this spreadsheet',
        simRun: 'Simulate',
        simIncluded: 'Loaded',
        simExcluded: 'Not loaded',
        simSkipped: 'Cut by budget',
        simEmpty: 'Nothing would be loaded this turn.',
        simBlock: 'What the model actually sees',
        simNone: '(empty)',
        simWhy: 'why',
        rGlobalOff: 'Master switch is off',
        rDisabled: 'Rule is switched off',
        rAlways: 'Always included',
        rMatched: 'All conditions matched',
        rActorMain: 'Main sessions only',
        rActorSub: 'Background agents only',
        rValueMismatch: 'value does not match',
        rUnknownEnv: 'this environment value is unknown, so it is treated as no match',
        rNoKeyword: 'the message does not contain the keyword',
        rEmptyMessage: 'no user message yet this turn',
        rTaskMismatch: 'task kind does not match',
        rNoTask: 'no task kind was inferred',
        rCondition: '{name} does not match',
        importDone: 'Imported {n} rule(s)',
        importFailed: 'Import failed: not a backup of this rulebook',
        exportDone: 'Exported',
        storageHint: 'Stored in your local DSH folder. Nothing is uploaded anywhere.',
        budgetLabel: 'Character budget per turn',
        budgetHint: 'When the total exceeds the budget, rules are kept in order and the rest are reported in the prompt instead of being dropped silently.',
        overBudget: 'Over budget: {n} rule(s) would be cut this turn',
        attachOk: '{n} session(s) attached',
        attachNone: 'No session attached yet',
        footerNote: 'The self-check is fully local: it never calls a model, never spends quota, and never modifies a rule.',
      },
    }

    /**
     * 当前界面语言。优先问宿主，问不到就看浏览器。
     * @param {object} ctx 浏览器上下文。
     * @returns {'zh' | 'en'} 语言。
     */
    function currentLang (ctx) {
      try {
        const snapshot = ctx?.locale?.getLocale?.()
        const id = typeof snapshot === 'string'
          ? snapshot
          : (snapshot?.id ?? snapshot?.locale ?? snapshot?.language ?? null)
        if (typeof id === 'string' && id !== '') return id.toLowerCase().startsWith('zh') ? 'zh' : 'en'
      } catch {
        // 落到浏览器语言。
      }
      try {
        const tag = String(navigator?.language ?? navigator?.languages?.[0] ?? '')
        if (tag !== '') return tag.toLowerCase().startsWith('zh') ? 'zh' : 'en'
      } catch {
        // 落到中文。
      }
      return 'zh'
    }

    /**
     * 造一个翻译函数。
     * @param {object} ctx 浏览器上下文。
     * @returns {(key: string, vars?: object) => string} 翻译。
     */
    function makeT (ctx) {
      return (key, vars) => {
        const lang = currentLang(ctx)
        const table = DICT[lang] ?? DICT.zh
        let text = table[key] ?? DICT.zh[key] ?? key
        if (vars !== undefined && vars !== null) {
          for (const [name, value] of Object.entries(vars)) text = text.replaceAll(`{${name}}`, String(value))
        }
        return text
      }
    }

    // ══════════════════════════════════════════════════════════════
    // 通讯
    // ══════════════════════════════════════════════════════════════
    const MOUNT = 'dsh-custom-skill'

    /**
     * 面板 id。侧栏图标（`sidebar.panellist` 的 id）与主面板页（`main` 的 key）
     * 必须完全一致——DSH 的 sidebar 靠这个 id 把主面板切到对应的那一页。
     */
    const PANEL_KEY = 'custom-skill'

    /**
     * 浏览器侧的接口前缀：跟着 document.baseURI 走，反代挂在子路径下也不会错。
     * @returns {string} 形如 `/app/dsh-custom-skill/api/`。
     */
    function apiBase () {
      try {
        return new URL(`${MOUNT}/api/`, document.baseURI).pathname
      } catch {
        return `/${MOUNT}/api/`
      }
    }

    /**
     * 调一次接口。
     * @param {string} path 相对路径。
     * @param {{ method?: string, body?: object }} [init] 请求。
     * @returns {Promise<object>} 解析后的 JSON（永远带 status）。
     */
    async function api (path, init = {}) {
      const response = await fetch(apiBase() + path, {
        method: init.method ?? 'GET',
        headers: init.body === undefined ? {} : { 'content-type': 'application/json' },
        body: init.body === undefined ? undefined : JSON.stringify(init.body),
        credentials: 'same-origin',
        cache: 'no-store',
      })
      let payload = null
      try {
        payload = await response.json()
      } catch {
        payload = { ok: false, error: 'BAD_RESPONSE' }
      }
      return { status: response.status, ...(payload ?? {}) }
    }

    // ══════════════════════════════════════════════════════════════
    // 样式：只用主题 token，颜色全部带兜底；类名统一 cs- 前缀
    // ══════════════════════════════════════════════════════════════
    const CSS = `
.cs-root{--cs-fg:currentColor;--cs-fg2:color-mix(in srgb,currentColor 72%,transparent);--cs-line:color-mix(in srgb,currentColor 16%,transparent);--cs-line2:color-mix(in srgb,currentColor 30%,transparent);--cs-surface:color-mix(in srgb,currentColor 4%,transparent);--cs-surface2:color-mix(in srgb,currentColor 9%,transparent);--cs-brand:#247bbf;--cs-ok:#157347;--cs-warn:#8a5a00;--cs-err:#b3261e;--cs-solid:#ffffff;color:var(--cs-fg);display:flex;flex-direction:column;gap:16px;font-size:13px;line-height:1.55;min-width:0;max-width:100%;box-sizing:border-box}
.cs-root[data-tone="dark"]{--cs-solid:#23262b;--cs-ok:#3fae74;--cs-warn:#c99a3e;--cs-err:#e06a60}
.cs-root[data-tone="dark"] .cs-check-mark{color:#111827}
.cs-root *,.cs-root *::before,.cs-root *::after{box-sizing:border-box}
.cs-root :focus-visible{outline:2px solid var(--cs-brand);outline-offset:2px;border-radius:6px}
.cs-root p{margin:0}
.cs-root h3,.cs-root h4{margin:0;font-size:1em;font-weight:600}
.cs-head{display:flex;flex-direction:column;gap:10px;padding-bottom:14px;border-bottom:1px solid var(--cs-line)}
.cs-title-row{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.cs-title{font-size:17px;font-weight:650;letter-spacing:.1px}
.cs-badge{font-size:11px;padding:1px 7px;border-radius:999px;border:1px solid var(--cs-line);color:var(--cs-fg2);font-weight:500}
.cs-sub{color:var(--cs-fg2);max-width:66ch}
.cs-meta{display:flex;flex-wrap:wrap;gap:8px;align-items:center}
.cs-chip{display:inline-flex;align-items:center;gap:5px;padding:3px 9px;border-radius:999px;background:var(--cs-surface2);border:1px solid var(--cs-line);font-size:12px;color:var(--cs-fg2);white-space:nowrap}
.cs-chip b{color:var(--cs-fg);font-weight:600}
.cs-chip.is-warn{border-color:var(--cs-warn);color:var(--cs-warn)}
.cs-master{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
.cs-switch{position:relative;display:inline-flex;align-items:center;width:38px;height:22px;border-radius:999px;border:1px solid var(--cs-line2);background:var(--cs-surface2);cursor:pointer;padding:0;transition:background .15s ease,border-color .15s ease;flex:none}
.cs-switch[data-on="true"]{background:var(--cs-brand);border-color:var(--cs-brand)}
.cs-switch::after{content:"";position:absolute;top:2px;left:2px;width:16px;height:16px;border-radius:50%;background:#fff;box-shadow:0 1px 2px rgba(0,0,0,.25);transition:transform .15s ease}
.cs-switch[data-on="true"]::after{transform:translateX(16px)}
.cs-switch[disabled]{opacity:.5;cursor:not-allowed}
.cs-master-hint{color:var(--cs-fg2);font-size:12px}
.cs-toolbar{display:flex;gap:8px;align-items:center;flex-wrap:wrap}
.cs-search{flex:1 1 200px;min-width:140px;display:flex;align-items:center;gap:6px;border:1px solid var(--cs-line);border-radius:8px;padding:0 9px;background:var(--cs-surface)}
.cs-search input{flex:1;min-width:0;border:0;background:transparent;color:inherit;font:inherit;padding:7px 0;outline:none}
.cs-btn{display:inline-flex;align-items:center;gap:6px;border:1px solid var(--cs-line);background:var(--cs-surface);color:inherit;font:inherit;padding:6px 11px;border-radius:8px;cursor:pointer;white-space:nowrap;transition:background .12s ease,border-color .12s ease}
.cs-btn:hover:not([disabled]){background:var(--cs-surface2);border-color:var(--cs-line2)}
.cs-btn[disabled]{opacity:.5;cursor:not-allowed}
.cs-btn.is-primary{background:var(--cs-brand);border-color:var(--cs-brand);color:#fff}
.cs-btn.is-primary:hover:not([disabled]){filter:brightness(1.06);background:var(--cs-brand)}
.cs-btn.is-danger{color:var(--cs-err);border-color:var(--cs-err)}
.cs-btn.is-danger:hover:not([disabled]){background:var(--cs-err);color:#fff;border-color:var(--cs-err)}
.cs-btn.is-ghost{border-color:transparent;background:transparent;padding:4px 7px}
.cs-btn.is-ghost:hover:not([disabled]){background:var(--cs-surface2)}
.cs-btn.is-icon{padding:4px 7px}
.cs-menu{position:relative}
.cs-menu-list{position:absolute;right:0;top:calc(100% + 6px);z-index:40;min-width:170px;display:flex;flex-direction:column;padding:5px;border-radius:10px;border:1px solid var(--cs-line2);background:var(--dsw-alias-bg-overlay,var(--cs-surface));box-shadow:0 10px 28px rgba(0,0,0,.18)}
.cs-menu-item{border:0;background:transparent;color:inherit;font:inherit;text-align:left;padding:7px 9px;border-radius:7px;cursor:pointer}
.cs-menu-item:hover{background:var(--cs-surface2)}
.cs-banner{display:flex;gap:10px;align-items:flex-start;padding:10px 12px;border-radius:9px;border:1px solid var(--cs-line);background:var(--cs-surface2)}
.cs-banner.is-error{border-color:var(--cs-err);color:var(--cs-err)}
.cs-banner.is-warn{border-color:var(--cs-warn)}
.cs-banner-body{flex:1;min-width:0;display:flex;flex-direction:column;gap:4px}
.cs-list{display:flex;flex-direction:column;gap:9px}
.cs-card{display:flex;flex-direction:column;gap:8px;padding:11px 12px;border:1px solid var(--cs-line);border-radius:11px;background:var(--cs-surface);transition:border-color .12s ease,box-shadow .12s ease}
.cs-card:hover{border-color:var(--cs-line2)}
.cs-card[data-off="true"]{opacity:.62}
.cs-card-top{display:flex;align-items:center;gap:9px;min-width:0}
.cs-card-name{font-weight:600;min-width:0;flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.cs-card-actions{display:flex;align-items:center;gap:2px;flex:none}
.cs-card-body{color:var(--cs-fg2);font-size:12.5px;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;white-space:pre-wrap;word-break:break-word}
.cs-card-foot{display:flex;flex-wrap:wrap;gap:6px;align-items:center}
.cs-tag{font-size:11.5px;padding:2px 8px;border-radius:6px;background:var(--cs-surface2);border:1px solid var(--cs-line);color:var(--cs-fg2);max-width:280px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.cs-tag.is-brand{border-color:var(--cs-brand);color:var(--cs-brand)}
.cs-tag.is-muted{opacity:.75}
.cs-confirm{display:flex;gap:8px;align-items:center;flex-wrap:wrap;padding:8px 10px;border-radius:8px;border:1px solid var(--cs-err);background:var(--cs-surface2);font-size:12.5px}
.cs-empty{display:flex;flex-direction:column;align-items:center;gap:9px;padding:36px 16px;text-align:center;border:1px dashed var(--cs-line2);border-radius:12px}
.cs-empty-title{font-size:15px;font-weight:600}
.cs-empty-hint{color:var(--cs-fg2);max-width:52ch}
.cs-empty-art{width:56px;height:56px;opacity:.9}
.cs-scrim{position:fixed;inset:0;z-index:60;background:rgba(0,0,0,.36);display:flex;align-items:center;justify-content:center;padding:18px}
.cs-dialog{width:min(760px,100%);max-height:min(88vh,860px);display:flex;flex-direction:column;border-radius:14px;border:1px solid var(--cs-line2);background:var(--dsw-alias-bg-overlay,var(--cs-surface));color:var(--cs-fg);box-shadow:0 24px 60px rgba(0,0,0,.3);overflow:hidden}
.cs-dialog-head{display:flex;align-items:center;gap:9px;padding:12px 14px;border-bottom:1px solid var(--cs-line);flex:none}
.cs-dialog-title{font-weight:650;flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.cs-dialog-body{padding:13px 14px;overflow:auto;display:flex;flex-direction:column;gap:13px}
.cs-dialog-foot{display:flex;align-items:center;gap:8px;padding:11px 14px;border-top:1px solid var(--cs-line);flex:none;flex-wrap:wrap}
.cs-dialog-foot .cs-spacer{flex:1}
.cs-field{display:flex;flex-direction:column;gap:6px}
.cs-label{font-size:12px;font-weight:600;color:var(--cs-fg2);display:flex;align-items:center;gap:6px;justify-content:space-between}
.cs-input,.cs-textarea,.cs-select{border:1px solid var(--cs-line);border-radius:8px;background:var(--cs-surface2);color:inherit;font:inherit;padding:8px 10px;width:100%;min-width:0}
.cs-input:focus,.cs-textarea:focus,.cs-select:focus{border-color:var(--cs-brand);outline:none}
.cs-textarea{resize:vertical;min-height:150px;line-height:1.6;font-family:inherit}
.cs-mono{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:12px;white-space:pre-wrap;word-break:break-word;max-height:320px;overflow:auto;padding:10px 11px;border-radius:9px;border:1px solid var(--cs-line);background:var(--cs-surface2);margin:0}
.cs-radio-row{display:flex;flex-direction:column;gap:7px}
.cs-radio{display:flex;gap:8px;align-items:flex-start;padding:9px 10px;border:1px solid var(--cs-line);border-radius:9px;cursor:pointer;background:var(--cs-surface)}
.cs-radio[data-active="true"]{border-color:var(--cs-brand);background:var(--cs-surface2)}
.cs-radio input{margin:3px 0 0;accent-color:var(--cs-brand)}
.cs-radio-text{display:flex;flex-direction:column;gap:2px;min-width:0}
.cs-radio-text small{color:var(--cs-fg2);font-size:11.5px}
.cs-cond{display:flex;flex-direction:column;gap:5px;padding:9px 10px;border:1px solid var(--cs-line);border-radius:9px}
.cs-cond-head{display:flex;align-items:center;gap:8px}
.cs-cond-name{font-size:12px;font-weight:600;color:var(--cs-fg2);flex:none;min-width:76px}
.cs-chips{display:flex;flex-wrap:wrap;gap:5px;align-items:center;flex:1;min-width:0}
.cs-chip-in{display:inline-flex;align-items:center;gap:4px;padding:2px 4px 2px 8px;border-radius:6px;border:1px solid var(--cs-brand);color:var(--cs-brand);font-size:11.5px;max-width:100%}
.cs-chip-in span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:220px}
.cs-chip-x{border:0;background:transparent;color:inherit;cursor:pointer;font:inherit;line-height:1;padding:1px 4px;border-radius:4px}
.cs-chip-x:hover{background:var(--cs-surface2)}
.cs-pop{position:relative;flex:none}
.cs-pop-list{position:absolute;right:0;top:calc(100% + 5px);z-index:45;min-width:210px;max-width:min(340px,80vw);max-height:230px;overflow:auto;padding:5px;border-radius:9px;border:1px solid var(--cs-line2);background:var(--dsw-alias-bg-overlay,var(--cs-surface));box-shadow:0 12px 30px rgba(0,0,0,.2);display:flex;flex-direction:column;gap:3px}
.cs-pop-item{display:flex;align-items:center;gap:6px;border:0;background:transparent;color:inherit;font:inherit;text-align:left;padding:6px 8px;border-radius:6px;cursor:pointer;word-break:break-all}
.cs-pop-item:hover{background:var(--cs-surface2)}
.cs-pop-item[data-on="true"]{color:var(--cs-brand);font-weight:600}
.cs-pop-empty{color:var(--cs-fg2);font-size:12px;padding:6px 8px}
.cs-pop-custom{display:flex;gap:5px;padding:4px;border-top:1px solid var(--cs-line);margin-top:3px}
.cs-pop-custom input{flex:1;min-width:0;border:1px solid var(--cs-line);border-radius:6px;background:var(--cs-surface2);color:inherit;font:inherit;padding:5px 7px;font-size:12px}
.cs-count{font-size:11.5px;color:var(--cs-fg2);font-variant-numeric:tabular-nums}
.cs-count.is-over{color:var(--cs-err);font-weight:600}
.cs-note{color:var(--cs-fg2);font-size:12px}
.cs-check-list{display:flex;flex-direction:column;gap:6px}
.cs-check{display:flex;gap:9px;align-items:flex-start;padding:8px 10px;border-radius:8px;border:1px solid var(--cs-line);background:var(--cs-surface)}
.cs-check-mark{flex:none;width:18px;height:18px;border-radius:50%;display:inline-flex;align-items:center;justify-content:center;font-size:11px;font-weight:700;color:#fff;margin-top:1px}
.cs-check[data-level="pass"] .cs-check-mark{background:var(--cs-ok)}
.cs-check[data-level="warn"] .cs-check-mark{background:var(--cs-warn)}
.cs-check[data-level="fail"] .cs-check-mark{background:var(--cs-err)}
.cs-check-body{display:flex;flex-direction:column;gap:2px;min-width:0}
.cs-check-title{font-weight:600}
.cs-check-detail{color:var(--cs-fg2);font-size:12px;word-break:break-word}
.cs-panel{display:flex;flex-direction:column;gap:11px;padding:12px;border:1px solid var(--cs-line2);border-radius:11px;background:var(--cs-surface)}
.cs-panel-head{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.cs-panel-title{font-weight:650;flex:1;min-width:0}
.cs-grid2{display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:9px}
.cs-result{display:flex;flex-direction:column;gap:7px}
.cs-result-row{display:flex;gap:8px;align-items:baseline;font-size:12.5px;padding:5px 0;border-bottom:1px dashed var(--cs-line)}
.cs-result-row:last-child{border-bottom:0}
.cs-result-name{font-weight:600;flex:none;max-width:40%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.cs-result-why{color:var(--cs-fg2);min-width:0;word-break:break-word}
.cs-toast{position:fixed;left:50%;bottom:26px;transform:translateX(-50%);z-index:80;display:flex;align-items:center;gap:10px;padding:9px 13px;border-radius:10px;border:1px solid var(--cs-line2);background:var(--dsw-alias-bg-overlay,var(--cs-surface));color:var(--cs-fg);box-shadow:0 12px 34px rgba(0,0,0,.22);font-size:12.5px;max-width:min(90vw,560px)}
.cs-toast button{border:0;background:transparent;color:var(--cs-brand);font:inherit;font-weight:600;cursor:pointer;padding:0 2px}
.cs-skel{height:64px;border-radius:11px;border:1px solid var(--cs-line);background:linear-gradient(90deg,var(--cs-surface2),transparent,var(--cs-surface2));background-size:220% 100%;animation:cs-shimmer 1.3s linear infinite}
@keyframes cs-shimmer{from{background-position:180% 0}to{background-position:-60% 0}}
@media (prefers-reduced-motion:reduce){.cs-skel{animation:none}.cs-switch::after{transition:none}}
@media (max-width:720px){.cs-root{gap:13px}.cs-title{font-size:16px}.cs-dialog{max-height:92vh}.cs-cond-head{flex-wrap:wrap}.cs-cond-name{min-width:0}.cs-scrim{padding:8px}}

/* ── 主题安全层 ─────────────────────────────────────────────────────
   上一版的教训：拿 var(--dsw-alias-xxx, 兜底) 猜主题 token 名，猜错就塌成
   透明底 + 继承字色，浅色主题下直接白底白字。
   这里改成两条铁律：
     1. 文本、分隔线、底色一律从 currentColor 派生 —— 宿主给什么颜色就跟着走，
        深色/浅色/跟随系统天然都对，结构上不可能出现同色叠同色；
     2. 只有「实心表面」与三个状态色是固定值，深浅两套挂在 data-tone 上，
        由组件挂载时用 getComputedStyle 实测后打标（见 useTone）。
   三个状态色只用于边线、圆点、徽标填充，绝不拿来当正文颜色。 */
.cs-drag{cursor:grab;color:var(--cs-fg2);font-size:13px;line-height:1;flex:none;user-select:none;padding:0 1px}
.cs-drag:active{cursor:grabbing}
.cs-card[data-dragging="true"]{opacity:.45}
.cs-card[data-drop="true"]{border-color:var(--cs-brand);box-shadow:inset 0 0 0 1px var(--cs-brand)}
.cs-btn.is-danger{color:inherit;border-color:var(--cs-err)}
.cs-btn.is-danger:hover:not([disabled]){background:var(--cs-err);border-color:var(--cs-err);color:#fff}
.cs-banner.is-error{color:inherit;border-color:var(--cs-err)}
.cs-chip.is-warn{color:inherit;border-color:var(--cs-warn)}
.cs-tag.is-brand{color:inherit;border-color:color-mix(in srgb,currentColor 45%,transparent)}
.cs-chip-in{color:inherit;border-color:color-mix(in srgb,currentColor 55%,transparent)}
.cs-dialog{background:var(--cs-solid);color:var(--cs-fg)}
.cs-menu-list,.cs-pop-list,.cs-toast{background:var(--cs-solid);color:var(--cs-fg)}
.cs-root.cs-page{padding:18px 20px 24px;gap:14px;min-height:100%}
.cs-page-head{display:flex;align-items:center;gap:10px;flex-wrap:wrap;padding-bottom:12px;border-bottom:1px solid var(--cs-line);flex:none}
.cs-page-title{font-size:16px;font-weight:650;letter-spacing:.1px}
.cs-page .cs-sheet-body{padding:0;overflow:visible;flex:1;min-height:0}
.cs-side-icon{display:inline-flex;align-items:center;justify-content:center;color:inherit;line-height:0;vertical-align:middle;flex:none}
.cs-side-icon>svg{display:block}
.cs-side-icon[data-active="false"]{opacity:.72}
`

    // ══════════════════════════════════════════════════════════════
    // 小工具
    // ══════════════════════════════════════════════════════════════

    /**
     * 造一个 id（客户端侧，仅用于新增时的临时对象）。
     * @returns {string} id。
     */
    function draftId () {
      return `cs_${Math.random().toString(36).slice(2, 10)}`
    }

    /**
     * 深拷贝。
     * @param {object} value 值。
     * @returns {object} 拷贝。
     */
    function clone (value) {
      if (value === undefined || value === null) return value
      try {
        return structuredClone(value)
      } catch {
        return JSON.parse(JSON.stringify(value))
      }
    }

    /**
     * 字数（按码点算，中文一个字算一个）。
     * @param {string} text 文本。
     * @returns {number} 数量。
     */
    function charCount (text) {
      return text === undefined || text === null ? 0 : [...String(text)].length
    }

    /** 条件键与文案 key 的对应。顺序即编辑弹窗里的顺序。 */
    const CONDITION_META = [
      { key: 'models', label: 'cModel' },
      { key: 'workspaces', label: 'cWorkspace' },
      { key: 'presets', label: 'cPreset' },
      { key: 'sessions', label: 'cSession' },
      { key: 'tasks', label: 'cTask' },
      { key: 'keywords', label: 'cKeyword' },
    ]

    /**
     * 把宿主给的目录项统一成 `{ value, label }`。
     * 目录里既可能是字符串，也可能是 `{ id, label }` 对象——两种都收。
     * @param {unknown} list 目录项。
     * @returns {Array<{ value: string, label: string }>} 选项。
     */
    function toOptions (list) {
      if (!Array.isArray(list)) return []
      const out = []
      for (const item of list) {
        const value = typeof item === 'string' ? item : String(item?.id ?? '')
        if (value === '') continue
        out.push({ value, label: typeof item === 'string' ? item : String(item?.label ?? value) })
      }
      return out
    }

    /**
     * 把命中统计翻成一句人话。
     * @param {{ uses?: number, lastUsedAt?: string | null } | null | undefined} stat 统计。
     * @param {Function} t 翻译。
     * @returns {string} 文案。
     */
    function usageText (stat, t) {
      const uses = Number(stat?.uses ?? 0)
      if (!Number.isFinite(uses) || uses <= 0) return t('neverUsed')
      const raw = typeof stat?.lastUsedAt === 'string' ? Date.parse(stat.lastUsedAt) : Number.NaN
      if (Number.isNaN(raw)) return t('usedTimes', { n: uses })
      const diff = Date.now() - raw
      const hour = 3600000
      const day = 86400000
      const when = diff < hour
        ? t('justNow')
        : diff < day
          ? t('hoursAgo', { n: Math.max(1, Math.round(diff / hour)) })
          : t('daysAgo', { n: Math.max(1, Math.round(diff / day)) })
      return `${t('usedTimes', { n: uses })} · ${when}`
    }

    /**
     * 插槽错误边界。
     *
     * 硬约束（0.1.5 事故换来的）：DSH 的插槽组件一旦在渲染中抛错，条目不会消失，
     * 而是被折叠成 `active: false`——用户看到的是「这一页凭空没了」。
     * 任何贡献进插槽的组件都必须包在这里面，最坏情况是显示「出错了」，不是静默消失。
     */
    class SlotBoundary extends React.Component {
      constructor (props) {
        super(props)
        this.state = { failed: false, message: '' }
      }

      static getDerivedStateFromError (error) {
        return { failed: true, message: error instanceof Error ? error.message : String(error) }
      }

      componentDidCatch (error) {
        // 控制台留证据，页面上给用户一句人话。
        console.warn('[custom-skill] UI crashed:', error)
      }

      render () {
        if (this.state.failed !== true) return this.props.children
        return typeof this.props.fallback === 'function'
          ? this.props.fallback(this.state.message)
          : null
      }
    }

    /**
     * 把一个插槽组件包上错误边界，并提供「重试」。
     * @param {Function} Component 插槽组件。
     * @param {Function} t 翻译函数。
     * @returns {Function} 包装后的组件。
     */
    function guarded (Component, t) {
      return function GuardedSlot (props) {
        const [attempt, setAttempt] = useState(0)
        const fallback = (message) => h('section', { className: 'cs-root', 'data-tone': 'light' },
          h('style', {}, CSS),
          h('div', { className: 'cs-banner is-error' },
            h('div', { className: 'cs-banner-body' },
              h('strong', {}, t('crashTitle')),
              h('span', {}, t('crashHint')),
              h('span', { className: 'cs-check-detail' }, message === '' ? t('crashUnknown') : message),
            ),
            h('button', {
              type: 'button',
              className: 'cs-btn',
              onClick: () => setAttempt(attempt + 1),
            }, t('retry')),
          ),
        )
        // key 变化会重建边界，等于「重试」时清掉失败状态。
        return h(SlotBoundary, { key: attempt, fallback }, h(Component, props))
      }
    }

    /**
     * 把「为什么没带上」翻成人话。
     * @param {object} entry 判定结果。
     * @param {Function} t 翻译。
     * @returns {string} 说明。
     */
    function reasonText (entry, t) {
      const reason = String(entry?.reason ?? '')
      if (reason === 'GLOBAL_OFF') return t('rGlobalOff')
      if (reason === 'DISABLED') return t('rDisabled')
      if (reason === 'ALWAYS') return t('rAlways')
      if (reason === 'MATCHED') return t('rMatched')
      if (reason === 'ACTOR_MISMATCH') return t('rActorMain')
      if (reason.startsWith('CONDITION:')) {
        const key = reason.slice('CONDITION:'.length)
        const meta = CONDITION_META.find(item => item.key === key)
        const head = meta === undefined ? key : t(meta.label)
        if (entry?.detail === 'UNKNOWN_ENV') return `${head}：${t('rUnknownEnv')}`
        if (entry?.detail === 'NO_KEYWORD') return `${head}：${t('rNoKeyword')}`
        if (entry?.detail === 'EMPTY_MESSAGE') return `${head}：${t('rEmptyMessage')}`
        if (entry?.detail === 'TASK_MISMATCH') return `${head}：${t('rTaskMismatch')}`
        if (entry?.detail === 'VALUE_MISMATCH') return `${head}：${t('rValueMismatch')}`
        return head
      }
      return reason
    }

    // ══════════════════════════════════════════════════════════════
    // 组件
    // ══════════════════════════════════════════════════════════════

    /**
     * 开关。
     * @param {{ checked: boolean, onChange: (next: boolean) => void, label: string, disabled?: boolean }} props 属性。
     * @returns {object} 元素。
     */
    function Toggle (props) {
      return h('button', {
        type: 'button',
        className: 'cs-switch',
        role: 'switch',
        'aria-checked': props.checked === true,
        'aria-label': props.label,
        title: props.label,
        'data-on': props.checked === true ? 'true' : 'false',
        disabled: props.disabled === true,
        onClick: () => props.onChange(props.checked !== true),
      })
    }

    /**
     * 标签选择器：点开列出现有值，也可以自己输入。
     * @param {object} props 属性。
     * @returns {object} 元素。
     */
    function ConditionRow (props) {
      const { t, value, options, onChange, labelKey } = props
      const [open, setOpen] = useState(false)
      const [draft, setDraft] = useState('')
      const [custom, setCustom] = useState('')
      const boxRef = useRef(null)

      useEffect(() => {
        if (!open) return () => {}
        const onDoc = (event) => {
          if (boxRef.current !== null && !boxRef.current.contains(event.target)) setOpen(false)
        }
        const onKey = (event) => {
          if (event.key === 'Escape') setOpen(false)
        }
        document.addEventListener('mousedown', onDoc)
        document.addEventListener('keydown', onKey)
        return () => {
          document.removeEventListener('mousedown', onDoc)
          document.removeEventListener('keydown', onKey)
        }
      }, [open])

      const picked = new Set(value)
      const visible = options.filter(option => {
        if (picked.has(option.value)) return true
        if (draft.trim() === '') return true
        return option.label.toLowerCase().includes(draft.trim().toLowerCase()) || option.value.toLowerCase().includes(draft.trim().toLowerCase())
      })

      const add = (raw) => {
        const text = String(raw ?? '').trim()
        if (text === '' || picked.has(text)) return
        onChange([...value, text])
        setCustom('')
      }
      const remove = (raw) => onChange(value.filter(item => item !== raw))

      return h('div', { className: 'cs-cond' },
        h('div', { className: 'cs-cond-head' },
          h('span', { className: 'cs-cond-name' }, t(labelKey)),
          h('div', { className: 'cs-chips' },
            value.length === 0
              ? h('span', { className: 'cs-note' }, t('conditionsHint').split('；')[0])
              : value.map(item => {
                const picked = options.find(option => option.value === item)
                return h('span', { className: 'cs-chip-in', key: item },
                  h('span', { title: item }, picked === undefined ? item : picked.label),
                  h('button', {
                    type: 'button',
                    className: 'cs-chip-x',
                    'aria-label': t('removeTag'),
                    onClick: () => remove(item),
                  }, '×'))
              }),
          ),
          h('div', { className: 'cs-pop', ref: boxRef },
            h('button', {
              type: 'button',
              className: 'cs-btn is-ghost',
              'aria-expanded': open,
              onClick: () => setOpen(!open),
            }, '+ ' + t('addValue')),
            open
              ? h('div', { className: 'cs-pop-list' },
                h('input', {
                  className: 'cs-input',
                  style: { marginBottom: '3px' },
                  placeholder: t('search'),
                  value: draft,
                  autoFocus: true,
                  onChange: (event) => setDraft(event.target.value),
                  onKeyDown: (event) => {
                    if (event.key === 'Enter') {
                      event.preventDefault()
                      add(draft)
                      setDraft('')
                    }
                  },
                }),
                visible.length === 0 ? h('div', { className: 'cs-pop-empty' }, t('noOptions')) : null,
                visible.map(option => h('button', {
                  type: 'button',
                  key: option.value,
                  className: 'cs-pop-item',
                  'data-on': picked.has(option.value) ? 'true' : 'false',
                  onClick: () => (picked.has(option.value) ? remove(option.value) : add(option.value)),
                }, h('span', { style: { flex: '1' } }, option.label), picked.has(option.value) ? h('span', {}, '✓') : null)),
                h('div', { className: 'cs-pop-custom' },
                  h('input', {
                    placeholder: t('customValue'),
                    value: custom,
                    onChange: (event) => setCustom(event.target.value),
                    onKeyDown: (event) => {
                      if (event.key !== 'Enter') return
                      event.preventDefault()
                      add(custom)
                      setDraft('')
                    },
                  }),
                  h('button', { type: 'button', className: 'cs-btn', onClick: () => { add(custom); setDraft('') } }, t('addValue')),
                ),
              )
              : null,
          ),
        ),
      )
    }

    /**
     * 编辑弹窗。
     * @param {object} props 属性。
     * @returns {object} 元素。
     */
    function EditorDialog (props) {
      const { t, draft, setDraft, catalog, meta, onCancel, onSave, saving, isNew } = props
      const [touched, setTouched] = useState(false)
      const [warned, setWarned] = useState(false)
      const rootRef = useRef(null)

      useEffect(() => {
        const onKey = (event) => {
          if (event.key === 'Tab') {
            // 焦点圈在弹窗里：键盘用户不该按着 Tab 跑到背后的页面上。
            const root = rootRef.current
            const focusables = root === null || root === undefined
              ? []
              : [...root.querySelectorAll('button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])')]
            if (focusables.length > 0) {
              const first = focusables[0]
              const last = focusables[focusables.length - 1]
              if (event.shiftKey && (document.activeElement === first || document.activeElement === root)) {
                event.preventDefault()
                last.focus()
              } else if (!event.shiftKey && document.activeElement === last) {
                event.preventDefault()
                first.focus()
              }
            }
          }
          if (event.key === 'Escape') {
            event.stopPropagation()
            if (touched && !warned) {
              setWarned(true)
              return
            }
            onCancel()
          }
          if ((event.metaKey || event.ctrlKey) && event.key === 's') {
            event.preventDefault()
            onSave()
          }
        }
        document.addEventListener('keydown', onKey)
        return () => document.removeEventListener('keydown', onKey)
      }, [touched, warned, onCancel, onSave])

      useEffect(() => {
        const node = rootRef.current?.querySelector('input,textarea')
        node?.focus()
      }, [])

      const patch = (part) => {
        setTouched(true)
        setDraft(current => ({ ...current, ...part }))
      }
      const patchScope = (key, next) => {
        setTouched(true)
        setDraft(current => ({ ...current, scope: { ...current.scope, [key]: next } }))
      }

      const options = useMemo(() => ({
        models: toOptions(catalog?.models),
        workspaces: toOptions(catalog?.workspaces),
        presets: toOptions(catalog?.presets),
        sessions: (Array.isArray(catalog?.sessions) ? catalog.sessions : []).map(item => {
          const id = String(item?.id ?? '')
          const group = String(item?.group ?? '')
          const live = item?.live === true
          const title = String(item?.title ?? '')
          const head = title !== '' ? title : `未命名会话 · ${id.slice(-4)}`
          return { value: id, label: `${group === '' ? '' : `${group} · `}${head}${live ? '（当前）' : ''}` }
        }).filter(item => item.value !== ''),
        tasks: toOptions((meta?.tasks ?? []).map(kind => ({
          id: kind.id,
          label: currentLang(props.ctx) === 'en' ? kind.en : kind.zh,
        }))),
        keywords: [],
      }), [catalog, meta, props.ctx])

      const contentLength = charCount(draft.content)
      const maxContent = meta?.limits?.maxContent ?? 20000

      return h('div', {
        className: 'cs-scrim',
        onMouseDown: (event) => {
          if (event.target === event.currentTarget) onCancel()
        },
      },
      h('div', {
        className: 'cs-dialog',
        role: 'dialog',
        'aria-modal': 'true',
        'aria-label': isNew ? t('add') : t('edit'),
        ref: rootRef,
      },
      h('div', { className: 'cs-dialog-head' },
        h('strong', { className: 'cs-dialog-title' }, (draft.name || t('newSkillName'))),
        h('button', { type: 'button', className: 'cs-btn is-ghost is-icon', 'aria-label': t('cancel'), onClick: onCancel }, '✕'),
      ),
      h('div', { className: 'cs-dialog-body' },
        h('label', { className: 'cs-field' },
          h('span', { className: 'cs-label' }, h('span', {}, t('name')), h('span', { className: 'cs-count' }, `${charCount(draft.name)}/${meta?.limits?.maxName ?? 80}`)),
          h('input', {
            className: 'cs-input',
            value: draft.name,
            placeholder: t('namePlaceholder'),
            maxLength: meta?.limits?.maxName ?? 80,
            onChange: (event) => patch({ name: event.target.value }),
          }),
        ),
        h('label', { className: 'cs-field' },
          h('span', { className: 'cs-label' },
            h('span', {}, t('content')),
            h('span', { className: 'cs-count' + (contentLength > maxContent ? ' is-over' : '') }, `${contentLength}/${maxContent}`),
          ),
          h('textarea', {
            className: 'cs-textarea',
            value: draft.content,
            placeholder: t('contentPlaceholder'),
            rows: 8,
            onChange: (event) => patch({ content: event.target.value }),
          }),
        ),
        h('div', { className: 'cs-field' },
          h('span', { className: 'cs-label' }, h('span', {}, t('whenTitle'))),
          h('div', { className: 'cs-radio-row' },
            h('label', { className: 'cs-radio', 'data-active': draft.mode !== 'when' ? 'true' : 'false' },
              h('input', { type: 'radio', name: 'cs-mode', checked: draft.mode !== 'when', onChange: () => patch({ mode: 'always' }) }),
              h('span', { className: 'cs-radio-text' }, h('span', {}, t('modeAlways')), h('small', {}, t('modeAlwaysHint'))),
            ),
            h('label', { className: 'cs-radio', 'data-active': draft.mode === 'when' ? 'true' : 'false' },
              h('input', { type: 'radio', name: 'cs-mode', checked: draft.mode === 'when', onChange: () => patch({ mode: 'when' }) }),
              h('span', { className: 'cs-radio-text' }, h('span', {}, t('modeWhen')), h('small', {}, t('modeWhenHint'))),
            ),
          ),
        ),
        h('div', { className: 'cs-field' },
          h('span', { className: 'cs-label' }, h('span', {}, t('cActor'))),
          h('select', {
            className: 'cs-select',
            value: draft.actor ?? 'any',
            onChange: (event) => patch({ actor: event.target.value }),
          },
          h('option', { value: 'any' }, t('actorAny')),
          h('option', { value: 'main' }, t('actorMain')),
          h('option', { value: 'sub' }, t('actorSub')),
          ),
        ),
        draft.mode === 'when'
          ? h('div', { className: 'cs-field' },
            h('span', { className: 'cs-label' }, h('span', {}, t('conditions'))),
            h('span', { className: 'cs-note' }, t('conditionsHint')),
            CONDITION_META.map(item => h(ConditionRow, {
              key: item.key,
              t,
              labelKey: item.label,
              value: Array.isArray(draft.scope?.[item.key]) ? draft.scope[item.key] : [],
              options: options[item.key] ?? [],
              onChange: (next) => patchScope(item.key, next),
            })),
          )
          : null,
      ),
      h('div', { className: 'cs-dialog-foot' },
        h('span', { className: 'cs-note' }, warned ? t('dirtyHint') : ''),
        h('span', { className: 'cs-spacer' }),
        h('button', { type: 'button', className: 'cs-btn', onClick: onCancel }, t('cancel')),
        h('button', {
          type: 'button',
          className: 'cs-btn is-primary',
          disabled: saving || charCount(draft.name) === 0 || charCount(draft.content) === 0,
          onClick: onSave,
        }, t('save')),
      ),
      ))
    }

    /**
     * 自检面板。
     * @param {object} props 属性。
     * @returns {object} 元素。
     */
    function SelfCheckPanel (props) {
      const { t, report, running, onRun, onClose, onCopy } = props
      const verdict = report?.verdict ?? 'pass'
      const verdictKey = verdict === 'fail' ? 'fail' : verdict === 'warn' ? 'warn' : 'pass'
      const summary = report?.summary ?? { warn: 0, fail: 0, pass: 0 }
      const headline = verdict === 'fail'
        ? t('verdictFail', { n: summary.fail })
        : verdict === 'warn'
          ? t('verdictWarn', { n: summary.warn })
          : t('verdictPass')

      return h('section', { className: 'cs-panel', 'aria-label': t('checkTitle') },
        h('div', { className: 'cs-panel-head' },
          h('strong', { className: 'cs-panel-title' }, t('checkTitle')),
          h('span', { className: 'cs-chip', 'data-level': verdictKey }, h('b', {}, verdictKey === 'fail' ? '✕' : verdictKey === 'warn' ? '!' : '✓'), headline),
          h('button', { type: 'button', className: 'cs-btn', onClick: onRun, disabled: running }, running ? t('checking') : t('checkRun')),
          h('button', { type: 'button', className: 'cs-btn is-ghost', onClick: onCopy, disabled: report === null }, t('checkCopy')),
          h('button', { type: 'button', className: 'cs-btn is-ghost is-icon', 'aria-label': t('cancel'), onClick: onClose }, '✕'),
        ),
        h('span', { className: 'cs-note' }, t('checkHint')),
        report === null
          ? h('span', { className: 'cs-note' }, t('checkNotRun'))
          : h('div', { className: 'cs-check-list' },
            report.checks.map(item => h('div', { className: 'cs-check', key: item.id, 'data-level': item.level },
              h('span', { className: 'cs-check-mark' }, item.level === 'pass' ? '✓' : item.level === 'warn' ? '!' : '✕'),
              h('span', { className: 'cs-check-body' },
                h('span', { className: 'cs-check-title' }, item.title),
                h('span', { className: 'cs-check-detail' }, item.detail),
              ),
            )),
          ),
      )
    }

    /**
     * 单选下拉（自绘，不用 <datalist>）。
     *
     * 上一版用 `input + datalist`：不点、不输入就一个候选都看不见，连下拉箭头都没有，
     * 于是"候选只有当前会话那一个"看起来像"根本没得选"。这里换成明确可点的列表。
     *
     * @param {object} props 属性。
     * @returns {object} 元素。
     */
    function Picker (props) {
      const { t, label, value, options, onChange, placeholder } = props
      const [open, setOpen] = useState(false)
      const boxRef = useRef(null)
      useEffect(() => {
        if (!open) return () => {}
        const onDoc = (event) => {
          if (boxRef.current !== null && !boxRef.current.contains(event.target)) setOpen(false)
        }
        const onKey = (event) => { if (event.key === 'Escape') setOpen(false) }
        document.addEventListener('mousedown', onDoc)
        document.addEventListener('keydown', onKey)
        return () => {
          document.removeEventListener('mousedown', onDoc)
          document.removeEventListener('keydown', onKey)
        }
      }, [open])
      const current = options.find(option => option.value === value)
      return h('div', { className: 'cs-field' },
        h('span', { className: 'cs-label' }, label),
        h('div', { className: 'cs-pop', ref: boxRef, style: { width: '100%' } },
          h('button', {
            type: 'button',
            className: 'cs-input',
            style: { textAlign: 'left', cursor: 'pointer' },
            'aria-expanded': open,
            'aria-haspopup': 'listbox',
            onClick: () => setOpen(!open),
          }, current === undefined ? (value === '' ? (placeholder ?? '—') : value) : current.label),
          open
            ? h('div', { className: 'cs-pop-list', style: { left: 0, right: 'auto', minWidth: '100%' } },
              h('button', {
                type: 'button',
                className: 'cs-pop-item',
                'data-on': value === '' ? 'true' : 'false',
                onClick: () => { onChange(''); setOpen(false) },
              }, '—'),
              options.length === 0
                ? h('div', { className: 'cs-pop-empty' }, t('noOptions'))
                : options.map(option => h('button', {
                  type: 'button',
                  key: option.value,
                  className: 'cs-pop-item',
                  'data-on': option.value === value ? 'true' : 'false',
                  onClick: () => { onChange(option.value); setOpen(false) },
                }, option.label)),
            )
            : null,
        ),
      )
    }

    /**
     * 把「服务商/模型」拆成两个字段；没有斜杠就当成裸模型名。
     * @param {string} value 选择值。
     * @returns {{ model: string | null, provider: string | null }} 拆分结果。
     */
    function splitModel (value) {
      const text = String(value ?? '')
      if (text === '') return { model: null, provider: null }
      const slash = text.indexOf('/')
      if (slash <= 0) return { model: text, provider: null }
      return { model: text.slice(slash + 1), provider: text.slice(0, slash) }
    }

    /**
     * 测算面板。
     * @param {object} props 属性。
     * @returns {object} 元素。
     */
    function PreviewPanel (props) {
      const { t, catalog, meta, onRun, onClose, result, running, ctx } = props
      const [model, setModel] = useState(toOptions(catalog?.models)[0]?.value ?? '')
      const [preset, setPreset] = useState(toOptions(catalog?.presets)[0]?.value ?? '')
      const [cwd, setCwd] = useState(toOptions(catalog?.workspaces)[0]?.value ?? '')
      const [session, setSession] = useState('')
      const [text, setText] = useState('')

      const lang = currentLang(ctx)
      return h('section', { className: 'cs-panel', 'aria-label': t('simTitle') },
        h('div', { className: 'cs-panel-head' },
          h('strong', { className: 'cs-panel-title' }, t('simTitle')),
          h('button', { type: 'button', className: 'cs-btn is-ghost is-icon', 'aria-label': t('cancel'), onClick: onClose }, '✕'),
        ),
        h('span', { className: 'cs-note' }, t('simHint')),
        h('div', { className: 'cs-grid2' },
          h(Picker, { t, label: t('cModel'), value: model, options: toOptions(catalog?.models), onChange: setModel, placeholder: '—' }),
          h(Picker, { t, label: t('cPreset'), value: preset, options: toOptions(catalog?.presets), onChange: setPreset, placeholder: '—' }),
          h(Picker, { t, label: t('cWorkspace'), value: cwd, options: toOptions(catalog?.workspaces), onChange: setCwd, placeholder: '—' }),
          h(Picker, { t, label: t('cSession'), value: session, options: toOptions(catalog?.sessions), onChange: setSession, placeholder: '—' }),
          h('div', { className: 'cs-field' },
            h('span', { className: 'cs-label' }, t('cTask')),
            h('span', { className: 'cs-note' }, (meta?.tasks ?? []).map(kind => (lang === 'en' ? kind.en : kind.zh)).join(' · ')),
          ),
        ),
        h('label', { className: 'cs-field' },
          h('span', { className: 'cs-label' }, h('span', {}, t('simText')), h('span', { className: 'cs-count' }, `${charCount(text)}`)),
          h('textarea', {
            className: 'cs-textarea',
            style: { minHeight: '70px' },
            rows: 3,
            value: text,
            placeholder: t('simTextPlaceholder'),
            onChange: (event) => setText(event.target.value),
          }),
        ),
        h('div', { style: { display: 'flex', gap: '8px', flexWrap: 'wrap' } },
          h('button', {
            type: 'button',
            className: 'cs-btn is-primary',
            disabled: running,
            onClick: () => onRun({ model, preset, cwd, session, text }),
          }, running ? t('checking') : t('simRun')),
        ),
        result === null
          ? null
          : h('div', { className: 'cs-result' },
            h('strong', {}, t('simIncluded') + ' · ' + result.included.length),
            result.included.length === 0
              ? h('span', { className: 'cs-note' }, t('simEmpty'))
              : result.included.map(item => h('div', { className: 'cs-result-row', key: item.id },
                h('span', { className: 'cs-result-name' }, item.name),
                h('span', { className: 'cs-result-why' }, reasonText(item, t)),
              )),
            result.excluded.length === 0
              ? null
              : h('details', { style: { marginTop: '4px' } },
                h('summary', { style: { cursor: 'pointer', color: 'var(--cs-fg2)' } }, `${t('simExcluded')} · ${result.excluded.length}`),
                result.excluded.map(item => h('div', { className: 'cs-result-row', key: item.id },
                  h('span', { className: 'cs-result-name' }, item.name),
                  h('span', { className: 'cs-result-why' }, reasonText(item, t)),
                )),
              ),
            result.skipped.length === 0
              ? null
              : h('div', { className: 'cs-banner is-warn' },
                h('span', {}, `${t('simSkipped')} · ${result.skipped.length}`)),
            h('strong', { style: { marginTop: '6px' } }, t('simBlock')),
            h('pre', { className: 'cs-mono' }, result.block === '' ? t('simNone') : result.block),
          ),
      )
    }

    /**
     * 单条规矩卡片。
     * @param {object} props 属性。
     * @returns {object} 元素。
     */
    function SkillCard (props) {
      const { t, skill, index, total, confirming, stat, dragging, dropTarget, versions, historyOpen, onToggleVersions, onRestoreVersion, onDragStart, onDragOver, onDrop, onDragEnd, onToggle, onEdit, onDuplicate, onRemove, onAskRemove, onCancelRemove, onMove } = props
      const scope = skill.scope ?? {}
      const chips = []
      if (skill.mode === 'when') {
        for (const item of CONDITION_META) {
          const values = Array.isArray(scope[item.key]) ? scope[item.key] : []
          if (values.length === 0) continue
          chips.push({ key: item.key, text: `${t(item.label)}: ${values.slice(0, 2).join(', ')}${values.length > 2 ? ' +' + (values.length - 2) : ''}` })
        }
        if (chips.length === 0) chips.push({ key: 'none', text: t('scoped'), brand: true })
      } else {
        chips.push({ key: 'always', text: t('alwaysOn'), brand: true })
      }
      if (skill.actor === 'main') chips.push({ key: 'actor-main', text: t('actorMain'), muted: true })
      if (skill.actor === 'sub') chips.push({ key: 'actor-sub', text: t('actorSub'), muted: true })

      return h('article', {
        className: 'cs-card',
        'data-off': skill.enabled === false ? 'true' : 'false',
        'data-dragging': dragging ? 'true' : 'false',
        'data-drop': dropTarget ? 'true' : 'false',
        draggable: true,
        onDragStart: (event) => {
          try {
            event.dataTransfer.effectAllowed = 'move'
            event.dataTransfer.setData('text/plain', skill.id)
          } catch {
            // 某些环境不允许写 dataTransfer，不影响下面的状态记录。
          }
          onDragStart(skill.id)
        },
        onDragOver: (event) => {
          event.preventDefault()
          onDragOver(skill.id)
        },
        onDrop: (event) => {
          event.preventDefault()
          onDrop(skill.id)
        },
        onDragEnd: () => onDragEnd(),
      },
        h('div', { className: 'cs-card-top' },
          h('span', { className: 'cs-drag', 'aria-hidden': 'true', title: t('dragHint') }, '⠿'),
          h(Toggle, {
            checked: skill.enabled !== false,
            label: skill.name,
            onChange: (next) => onToggle(skill.id, next),
          }),
          h('h3', { className: 'cs-card-name', title: skill.name }, skill.name),
          h('div', { className: 'cs-card-actions' },
            h('button', { type: 'button', className: 'cs-btn is-ghost is-icon', 'aria-label': t('moveUp'), disabled: index === 0, onClick: () => onMove(skill.id, -1) }, '↑'),
            h('button', { type: 'button', className: 'cs-btn is-ghost is-icon', 'aria-label': t('moveDown'), disabled: index === total - 1, onClick: () => onMove(skill.id, 1) }, '↓'),
            h('button', { type: 'button', className: 'cs-btn is-ghost is-icon', title: t('duplicate'), 'aria-label': t('duplicate'), onClick: () => onDuplicate(skill.id) }, '⧉'),
            h('button', { type: 'button', className: 'cs-btn is-ghost is-icon', title: t('remove'), 'aria-label': t('remove'), onClick: () => onAskRemove(skill.id) }, '🗑'),
            h('button', { type: 'button', className: 'cs-btn', onClick: () => onEdit(skill.id) }, t('edit')),
          ),
        ),
        h('p', { className: 'cs-card-body' }, skill.content),
        h('div', { className: 'cs-card-foot' },
          chips.map(chip => h('span', {
            key: chip.key,
            className: 'cs-tag' + (chip.brand === true ? ' is-brand' : '') + (chip.muted === true ? ' is-muted' : ''),
            title: chip.text,
          }, chip.text)),
          h('span', { className: 'cs-tag is-muted', title: '这条规矩真的被带进过多少次提示' }, usageText(stat, t)),
          versions.length > 0
            ? h('button', {
              type: 'button',
              className: 'cs-tag' + (historyOpen ? ' is-brand' : ''),
              style: { cursor: 'pointer', font: 'inherit', background: 'transparent' },
              'aria-expanded': historyOpen,
              onClick: () => onToggleVersions(skill.id),
            }, t('versionsCount', { n: versions.length }))
            : null,
        ),
        historyOpen && versions.length > 0
          ? h('div', { className: 'cs-confirm', style: { borderColor: 'var(--cs-line2)', flexDirection: 'column', alignItems: 'stretch' } },
            versions.map(version => h('div', { key: String(version.savedAt) + version.content.slice(0, 12), className: 'cs-result-row' },
              h('span', { className: 'cs-result-why' },
                `${String(version.savedAt ?? '').replace('T', ' ').slice(0, 16)} · ${String(version.name ?? '')} · ${String(version.content ?? '').slice(0, 40)}`),
              h('button', { type: 'button', className: 'cs-btn', onClick: () => onRestoreVersion(skill.id, version) }, t('restoreVersion')),
            )),
          )
          : null,
        confirming
          ? h('div', { className: 'cs-confirm' },
            h('span', {}, t('confirmRemove')),
            h('button', { type: 'button', className: 'cs-btn is-danger', onClick: () => onRemove(skill.id) }, t('confirmRemoveYes')),
            h('button', { type: 'button', className: 'cs-btn', onClick: onCancelRemove }, t('confirmRemoveNo')),
          )
          : null,
      )
    }

    /**
     * 空态插图（内联 SVG：不引外链、不依赖素材文件）。
     * @returns {object} 元素。
     */
    function EmptyArt () {
      return h('svg', { className: 'cs-empty-art', viewBox: '0 0 64 64', 'aria-hidden': 'true' },
        h('rect', { x: 10, y: 8, width: 34, height: 44, rx: 6, fill: 'none', stroke: 'currentColor', strokeWidth: 2, opacity: 0.45 }),
        h('path', { d: 'M18 20h18M18 29h18M18 38h11', stroke: 'currentColor', strokeWidth: 2.5, strokeLinecap: 'round', opacity: 0.7 }),
        h('circle', { cx: 44, cy: 44, r: 11, fill: 'var(--cs-brand)', opacity: 0.16 }),
        h('path', { d: 'M38.5 44.2l3.6 3.6 7-7.4', fill: 'none', stroke: 'var(--cs-brand)', strokeWidth: 2.6, strokeLinecap: 'round', strokeLinejoin: 'round' }),
      )
    }

    // ══════════════════════════════════════════════════════════════
    // 主组件
    // ══════════════════════════════════════════════════════════════

    /**
     * 设置页「自定义 Skill」整页。
     * @param {object} props 插槽属性。
     * @returns {object} 元素。
     */
    function CustomSkillSection (props) {
      const ctx = props.ctx
      const t = useMemo(() => makeT(ctx), [ctx])
      const tone = useTone()
      const [snapshot, setSnapshot] = useState(null)
      const [phase, setPhase] = useState('loading')
      const [loadError, setLoadError] = useState(null)
      const [query, setQuery] = useState('')
      const [editor, setEditor] = useState(null)
      const [confirming, setConfirming] = useState(null)
      const [dragId, setDragId] = useState(null)
      const [dropId, setDropId] = useState(null)
      const [historyOpenId, setHistoryOpenId] = useState(null)
      const [toast, setToast] = useState(null)
      const [saving, setSaving] = useState(false)
      const [report, setReport] = useState(null)
      const [checking, setChecking] = useState(false)
      const [panel, setPanel] = useState(null)
      const [previewResult, setPreviewResult] = useState(null)
      const [previewing, setPreviewing] = useState(false)
      const [menuOpen, setMenuOpen] = useState(false)
      const fileRef = useRef(null)
      const menuRef = useRef(null)
      const undoRef = useRef(null)

      const state = snapshot?.state ?? null
      const catalog = snapshot?.catalog ?? { models: [], efforts: [], workspaces: [], presets: [] }
      const meta = snapshot?.meta ?? { limits: {}, tasks: [] }

      const reload = useCallback(async () => {
        try {
          // 先拉一次全量候选（模型/思考深度/工作区/预设/会话），再拿状态。
          const payload = await api('catalog', { method: 'POST', body: {} })
          if (payload.ok !== true) throw new Error(payload.error ?? 'STATE_FAILED')
          setSnapshot(payload)
          setPhase('ready')
          setLoadError(null)
        } catch (error) {
          setPhase('error')
          setLoadError(error instanceof Error ? error.message : String(error))
        }
      }, [])

      useEffect(() => { void reload() }, [reload])

      useEffect(() => {
        if (toast === null) return () => {}
        const timer = setTimeout(() => setToast(null), 4200)
        return () => clearTimeout(timer)
      }, [toast])

      useEffect(() => {
        if (!menuOpen) return () => {}
        const onDoc = (event) => {
          if (menuRef.current !== null && !menuRef.current.contains(event.target)) setMenuOpen(false)
        }
        document.addEventListener('mousedown', onDoc)
        return () => document.removeEventListener('mousedown', onDoc)
      }, [menuOpen])

      const showToast = useCallback((text, action) => {
        setToast({ text, action: action ?? null, at: Date.now() })
      }, [])

      /**
       * 提交整份状态。
       * @param {object} nextState 新状态。
       * @param {string} [message] 成功后提示。
       * @returns {Promise<boolean>} 是否成功。
       */
      const commit = useCallback(async (nextState, message) => {
        if (state === null) return false
        setSaving(true)
        try {
          const payload = await api('state', {
            method: 'PUT',
            body: { state: nextState, revision: state.revision },
          })
          if (payload.status === 409) {
            await reload()
            showToast(t('conflict'))
            return false
          }
          if (payload.ok !== true) {
            showToast(`${t('saveFailed')}${payload.error !== undefined ? ' · ' + payload.error : ''}`)
            return false
          }
          setSnapshot(prev => ({ ...(prev ?? {}), ...payload }))
          if (message !== undefined) showToast(message)
          return true
        } catch (error) {
          showToast(`${t('saveFailed')} · ${error instanceof Error ? error.message : String(error)}`)
          return false
        } finally {
          setSaving(false)
        }
      }, [state, reload, showToast, t])

      /**
       * 以现有状态为底本改一份再提交。
       * @param {(draftState: object) => void} mutate 变更函数。
       * @param {string} [message] 成功提示。
       * @returns {Promise<boolean>} 是否成功。
       */
      const mutate = useCallback(async (mutateFn, message) => {
        if (state === null) return false
        const draftState = clone(state)
        mutateFn(draftState)
        return commit(draftState, message)
      }, [state, commit])

      const skills = Array.isArray(state?.skills) ? state.skills : []
      const filtered = useMemo(() => {
        const needle = query.trim().toLowerCase()
        if (needle === '') return skills
        return skills.filter(skill => String(skill.name).toLowerCase().includes(needle) || String(skill.content).toLowerCase().includes(needle))
      }, [skills, query])

      const enabled = skills.filter(skill => skill.enabled !== false)
      const totalChars = useMemo(() => {
        let sum = 0
        for (const skill of enabled) sum += charCount(skill.content) + charCount(skill.name) + 12
        return sum
      }, [enabled])
      const budget = state?.settings?.budgetChars ?? 8000
      const overBudget = totalChars > budget

      const openNew = () => {
        setEditor({
          isNew: true,
          touched: false,
          draft: {
            id: draftId(),
            name: '',
            content: '',
            enabled: true,
            mode: 'always',
            actor: 'any',
            scope: { models: [], efforts: [], workspaces: [], presets: [], tasks: [], keywords: [] },
          },
        })
      }

      const openEdit = (id) => {
        const skill = skills.find(item => item.id === id)
        if (skill === undefined) return
        setEditor({ isNew: false, draft: clone(skill) })
      }

      const openSample = () => {
        setEditor({
          isNew: true,
          draft: {
            id: draftId(),
            name: t('emptyTitle') === '还没有规矩' ? '回答结尾加一句“收到”' : 'End every answer with “got it”',
            content: t('emptyTitle') === '还没有规矩'
              ? '每次回答的最后一行，单独加一句“收到”。\n不要写在括号里，也不要解释为什么。'
              : 'On the last line of every answer, add the single line: "got it".\nDo not put it in parentheses and do not explain it.',
            enabled: true,
            mode: 'always',
            actor: 'any',
            scope: { models: [], efforts: [], workspaces: [], presets: [], tasks: [], keywords: [] },
          },
        })
      }

      const saveEditor = async () => {
        if (editor === null) return
        const draft = editor.draft
        const done = await mutate(draftState => {
          const index = draftState.skills.findIndex(item => item.id === draft.id)
          const record = {
            ...draft,
            name: String(draft.name).trim(),
            content: String(draft.content).trim(),
          }
          if (index >= 0) draftState.skills[index] = { ...draftState.skills[index], ...record }
          else draftState.skills.push(record)
        }, t('saved'))
        if (done) setEditor(null)
      }

      const toggleSkill = async (id, next) => {
        await mutate(draftState => {
          const skill = draftState.skills.find(item => item.id === id)
          if (skill !== undefined) skill.enabled = next
        })
      }

      const toggleAll = async (next) => {
        await mutate(draftState => {
          for (const skill of draftState.skills) skill.enabled = next
        }, next ? t('saved') : t('stopAll'))
      }

      const duplicateSkill = async (id) => {
        await mutate(draftState => {
          const index = draftState.skills.findIndex(item => item.id === id)
          if (index < 0) return
          const source = draftState.skills[index]
          const copy = {
            ...clone(source),
            id: draftId(),
            name: `${source.name} · ${t('duplicateSuffix')}`,
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
          }
          draftState.skills.splice(index + 1, 0, copy)
        }, t('saved'))
      }

      const removeSkill = async (id) => {
        const removed = skills.find(item => item.id === id)
        setConfirming(null)
        const done = await mutate(draftState => {
          draftState.skills = draftState.skills.filter(item => item.id !== id)
        })
        if (!done || removed === undefined) return
        undoRef.current = { skill: removed, index: skills.findIndex(item => item.id === id) }
        showToast(t('removed'), {
          label: t('undo'),
          run: async () => {
            const backup = undoRef.current
            if (backup === null) return
            undoRef.current = null
            await mutate(draftState => {
              const at = Math.min(Math.max(backup.index, 0), draftState.skills.length)
              draftState.skills.splice(at, 0, backup.skill)
            }, t('restored'))
          },
        })
      }

      const moveSkill = async (id, delta) => {
        await mutate(draftState => {
          const index = draftState.skills.findIndex(item => item.id === id)
          const target = index + delta
          if (index < 0 || target < 0 || target >= draftState.skills.length) return
          const [item] = draftState.skills.splice(index, 1)
          draftState.skills.splice(target, 0, item)
        })
      }

      /**
       * 放下：把被拖的那条挪到目标位置。
       * 顺序有意义（越靠上越先被读到），所以拖拽与上下按钮走同一份重排逻辑。
       * @param {string} targetId 目标规矩 id。
       * @returns {Promise<void>} 完成。
       */
      const dropSkill = async (targetId) => {
        const from = skills.findIndex(item => item.id === dragId)
        const to = skills.findIndex(item => item.id === targetId)
        setDragId(null)
        setDropId(null)
        if (from < 0 || to < 0 || from === to) return
        await mutate(draftState => {
          const [item] = draftState.skills.splice(from, 1)
          if (item !== undefined) draftState.skills.splice(to, 0, item)
        })
      }

      /**
       * 恢复某个旧版本。恢复本身也是改动，所以当前这一版会被记进历史——可以再撤回来。
       * @param {string} skillId 规矩 id。
       * @param {object} version 版本快照。
       * @returns {Promise<void>} 完成。
       */
      const restoreVersion = async (skillId, version) => {
        const done = await mutate(draftState => {
          const skill = draftState.skills.find(item => item.id === skillId)
          if (skill === undefined || version === null || typeof version !== 'object') return
          skill.name = String(version.name ?? skill.name)
          skill.content = String(version.content ?? skill.content)
          if (version.mode === 'always' || version.mode === 'when') skill.mode = version.mode
          if (version.actor === 'any' || version.actor === 'main' || version.actor === 'sub') skill.actor = version.actor
          if (version.scope !== null && typeof version.scope === 'object') skill.scope = version.scope
        }, t('restored'))
        if (done) setHistoryOpenId(null)
      }

      const toggleGlobal = async (next) => {
        await mutate(draftState => { draftState.settings.enabled = next }, next ? t('saved') : t('stopAll'))
      }

      const runSelfCheck = async () => {
        setChecking(true)
        setPanel('check')
        try {
          const payload = await api('selfcheck', { method: 'POST', body: {} })
          if (payload.ok === true && payload.report !== undefined) {
            setReport(payload.report)
            if (payload.state !== undefined) setSnapshot(prev => ({ ...(prev ?? {}), state: payload.state, catalog: payload.catalog ?? prev?.catalog }))
          }
        } catch (error) {
          showToast(String(error instanceof Error ? error.message : error))
        } finally {
          setChecking(false)
        }
      }

      const copyReport = async () => {
        if (report === null) return
        const lines = [
          `# ${t('checkTitle')} · ${new Date(report.at).toLocaleString()}`,
          `verdict: ${report.verdict} (pass ${report.summary.pass} / warn ${report.summary.warn} / fail ${report.summary.fail})`,
          '',
          ...report.checks.map(item => `- [${item.level}] ${item.title}: ${item.detail}`),
        ]
        try {
          await navigator.clipboard.writeText(lines.join('\n'))
          showToast(t('checkCopied'))
        } catch {
          showToast(t('saveFailed'))
        }
      }

      const runPreview = async (env) => {
        setPreviewing(true)
        try {
          const payload = await api('preview', {
            method: 'POST',
            body: {
              env: {
                ...splitModel(env.model),
                preset: env.preset === '' ? null : env.preset,
                cwd: env.cwd === '' ? null : env.cwd,
                sessionId: env.session === '' ? null : env.session,
                text: env.text,
              },
            },
          })
          if (payload.ok === true) setPreviewResult(payload)
          else showToast(String(payload.error ?? 'PREVIEW_FAILED'))
        } catch (error) {
          showToast(String(error instanceof Error ? error.message : error))
        } finally {
          setPreviewing(false)
        }
      }

      const exportBackup = () => {
        if (state === null) return
        const payload = { format: 'dsh-custom-skill/1', exportedAt: new Date().toISOString(), skills: state.skills }
        const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' })
        const url = URL.createObjectURL(blob)
        const anchor = document.createElement('a')
        anchor.href = url
        anchor.download = `dsh-custom-skill-${new Date().toISOString().slice(0, 10)}.json`
        anchor.click()
        setTimeout(() => URL.revokeObjectURL(url), 2000)
        setMenuOpen(false)
        showToast(t('exportDone'))
      }

      const importBackup = async (file) => {
        setMenuOpen(false)
        if (file === null || file === undefined) return
        try {
          const text = await file.text()
          const parsed = JSON.parse(text)
          const list = Array.isArray(parsed?.skills) ? parsed.skills : null
          if (list === null) throw new Error('shape')
          const done = await mutate(draftState => {
            for (const raw of list) {
              draftState.skills.push({
                id: draftId(),
                name: String(raw?.name ?? '').slice(0, 80) + '',
                content: String(raw?.content ?? ''),
                enabled: raw?.enabled !== false,
                mode: raw?.mode === 'when' ? 'when' : 'always',
                actor: ['main', 'sub'].includes(raw?.actor) ? raw.actor : 'any',
                scope: {
                  models: Array.isArray(raw?.scope?.models) ? raw.scope.models.map(String) : [],
                  efforts: Array.isArray(raw?.scope?.efforts) ? raw.scope.efforts.map(String) : [],
                  workspaces: Array.isArray(raw?.scope?.workspaces) ? raw.scope.workspaces.map(String) : [],
                  presets: Array.isArray(raw?.scope?.presets) ? raw.scope.presets.map(String) : [],
                  tasks: Array.isArray(raw?.scope?.tasks) ? raw.scope.tasks.map(String) : [],
                  keywords: Array.isArray(raw?.scope?.keywords) ? raw.scope.keywords.map(String) : [],
                },
                createdAt: new Date().toISOString(),
                updatedAt: new Date().toISOString(),
              })
            }
          }, t('importDone', { n: list.length }))
          if (!done) showToast(t('importFailed'))
        } catch {
          showToast(t('importFailed'))
        }
      }

      // ── 渲染 ───────────────────────────────────────────────────
      if (phase === 'loading') {
        return h('section', { className: 'cs-root', 'data-tone': tone, 'aria-busy': 'true' },
          h('style', {}, CSS),
          h('div', { className: 'cs-head' },
            h('div', { className: 'cs-title-row' }, h('span', { className: 'cs-title' }, t('title'))),
            h('p', { className: 'cs-sub' }, t('loading')),
          ),
          h('div', { className: 'cs-skel' }),
          h('div', { className: 'cs-skel' }),
        )
      }

      if (phase === 'error') {
        return h('section', { className: 'cs-root', 'data-tone': tone },
          h('style', {}, CSS),
          h('div', { className: 'cs-head' },
            h('div', { className: 'cs-title-row' }, h('span', { className: 'cs-title' }, t('title'))),
          ),
          h('div', { className: 'cs-banner is-error' },
            h('div', { className: 'cs-banner-body' },
              h('strong', {}, t('loadFailed')),
              h('span', {}, t('loadFailedHint')),
              h('span', { className: 'cs-check-detail' }, loadError ?? ''),
            ),
            h('button', { type: 'button', className: 'cs-btn', onClick: () => { setPhase('loading'); void reload() } }, t('retry')),
          ),
        )
      }

      return h('section', { className: 'cs-root', 'data-tone': tone },
        h('style', {}, CSS),
        h('header', { className: 'cs-head' },
          h('div', { className: 'cs-title-row' },
            h('span', { className: 'cs-title' }, t('title')),
            h('span', { className: 'cs-badge' }, t('badgeBeta')),
          ),
          h('p', { className: 'cs-sub' }, t('subtitle')),
          h('div', { className: 'cs-master' },
            h(Toggle, {
              checked: state?.settings?.enabled !== false,
              label: t('globalOn'),
              onChange: (next) => { void toggleGlobal(next) },
            }),
            h('strong', {}, state?.settings?.enabled !== false ? t('globalOn') : t('globalOff')),
            h('span', { className: 'cs-master-hint' }, state?.settings?.enabled !== false ? t('globalHintOn') : t('globalHintOff')),
          ),
          h('div', { className: 'cs-meta' },
            h('span', { className: 'cs-chip' }, h('b', {}, skills.length), ' ', t('total')),
            h('span', { className: 'cs-chip' }, h('b', {}, enabled.length), ' ', t('enabledCount')),
            h('span', { className: 'cs-chip' + (overBudget ? ' is-warn' : '') }, h('b', {}, totalChars), ' ', t('chars')),
            h('span', { className: 'cs-chip' + (overBudget ? ' is-warn' : '') },
              overBudget ? t('overBudget', { n: enabled.length }) : `${t('budgetLabel')} · ${budget}`),
            h('span', { className: 'cs-chip is-muted' }, t('storageHint')),
          ),
        ),

        h('div', { className: 'cs-toolbar' },
          h('div', { className: 'cs-search' },
            h('span', { 'aria-hidden': 'true' }, '⌕'),
            h('input', {
              value: query,
              placeholder: t('search'),
              'aria-label': t('search'),
              onChange: (event) => setQuery(event.target.value),
            }),
          ),
          h('button', { type: 'button', className: 'cs-btn is-primary', onClick: openNew }, '+ ' + t('add')),
          h('button', { type: 'button', className: 'cs-btn', onClick: () => { void runSelfCheck() }, disabled: checking }, checking ? t('checking') : t('selfcheck')),
          h('button', { type: 'button', className: 'cs-btn', onClick: () => { setPanel(panel === 'preview' ? null : 'preview'); setPreviewResult(null) } }, t('simulate')),
          h('div', { className: 'cs-pop cs-menu', ref: menuRef },
            h('button', { type: 'button', className: 'cs-btn', 'aria-expanded': menuOpen, onClick: () => setMenuOpen(!menuOpen) }, t('more') + ' ▾'),
            menuOpen
              ? h('div', { className: 'cs-menu-list' },
                h('button', { type: 'button', className: 'cs-menu-item', onClick: () => { setMenuOpen(false); fileRef.current?.click() } }, t('importJson')),
                h('button', { type: 'button', className: 'cs-menu-item', onClick: exportBackup }, t('exportJson')),
                h('button', { type: 'button', className: 'cs-menu-item', onClick: () => { setMenuOpen(false); void toggleAll(false) } }, t('stopAll')),
                h('button', { type: 'button', className: 'cs-menu-item', onClick: () => { setMenuOpen(false); void toggleAll(true) } }, t('startAll')),
              )
              : null,
          ),
          h('input', {
            type: 'file',
            accept: 'application/json,.json',
            ref: fileRef,
            style: { display: 'none' },
            onChange: (event) => {
              const file = event.target.files?.[0] ?? null
              event.target.value = ''
              void importBackup(file)
            },
          }),
        ),

        panel === 'check' ? h(SelfCheckPanel, {
          t,
          report,
          running: checking,
          onRun: () => { void runSelfCheck() },
          onClose: () => setPanel(null),
          onCopy: () => { void copyReport() },
        }) : null,

        panel === 'preview' ? h(PreviewPanel, {
          t,
          ctx,
          catalog,
          meta,
          result: previewResult,
          running: previewing,
          onRun: (env) => { void runPreview(env) },
          onClose: () => setPanel(null),
        }) : null,

        skills.length === 0
          ? h('div', { className: 'cs-empty' },
            h(EmptyArt, {}),
            h('strong', { className: 'cs-empty-title' }, t('emptyTitle')),
            h('span', { className: 'cs-empty-hint' }, t('emptyHint')),
            h('div', { style: { display: 'flex', gap: '8px', flexWrap: 'wrap', justifyContent: 'center' } },
              h('button', { type: 'button', className: 'cs-btn is-primary', onClick: openNew }, t('emptyCta')),
              h('button', { type: 'button', className: 'cs-btn', onClick: openSample }, t('sample')),
            ),
          )
          : filtered.length === 0
            ? h('div', { className: 'cs-empty' },
              h('strong', { className: 'cs-empty-title' }, t('nothingFound')),
              h('span', { className: 'cs-empty-hint' }, t('nothingFoundHint')),
            )
            : h('div', { className: 'cs-list', role: 'list' },
              filtered.map(skill => h(SkillCard, {
                key: skill.id,
                t,
                skill,
                index: skills.findIndex(item => item.id === skill.id),
                total: skills.length,
                confirming: confirming === skill.id,
                stat: (state?.stats ?? {})[skill.id] ?? null,
                versions: (snapshot?.history ?? {})[skill.id] ?? [],
                historyOpen: historyOpenId === skill.id,
                onToggleVersions: (id) => setHistoryOpenId(historyOpenId === id ? null : id),
                onRestoreVersion: (id, version) => { void restoreVersion(id, version) },
                dragging: dragId === skill.id,
                dropTarget: dropId === skill.id && dragId !== skill.id,
                onDragStart: (id) => { setDragId(id); setDropId(null) },
                onDragOver: (id) => { if (id !== dragId) setDropId(id) },
                onDrop: (id) => { void dropSkill(id) },
                onDragEnd: () => { setDragId(null); setDropId(null) },
                onToggle: (id, next) => { void toggleSkill(id, next) },
                onEdit: openEdit,
                onDuplicate: (id) => { void duplicateSkill(id) },
                onRemove: (id) => { void removeSkill(id) },
                onAskRemove: (id) => setConfirming(id),
                onCancelRemove: () => setConfirming(null),
                onMove: (id, delta) => { void moveSkill(id, delta) },
              })),
            ),

        h('p', { className: 'cs-note' }, t('footerNote')),

        editor !== null
          ? h(EditorDialog, {
            t,
            ctx,
            draft: editor.draft,
            setDraft: (updater) => setEditor(current => (current === null ? current : { ...current, draft: typeof updater === 'function' ? updater(current.draft) : updater })),
            catalog,
            meta,
            isNew: editor.isNew,
            saving,
            onCancel: () => setEditor(null),
            onSave: () => { void saveEditor() },
          })
          : null,

        toast !== null
          ? h('div', { className: 'cs-toast', role: 'status' },
            h('span', {}, toast.text),
            toast.action !== null
              ? h('button', { type: 'button', onClick: () => { const action = toast.action; setToast(null); void action.run() } }, toast.action.label)
              : null,
          )
          : null,
      )
    }

    // ══════════════════════════════════════════════════════════════
    // 侧栏页（与设置页分工：这里看「这一轮发生了什么」，不编辑规矩库）
    // ══════════════════════════════════════════════════════════════
    const PANEL_CSS = `
.cs-sheet-body{flex:1;overflow:auto;padding:14px 15px;display:flex;flex-direction:column;gap:14px;min-height:0}
.cs-dot{width:8px;height:8px;border-radius:50%;flex:none;display:inline-block}
.cs-dot[data-state="ok"]{background:var(--cs-ok)}
.cs-dot[data-state="warn"]{background:var(--cs-warn)}
.cs-dot[data-state="off"]{background:var(--cs-fg2)}
.cs-live-list{display:flex;flex-direction:column;gap:6px}
.cs-live-row{display:flex;gap:9px;align-items:baseline;padding:7px 9px;border-radius:8px;border:1px solid var(--cs-line);background:var(--cs-surface)}
.cs-live-name{font-weight:600;flex:none;max-width:38%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.cs-live-why{color:var(--cs-fg2);font-size:12px;min-width:0;word-break:break-word}
.cs-kv{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:8px}
.cs-kv-item{display:flex;flex-direction:column;gap:1px;padding:7px 9px;border-radius:8px;background:var(--cs-surface2);border:1px solid var(--cs-line);min-width:0}
.cs-kv-key{font-size:11px;color:var(--cs-fg2)}
.cs-kv-val{font-size:12.5px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.cs-temp-row{display:flex;gap:8px;align-items:baseline;padding:7px 9px;border-radius:8px;border:1px dashed var(--cs-line2);background:var(--cs-surface2)}
.cs-temp-text{flex:1;min-width:0;word-break:break-word}
.cs-temp-name{font-weight:600;margin-right:6px}
.cs-footbar{display:flex;gap:8px;align-items:center;flex-wrap:wrap;padding:11px 15px;border-top:1px solid var(--cs-line);flex:none}
.cs-footbar .cs-spacer{flex:1}
.cs-side-btn{width:30px;height:30px;display:inline-flex;align-items:center;justify-content:center;border:0;border-radius:8px;background:transparent;color:inherit;cursor:pointer;position:relative}
.cs-side-btn:hover{background:var(--cs-surface2)}
.cs-side-btn .cs-side-badge{position:absolute;top:-2px;right:-2px;min-width:14px;height:14px;padding:0 3px;border-radius:999px;background:var(--cs-brand);color:#fff;font-size:9.5px;line-height:14px;text-align:center;font-weight:700}
.cs-side-btn .cs-side-dot{position:absolute;bottom:1px;right:1px;width:7px;height:7px;border-radius:50%;border:1.5px solid var(--dsw-alias-bg-base,#fff)}
`

    /**
     * 实测宿主当前是深色还是浅色。
     *
     * 不猜 token 名，也不信 `prefers-color-scheme`（DSH 允许主题与系统不同步），
     * 直接读 body 的实际计算色，按亮度判定。主题切换时通过监听
     * documentElement 的属性变化重测，所以「跟随系统」和「手动切主题」都跟得上。
     *
     * @returns {'light' | 'dark'} 明暗。
     */
    function detectTone () {
      try {
        const raw = getComputedStyle(document.body).color
        const parts = raw.match(/-?\d+(?:\.\d+)?/gu)
        if (parts !== null && parts.length >= 3) {
          const [r, g, b] = parts.map(Number)
          const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b
          // 正文颜色是深色 → 宿主处在浅色主题（深色字配浅底）；反之是深色主题。
          return luminance > 128 ? 'dark' : 'light'
        }
      } catch {
        // 读不到就按浅色处理：白色实心表面 + 继承字色仍然可读。
      }
      return 'light'
    }

    /**
     * 订阅宿主的明暗。
     * @returns {'light' | 'dark'} 当前明暗。
     */
    function useTone () {
      const [tone, setTone] = useState(detectTone)
      useEffect(() => {
        let alive = true
        const sync = () => {
          if (alive) setTone(detectTone())
        }
        sync()
        const observer = new MutationObserver(sync)
        try {
          observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class', 'style', 'data-theme', 'data-color-scheme'] })
          if (document.body !== null) observer.observe(document.body, { attributes: true, attributeFilter: ['class', 'style'] })
        } catch {
          // 观察不到就只在挂载时判定一次。
        }
        const media = typeof matchMedia === 'function' ? matchMedia('(prefers-color-scheme: dark)') : null
        media?.addEventListener?.('change', sync)
        return () => {
          alive = false
          observer.disconnect()
          media?.removeEventListener?.('change', sync)
        }
      }, [])
      return tone
    }

    /**
     * 侧栏左上按钮区里的那枚图标。
     *
     * 按钮的排布、悬停、选中、窄栏折叠全部由 sidebar 自己负责——插件只交一枚
     * `size` 见方的图标，颜色只用 currentColor，所以它天然跟随系统主题，
     * 不需要照着邻居描一套配色。选中时用 `active` 加粗笔画，而不是自造强调色。
     *
     * @returns {Function} 图标组件。
     */
    function makePanelIcon () {
      return function PanelIcon (props) {
        const size = typeof props?.size === 'number' && props.size > 0 ? props.size : 20
        const active = props?.active === true
        // 宿主给的是一块 size×size 的方框。这里必须自己钉死同样的宽高：
        // 行内元素 + 默认 line-height 会多出基线空隙，图标看起来就「往上跑了」；
        // 一旦选中态换了外层样式，空隙又消失，于是「点一下就好了」。
        return h('span', {
          className: 'cs-side-icon',
          'data-active': active ? 'true' : 'false',
          'aria-hidden': 'true',
          style: {
            width: `${size}px`,
            height: `${size}px`,
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            flex: 'none',
            lineHeight: '0',
            verticalAlign: 'middle',
          },
        },
        h('svg', {
          viewBox: '0 0 24 24',
          width: size,
          height: size,
          fill: 'none',
          stroke: 'currentColor',
          strokeWidth: active ? 2 : 1.7,
          strokeLinecap: 'round',
          strokeLinejoin: 'round',
          style: { display: 'block' },
        },
        h('rect', { x: 4.5, y: 3.5, width: 15, height: 17, rx: 3 }),
        h('path', { d: 'M8.5 8.5h7M8.5 12h7M8.5 15.5h4.5' }),
        ),
        )
      }
    }

    /**
     * 侧栏页：这一轮发生了什么 + 临时规矩 + 紧急刹车。
     * @param {object} props 属性。
     * @returns {object} 元素。
     */
    function makeSkillPanel (ctx) {
      const t = makeT(ctx)
      return function SkillPanel () {
        const tone = useTone()
        const [payload, setPayload] = useState(null)
        const [live, setLive] = useState(null)
        const [busy, setBusy] = useState(false)
        const [error, setError] = useState(null)
        const [nameDraft, setNameDraft] = useState('')
        const [contentDraft, setContentDraft] = useState('')
        const [showExcluded, setShowExcluded] = useState(false)

        const refresh = useCallback(async () => {
          try {
            const state = await api('catalog', { method: 'POST', body: {} })
            if (state.ok !== true) throw new Error(state.error ?? 'STATE_FAILED')
            const report = await api('live', { method: 'POST', body: {} })
            setPayload(state)
            setLive(report.ok === true ? report : null)
            setError(null)
          } catch (cause) {
            setError(cause instanceof Error ? cause.message : String(cause))
          }
        }, [])

        useEffect(() => {
          void refresh()
        }, [refresh])

        const state = payload?.state ?? null
        const temp = Array.isArray(payload?.temp) ? payload.temp : []
        const pinned = Array.isArray(payload?.taskPin) ? payload.taskPin : []
        const globalOn = state?.settings?.enabled !== false
        const runtime = payload?.runtime ?? {}
        const lastAssembly = runtime.lastAssembly ?? null
        const included = Array.isArray(live?.included) ? live.included : []
        const excluded = Array.isArray(live?.excluded) ? live.excluded : []
        const liveEnv = live?.env ?? runtime.lastEnv ?? null
        const healthy = runtime.hasSystemPrompt === true && runtime.routeRegistered === true

        const addTemp = async () => {
          if (contentDraft.trim() === '') return
          setBusy(true)
          try {
            const result = await api('temp', {
              method: 'POST',
              body: {
                action: 'add',
                name: nameDraft.trim() === '' ? contentDraft.trim().slice(0, 20) : nameDraft.trim(),
                content: contentDraft.trim(),
              },
            })
            if (result.ok !== true) throw new Error(result.error ?? 'TEMP_FAILED')
            setNameDraft('')
            setContentDraft('')
            await refresh()
          } catch (cause) {
            setError(cause instanceof Error ? cause.message : String(cause))
          } finally {
            setBusy(false)
          }
        }

        const removeTemp = async (id) => {
          setBusy(true)
          try {
            await api('temp', { method: 'POST', body: { action: 'remove', id } })
            await refresh()
          } finally {
            setBusy(false)
          }
        }

        const toggleGlobal = async (next) => {
          if (state === null) return
          setBusy(true)
          try {
            const nextState = { ...state, settings: { ...state.settings, enabled: next } }
            const result = await api('state', { method: 'PUT', body: { state: nextState, revision: state.revision } })
            if (result.ok !== true) throw new Error(result.error ?? 'SAVE_FAILED')
            await refresh()
          } catch (cause) {
            setError(cause instanceof Error ? cause.message : String(cause))
          } finally {
            setBusy(false)
          }
        }

        const pinTask = async (tasks) => {
          setBusy(true)
          try {
            const result = await api('task', { method: 'POST', body: { tasks } })
            if (result.ok !== true) throw new Error(result.error ?? 'TASK_FAILED')
            await refresh()
          } catch (cause) {
            setError(cause instanceof Error ? cause.message : String(cause))
          } finally {
            setBusy(false)
          }
        }

        return h('section', { className: 'cs-root cs-page', 'data-tone': tone, 'aria-label': t('title') },
          h('style', {}, CSS),
          h('style', {}, PANEL_CSS),
          h('div', { className: 'cs-page-head' },
            h('span', { className: 'cs-dot', 'data-state': healthy ? (globalOn ? 'ok' : 'off') : 'warn', title: healthy ? t('checkPass') : t('checkWarn') }),
            h('strong', { className: 'cs-page-title' }, t('title')),
            h('span', { className: 'cs-chip' }, globalOn ? t('globalOn') : t('globalOff')),
          ),
              h('div', { className: 'cs-sheet-body' },
                error === null ? null : h('div', { className: 'cs-banner is-error' }, h('div', { className: 'cs-banner-body' }, h('strong', {}, t('loadFailed')), h('span', {}, error))),
                lastAssembly === null
                  ? h('div', { className: 'cs-banner' },
                    h('div', { className: 'cs-banner-body' },
                      h('strong', {}, t('checkNotRun')),
                      h('span', { className: 'cs-check-detail' }, '装上之后跑一轮任务，这一页就会显示那一轮到底带了什么。'),
                    ))
                  : null,
                h('div', { className: 'cs-kv' },
                  h('div', { className: 'cs-kv-item' }, h('span', { className: 'cs-kv-key' }, t('cModel')), h('span', { className: 'cs-kv-val', title: liveEnv?.model ?? '—' }, liveEnv?.model ?? '—')),
                  h('div', { className: 'cs-kv-item' }, h('span', { className: 'cs-kv-key' }, t('cWorkspace')), h('span', { className: 'cs-kv-val', title: liveEnv?.cwd ?? '—' }, liveEnv?.cwd ?? '—')),
                  h('div', { className: 'cs-kv-item' }, h('span', { className: 'cs-kv-key' }, t('cPreset')), h('span', { className: 'cs-kv-val', title: liveEnv?.preset ?? '—' }, liveEnv?.preset ?? '—')),
                  h('div', { className: 'cs-kv-item' }, h('span', { className: 'cs-kv-key' }, t('cTask')), h('span', { className: 'cs-kv-val' }, Array.isArray(liveEnv?.tasks) && liveEnv.tasks.length > 0 ? liveEnv.tasks.join(' · ') : '—')),
                ),
                h('div', { className: 'cs-field' },
                  h('span', { className: 'cs-label' },
                    h('span', {}, '这一轮算什么活'),
                    h('span', { className: 'cs-count' }, pinned.length > 0 ? '已手动指定' : '自动推断'),
                  ),
                  h('div', { className: 'cs-chips' },
                    (payload?.meta?.tasks ?? []).map(kind => {
                      const on = pinned.includes(kind.id)
                      return h('button', {
                        type: 'button',
                        key: kind.id,
                        className: 'cs-tag' + (on ? ' is-brand' : ''),
                        style: { cursor: 'pointer', font: 'inherit', background: 'transparent' },
                        'aria-pressed': on,
                        disabled: busy,
                        onClick: () => { void pinTask(on ? pinned.filter(id => id !== kind.id) : [...pinned, kind.id]) },
                      }, currentLang(ctx) === 'en' ? kind.en : kind.zh)
                    }),
                  ),
                  h('span', { className: 'cs-note' }, '手动指定的类型会压过自动推断；本次运行内对所有会话生效，全部取消就回到自动。'),
                ),
                h('div', { className: 'cs-field' },
                  h('span', { className: 'cs-label' },
                    h('span', {}, `${t('simIncluded')} · ${included.length}`),
                    h('span', { className: 'cs-count' }, `${live?.budget?.chars ?? 0}/${state?.settings?.budgetChars ?? 0} ${t('chars')}`),
                  ),
                  included.length === 0
                    ? h('span', { className: 'cs-note' }, t('simEmpty'))
                    : h('div', { className: 'cs-live-list' },
                      included.map(item => h('div', { className: 'cs-live-row', key: item.id },
                        h('span', { className: 'cs-live-name', title: item.name }, (item.temp ? '⏱ ' : '') + item.name),
                        h('span', { className: 'cs-live-why' }, reasonText(item, t)),
                      ))),
                ),
                excluded.length === 0
                  ? null
                  : h('div', { className: 'cs-field' },
                    h('button', {
                      type: 'button',
                      className: 'cs-btn is-ghost',
                      'aria-expanded': showExcluded,
                      onClick: () => setShowExcluded(!showExcluded),
                    }, `${t('simExcluded')} · ${excluded.length} ${showExcluded ? '▴' : '▾'}`),
                    showExcluded
                      ? h('div', { className: 'cs-live-list' },
                        excluded.map(item => h('div', { className: 'cs-live-row', key: item.id },
                          h('span', { className: 'cs-live-name', title: item.name }, item.name),
                          h('span', { className: 'cs-live-why' }, reasonText(item, t)),
                        )))
                      : null,
                  ),
                h('div', { className: 'cs-field' },
                  h('span', { className: 'cs-label' }, h('span', {}, '临时规矩'), h('span', { className: 'cs-count' }, `${temp.length}`)),
                  h('span', { className: 'cs-note' }, '只对现在这一轮运行里的所有会话生效，关掉 DSH 就没了。不写进规矩库。'),
                  temp.length === 0
                    ? null
                    : h('div', { className: 'cs-live-list' },
                      temp.map(item => h('div', { className: 'cs-temp-row', key: item.id },
                        h('span', { className: 'cs-temp-text' }, h('b', { className: 'cs-temp-name' }, item.name), item.content),
                        h('button', { type: 'button', className: 'cs-btn is-ghost is-icon', 'aria-label': t('remove'), onClick: () => { void removeTemp(item.id) } }, '×'),
                      ))),
                  h('div', { className: 'cs-grid2' },
                    h('input', {
                      className: 'cs-input',
                      placeholder: '名字（可留空，自动取前 20 字）',
                      value: nameDraft,
                      onChange: (event) => setNameDraft(event.target.value),
                    }),
                  ),
                  h('textarea', {
                    className: 'cs-textarea',
                    style: { minHeight: '64px' },
                    rows: 2,
                    placeholder: '例如：这次回答只用表格式列点，不要长段落。',
                    value: contentDraft,
                    onChange: (event) => setContentDraft(event.target.value),
                  }),
                  h('div', { style: { display: 'flex', gap: '8px' } },
                    h('button', {
                      type: 'button',
                      className: 'cs-btn is-primary',
                      disabled: busy || contentDraft.trim() === '',
                      onClick: () => { void addTemp() },
                    }, '+ 加一条临时规矩'),
                  ),
                ),
                h('span', { className: 'cs-note' }, '完整的编辑（条件、排序、导入导出、自检）在「设置 → 自定义 Skill」。这一页只管看现场和应急。'),
              ),
              h('div', { className: 'cs-footbar' },
                h('button', {
                  type: 'button',
                  className: 'cs-btn' + (globalOn ? '' : ' is-primary'),
                  disabled: busy,
                  onClick: () => { void toggleGlobal(!globalOn) },
                }, globalOn ? '紧急刹车：全部停用' : '恢复：全部启用'),
                h('button', { type: 'button', className: 'cs-btn is-ghost', onClick: () => { void refresh() } }, t('checkRun')),
                h('span', { className: 'cs-spacer' }),
                h('span', { className: 'cs-note' }, `${t('attachOk', { n: runtime.attachedAgents?.length ?? 0 })} · ${lastAssembly?.at !== null && lastAssembly?.at !== undefined ? new Date(lastAssembly.at).toLocaleTimeString() : '—'}`),
              ),
        )
      }
    }

    // ══════════════════════════════════════════════════════════════
    // 挂载
    // ══════════════════════════════════════════════════════════════
    return {
      name: 'dsh-custom-skill',
      inject: ['slots'],
      apply (ctx) {
        const t = makeT(ctx)
        const PanelIcon = makePanelIcon()
        const SkillPanel = makeSkillPanel(ctx)

        /** 三个挂载点互相独立：任何一个槽位缺席，另外两个照常。 */
        const mount = (slot, register) => {
          try {
            ctx.slots.inject(slot, register)
          } catch (error) {
            console.warn(`[custom-skill] 挂载 ${slot} 失败：`, error)
          }
        }

        // ① 设置页：规矩库的完整编辑器。
        mount('settings.section', () => ctx.slots.register(
          {
            name: 'settings.section',
            id: PANEL_KEY,
            order: 12,
            label: () => t('nav'),
          },
          guarded(function CustomSkillPage (props) {
            return h(CustomSkillSection, { ...props, ctx })
          }, t),
        ))

        // ② 左上按钮区里的一枚面板图标。
        //    按钮的画法、悬停、选中、窄栏折叠全归 sidebar，插件只交图标；
        //    id 必须与下面 main 的 key 完全一致。
        mount('sidebar.panellist', () => ctx.slots.register(
          {
            name: 'sidebar.panellist',
            id: PANEL_KEY,
            order: 15,
            label: () => t('nav'),
          },
          PanelIcon,
        ))

        // ③ 主面板里的「这一轮」页：真换页，不是浮层。
        mount('main', () => ctx.slots.register(
          { name: 'main', key: PANEL_KEY },
          guarded(SkillPanel, t),
        ))
      },
    }
  },
})
