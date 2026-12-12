/**
 * 数据目录解析。
 *
 * 规矩是本机资产：它属于用户，不属于某一次会话，所以落在 DSH_HOME 下，
 * 与 profile 的 cordis.patch.yml 分开。理由有两条：
 *   1. 写 profile 配置需要 config-editor 且普通字段会重启插件，每次改一条规矩都重启不可接受；
 *   2. 用户手改、备份、迁移时，一个独立 JSON 文件比配置文件里的嵌套数组好伺候。
 *
 * DSH_HOME 在 Desktop 里由宿主注入；缺失时退回 ~/.dsh（与 DSH 自身的默认一致）。
 *
 * @module dsh-custom-skill/lib/paths
 */
import { mkdirSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

/** 目录名固定，不随包版本变化，升级插件不会丢规矩。 */
const DIR_NAME = 'custom-skill'

/**
 * 解析 DSH 主目录。
 * @param {NodeJS.ProcessEnv} [env] 环境变量来源，测试可注入。
 * @returns {string} DSH_HOME 或 ~/.dsh。
 */
export function resolveHome (env = process.env) {
  const explicit = typeof env?.DSH_HOME === 'string' ? env.DSH_HOME.trim() : ''
  if (explicit !== '') return explicit
  return join(homedir(), '.dsh')
}

/**
 * 插件数据目录。
 * @param {NodeJS.ProcessEnv} [env] 环境变量来源。
 * @returns {string} 绝对路径。
 */
export function dataDir (env = process.env) {
  return join(resolveHome(env), DIR_NAME)
}

/**
 * 规矩库文件。
 * @param {NodeJS.ProcessEnv} [env] 环境变量来源。
 * @returns {string} 绝对路径。
 */
export function stateFile (env = process.env) {
  return join(dataDir(env), 'skills.json')
}

/**
 * 确保数据目录存在。
 * @param {NodeJS.ProcessEnv} [env] 环境变量来源。
 * @returns {string} 数据目录绝对路径。
 */
export function ensureDataDir (env = process.env) {
  const dir = dataDir(env)
  mkdirSync(dir, { recursive: true })
  return dir
}
