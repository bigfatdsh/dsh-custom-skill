#!/usr/bin/env node
/**
 * 对比度体检。
 *
 * 为什么要有这个：上一版 UI 的命门是「颜色靠猜」——白底白字就是猜错的产物。
 * 现在颜色由两条规则决定（currentColor 派生 + data-tone 两套实心表面），
 * 这个脚本把真正会出现的「前景 / 背景」组合逐个算 WCAG 对比度，
 * 低于阈值直接退出码 1，任何一次改动都能立刻发现把字写没了。
 *
 * 跑法：node scripts/contrast-audit.mjs
 *
 * @module dsh-custom-skill/scripts/contrast-audit
 */

/** 正文与图标的阈值。 */
const MIN_TEXT = 4.5
/** 非文字 UI 部件（边框、圆点、开关）的阈值。 */
const MIN_UI = 3

/**
 * 解析 #rgb / #rrggbb。
 * @param {string} hex 颜色。
 * @returns {[number, number, number]} rgb。
 */
function parseHex (hex) {
  const value = hex.replace('#', '')
  const full = value.length === 3 ? value.split('').map(char => char + char).join('') : value
  return [parseInt(full.slice(0, 2), 16), parseInt(full.slice(2, 4), 16), parseInt(full.slice(4, 6), 16)]
}

/**
 * 按 alpha 把前景合成到背景上。
 * @param {string} fgHex 前景。
 * @param {number} alpha 0..1。
 * @param {string} bgHex 背景。
 * @returns {[number, number, number]} 合成后的 rgb。
 */
function composite (fgHex, alpha, bgHex) {
  const fg = parseHex(fgHex)
  const bg = parseHex(bgHex)
  return [0, 1, 2].map(index => fg[index] * alpha + bg[index] * (1 - alpha))
}

/**
 * WCAG 相对亮度。
 * @param {string | [number, number, number]} color 颜色。
 * @returns {number} 亮度。
 */
function luminance (color) {
  const rgb = typeof color === 'string' ? parseHex(color) : color
  const [r, g, b] = rgb.map(channel => {
    const value = channel / 255
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

/**
 * 对比度。
 * @param {string | [number, number, number]} a 颜色 A。
 * @param {string | [number, number, number]} b 颜色 B。
 * @returns {number} 比值。
 */
function ratio (a, b) {
  const la = luminance(a)
  const lb = luminance(b)
  const light = Math.max(la, lb)
  const dark = Math.min(la, lb)
  return (light + 0.05) / (dark + 0.05)
}

/** 主题事实：这两组是实测 DSH 深浅主题下的典型字色与页面底色。 */
const LIGHT = { text: '#1f2328', solid: '#ffffff' }
const DARK = { text: '#e6e8ea', solid: '#23262b' }

/** 状态色（浅色主题 / 深色主题两套）。 */
const STATUS_LIGHT = { ok: '#157347', warn: '#8a5a00', err: '#b3261e' }
const STATUS_DARK = { ok: '#3fae74', warn: '#c99a3e', err: '#e06a60' }

/** 品牌色。 */
const BRAND = '#247bbf'

/** 体检项：name / fg / bg / 阈值。 */
const CASES = []

/** 浅色主题。 */
CASES.push({ name: '浅色 · 正文', fg: LIGHT.text, bg: LIGHT.solid, min: MIN_TEXT })
CASES.push({ name: '浅色 · 次要文字（alpha 72%）', fg: composite(LIGHT.text, 0.72, LIGHT.solid), bg: parseHex(LIGHT.solid), min: MIN_TEXT })
CASES.push({ name: '浅色 · 主按钮文字', fg: '#ffffff', bg: parseHex(BRAND), min: MIN_TEXT })
for (const [key, color] of Object.entries(STATUS_LIGHT)) {
  CASES.push({ name: `浅色 · 状态标记 ${key}（白字）`, fg: '#ffffff', bg: parseHex(color), min: MIN_TEXT })
  CASES.push({ name: `浅色 · 状态边线 ${key}`, fg: parseHex(color), bg: parseHex(LIGHT.solid), min: MIN_UI })
}

/** 深色主题。 */
CASES.push({ name: '深色 · 正文', fg: DARK.text, bg: DARK.solid, min: MIN_TEXT })
CASES.push({ name: '深色 · 次要文字（alpha 72%）', fg: composite(DARK.text, 0.72, DARK.solid), bg: parseHex(DARK.solid), min: MIN_TEXT })
CASES.push({ name: '深色 · 主按钮文字', fg: '#ffffff', bg: parseHex(BRAND), min: MIN_TEXT })
for (const [key, color] of Object.entries(STATUS_DARK)) {
  CASES.push({ name: `深色 · 状态标记 ${key}（深字）`, fg: '#111827', bg: parseHex(color), min: MIN_TEXT })
  CASES.push({ name: `深色 · 状态边线 ${key}`, fg: parseHex(color), bg: parseHex(DARK.solid), min: MIN_UI })
}

console.log('对比度体检（WCAG 2.1）')
console.log('─'.repeat(64))
let failures = 0
for (const testCase of CASES) {
  const value = ratio(testCase.fg, testCase.bg)
  const pass = value >= testCase.min
  if (!pass) failures += 1
  console.log(
    `${pass ? '✔' : '✘'} ${testCase.name.padEnd(30)} ${value.toFixed(2).padStart(6)} : 1  （需 ≥ ${testCase.min}）`,
  )
}
console.log('─'.repeat(64))
if (failures > 0) {
  console.error(`${failures} 项不达标：这套颜色会把字写没，先改颜色再交付。`)
  process.exit(1)
}
console.log(`全部 ${CASES.length} 项达标。`)
