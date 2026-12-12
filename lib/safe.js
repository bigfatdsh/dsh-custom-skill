/**
 * 读服务的唯一安全通道。
 *
 * Cordis 的 Context 是 Proxy：读一个未声明注入的属性会**抛错**而不是返回 undefined，
 * `?.` 拦不住。这个插件因此定了一条纪律：绝不直接 `ctx.xxx` 取属性，
 * 一律走这里的 `safeCall` / `safeGet`，并且把属性读取本身也包在 try 里。
 *
 * @module dsh-custom-skill/lib/safe
 */

/**
 * 在对象上安全地调用一个方法（属性读取与调用都在 try 内）。
 * @param {object} target 目标。
 * @param {string} key 方法名。
 * @param {...unknown} args 参数。
 * @returns {any} 结果或 undefined。
 */
export function safeCall (target, key, ...args) {
  if (target === null || target === undefined) return undefined
  try {
    const fn = target[key]
    if (typeof fn !== 'function') return undefined
    return fn.apply(target, args)
  } catch {
    return undefined
  }
}

/**
 * 安全地读一个属性（不算方法调用）。
 * @param {object} target 目标。
 * @param {string} key 属性名。
 * @param {unknown} [fallback] 失败时的兜底。
 * @returns {any} 值或兜底。
 */
export function safeGet (target, key, fallback = undefined) {
  if (target === null || target === undefined) return fallback
  try {
    const value = target[key]
    return value === undefined ? fallback : value
  } catch {
    return fallback
  }
}

/**
 * 无注入读服务。这是读 DSH 服务的唯一入口。
 * @param {object} ctx 上下文。
 * @param {string} key 服务名。
 * @returns {any} 服务或 undefined。
 */
export function readService (ctx, key) {
  const value = safeCall(ctx, 'get', key)
  return value === null ? undefined : value
}

/**
 * 安全地 await 一个可能是 Promise 的值。
 * @param {unknown} value 值。
 * @returns {Promise<any>} 结果或 undefined。
 */
export async function safeAwait (value) {
  try {
    if (value === null || value === undefined) return undefined
    if (typeof value.then !== 'function') return value
    return await value
  } catch {
    return undefined
  }
}

/**
 * 把值收成数组。
 * @param {unknown} value 值。
 * @returns {any[]} 数组。
 */
export function asArray (value) {
  return Array.isArray(value) ? value : []
}
