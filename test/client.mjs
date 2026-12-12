/**
 * 浏览器半侧的接线测试：不开浏览器也能证明「三个挂载点接对了」。
 *
 * 做法是把 client.js 当普通脚本丢进一个假 DOM 里跑，用最小 React 替身把它
 * 渲染一次。能覆盖：模块加载、apply 的槽位注册、图标组件的尺寸与选中态、
 * 设置页与主面板页的首次渲染（不崩、根节点类名与主题标记正确）。
 *
 * 跑法：node test/client.mjs
 *
 * @module dsh-custom-skill/test/client
 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'
import vm from 'node:vm'

const CLIENT = fileURLToPath(new URL('../client.js', import.meta.url))

/**
 * 把 React 缩成「能渲染一次」的最小替身。
 * @returns {object} React 替身。
 */
function reactStub () {
  const createElement = (type, props, ...children) => ({
    type,
    props: { ...(props ?? {}), children: children.length === 1 ? children[0] : children },
  })
  class Component {
    constructor (props) {
      this.props = props
      this.state = {}
    }

    setState (patch) {
      this.state = { ...this.state, ...(typeof patch === 'function' ? patch(this.state) : patch) }
    }
  }
  return {
    createElement,
    Component,
    useState: (initial) => [typeof initial === 'function' ? initial() : initial, () => {}],
    useMemo: (factory) => factory(),
    useCallback: (fn) => fn,
    useEffect: () => {},
    useRef: () => ({ current: null }),
  }
}

/**
 * 造一个够用的假浏览器环境并执行 client.js。
 * @returns {{ module: object, sandbox: object }} 模块与沙箱。
 */
function loadClient () {
  let captured = null
  const sandbox = {
    console,
    setTimeout,
    clearTimeout,
    setInterval,
    clearInterval,
    URL,
    URLSearchParams,
    Blob: class {},
    Promise,
    JSON,
    Math,
    Date,
    Object,
    Array,
    Set,
    Map,
    String,
    Number,
    Boolean,
    Error,
    TypeError,
    RegExp,
    fetch: async () => ({ status: 200, async json () { return { ok: true } } }),
    navigator: { language: 'zh-CN' },
    matchMedia: () => ({ addEventListener () {}, removeEventListener () {} }),
    getComputedStyle: () => ({ color: 'rgb(31, 35, 40)' }),
    MutationObserver: class {
      observe () {}
      disconnect () {}
    },
    document: {
      baseURI: 'http://127.0.0.1:1/',
      documentElement: { attributes: [], addEventListener () {}, removeEventListener () {} },
      body: { addEventListener () {}, removeEventListener () {} },
      addEventListener () {},
      removeEventListener () {},
      createElement: () => ({ click () {}, style: {} }),
      querySelector: () => null,
      querySelectorAll: () => [],
    },
  }
  sandbox.window = {
    __ModuleLoader__: {
      load (info) {
        captured = info
      },
    },
  }
  sandbox.globalThis = sandbox
  vm.createContext(sandbox)
  vm.runInContext(readFileSync(CLIENT, 'utf8'), sandbox, { filename: 'client.js' })
  assert.notEqual(captured, null, 'client.js 必须调用 window.__ModuleLoader__.load')
  assert.equal(captured.id, 'dsh-custom-skill', '模块 id 必须与包名一致')
  return { module: captured.factory((name) => {
    assert.equal(name, 'react', '客户端只应当 require react')
    return reactStub()
  }), sandbox }
}

/**
 * 造一个记录用法的假 ctx。
 * @returns {{ ctx: object, injected: string[], registrations: object[] }} 假上下文与记录。
 */
function fakeCtx () {
  const injected = []
  const registrations = []
  return {
    injected,
    registrations,
    ctx: {
      slots: {
        inject (slot, callback) {
          injected.push(slot)
          callback()
          return () => {}
        },
        register (definition, component) {
          registrations.push({ definition, component })
          return () => {}
        },
      },
    },
  }
}

test('客户端：三个挂载点都接上，且侧栏 id 与主面板 key 完全一致', () => {
  const { module } = loadClient()
  const fake = fakeCtx()
  module.apply(fake.ctx)

  assert.deepEqual(fake.injected.sort(), ['main', 'settings.section', 'sidebar.panellist'])

  const find = (name) => fake.registrations.find(entry => entry.definition.name === name)
  const settings = find('settings.section')
  const panellist = find('sidebar.panellist')
  const main = find('main')

  assert.notEqual(settings, undefined, '设置页必须注册')
  assert.notEqual(panellist, undefined, '侧栏按钮必须注册')
  assert.notEqual(main, undefined, '主面板页必须注册')

  assert.equal(panellist.definition.id, main.definition.key, '侧栏 id 与 main 的 key 必须同名，否则点了不换页')
  assert.equal(panellist.definition.id, 'custom-skill')
  assert.equal(settings.definition.id, 'custom-skill')
  assert.equal(panellist.definition.order, 15, '按钮排在自动化任务(10) 后面')
  assert.equal(typeof settings.definition.label, 'function')
  assert.equal(typeof panellist.definition.label, 'function')
})

test('客户端：侧栏图标跟随宿主的 size 与 active，颜色只吃 currentColor', () => {
  const { module } = loadClient()
  const fake = fakeCtx()
  module.apply(fake.ctx)
  const icon = fake.registrations.find(entry => entry.definition.name === 'sidebar.panellist').component

  const idle = icon({ size: 24, active: false })
  assert.equal(idle.props.className, 'cs-side-icon')
  assert.equal(idle.props['data-active'], 'false')
  const idleSvg = idle.props.children
  assert.equal(idleSvg.type, 'svg')
  assert.equal(idleSvg.props.width, 24)
  assert.equal(idleSvg.props.height, 24)
  assert.equal(idleSvg.props.stroke, 'currentColor')
  assert.equal(idleSvg.props.strokeWidth, 1.7)

  const active = icon({ size: 18, active: true })
  assert.equal(active.props['data-active'], 'true')
  assert.equal(active.props.children.props.width, 18)
  assert.equal(active.props.children.props.strokeWidth, 2, '选中态用加粗笔画，不另起一套强调色')

  // 宿主没给 size 时也要有合理兜底。
  const fallback = icon({})
  assert.equal(fallback.props.children.props.width, 20)
})

/**
 * 把组件树一路展开到宿主元素（类组件按实例渲染，函数组件直接调用）。
 * @param {object} element 元素。
 * @param {number} depth 深度。
 * @returns {object} 宿主元素。
 */
function renderDeep (element, depth = 0) {
  if (element === null || typeof element !== 'object' || depth > 8) return element
  if (typeof element.type !== 'function') return element
  const prototype = element.type.prototype
  if (prototype !== undefined && typeof prototype.render === 'function') {
    const instance = new element.type(element.props)
    return renderDeep(instance.render(), depth + 1)
  }
  return renderDeep(element.type(element.props), depth + 1)
}

test('客户端：设置页与主面板页首次渲染不崩，且带上主题标记', () => {
  const { module } = loadClient()
  const fake = fakeCtx()
  module.apply(fake.ctx)

  const settings = fake.registrations.find(entry => entry.definition.name === 'settings.section').component
  const main = fake.registrations.find(entry => entry.definition.name === 'main').component

  const settingsWrapper = settings({})
  // 注册的是「错误边界 → 真页面」两层，一路展开到宿主元素。
  const settingsTree = renderDeep(settingsWrapper)
  assert.equal(settingsTree.type, 'section')
  assert.match(settingsTree.props.className, /cs-root/)
  assert.equal(settingsTree.props['data-tone'], 'light', '浅色宿主应当判定为 light')

  const mainTree = renderDeep(main({}))
  assert.equal(mainTree.type, 'section')
  assert.match(mainTree.props.className, /cs-page/)
  assert.equal(mainTree.props['data-tone'], 'light')
  assert.match(mainTree.props['aria-label'], /自定义/)
})

test('客户端：插槽组件崩了要出兜底页，而不是让整页消失', () => {
  const { module } = loadClient()
  const fake = fakeCtx()
  module.apply(fake.ctx)
  const settings = fake.registrations.find(entry => entry.definition.name === 'settings.section').component

  // 注册的应当是「包装组件」，外面那层是错误边界。
  const wrapper = settings({})
  const Boundary = wrapper.type
  assert.equal(typeof Boundary, 'function')
  assert.equal(typeof Boundary.getDerivedStateFromError, 'function', '必须有错误边界兜底')

  const next = Boundary.getDerivedStateFromError(new Error('boom-for-test'))
  assert.equal(next.failed, true)
  assert.equal(next.message, 'boom-for-test')

  // 崩了以后渲染的是兜底内容，而且包含可点的「重试」。
  const instance = new Boundary({
    fallback: (message) => ({ type: 'fallback', props: { message } }),
    children: null,
  })
  Object.assign(instance.state, next)
  const fallback = instance.render()
  assert.equal(fallback.type, 'fallback')
  assert.equal(fallback.props.message, 'boom-for-test')

  // 没崩的时候原样渲染子节点。
  const healthy = new Boundary({ fallback: () => null, children: { type: 'ok' } })
  assert.deepEqual(healthy.render(), { type: 'ok' })
})

test('客户端：没有 useSessions 之类可选 hook 时也必须渲染（回归 0.1.5）', () => {
  const { module } = loadClient()
  const fake = fakeCtx()
  module.apply(fake.ctx)
  const settings = fake.registrations.find(entry => entry.definition.name === 'settings.section').component

  // 0.1.5 就是在这里空手调用了 selector 型 hook，把整页炸没了。
  // 现在页面根本不依赖这些标准 props：传空、传怪值都得照常渲染。
  assert.equal(renderDeep(settings({})).type, 'section')
  assert.equal(renderDeep(settings({ useSessions: undefined, useWorkspaces: null })).type, 'section')
  assert.equal(renderDeep(settings({ useSessions: () => { throw new Error('selector required') } })).type, 'section')
})
