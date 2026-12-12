#!/usr/bin/env node
/**
 * 把本包发布（或更新）到 GitHub 公开仓库。
 *
 * 本机没有 git，也不一定有到 github.com:22 的路由，所以走 REST + Git Data API：
 * blob → tree → commit → ref，一次提交写完全部变化。
 *
 * 用法：
 *   node scripts/publish-github.mjs --dry-run
 *   node scripts/publish-github.mjs
 *   node scripts/publish-github.mjs --repo owner/name --create --private=false
 *   node scripts/publish-github.mjs --message "chore: ..."
 *
 * token 解析顺序：--token-file → GITHUB_TOKEN / GH_TOKEN → ~/.dsh/github-token。
 * 需要的权限：repo（读 + 写；首次创建仓库也用它）。token 不会打印到任何输出里。
 *
 * @module dsh-custom-skill/scripts/publish-github
 */
import { readFileSync, existsSync, readdirSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { join, relative, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = fileURLToPath(new URL('..', import.meta.url)).replace(/[\\/]$/, '')
const API = 'https://api.github.com'

/**
 * 解析命令行。
 * @param {string[]} argv 参数。
 * @returns {object} 选项。
 */
function parseArgs (argv) {
  const options = {
    dryRun: false,
    create: false,
    private: false,
    repo: '',
    message: '',
    tokenFile: join(homedir(), '.dsh', 'github-token'),
    branch: 'main',
  }
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index]
    if (arg === '--dry-run') options.dryRun = true
    else if (arg === '--create') options.create = true
    else if (arg === '--private') options.private = true
    else if (arg === '--repo') options.repo = argv[++index] ?? ''
    else if (arg === '--message') options.message = argv[++index] ?? ''
    else if (arg === '--branch') options.branch = argv[++index] ?? 'main'
    else if (arg === '--token-file') options.tokenFile = argv[++index] ?? options.tokenFile
  }
  return options
}

/**
 * 读 token。环境变量优先，其次文件。
 * @param {object} options 选项。
 * @returns {string | null} token。
 */
function readToken (options) {
  for (const key of ['GITHUB_TOKEN', 'GH_TOKEN']) {
    const value = process.env[key]
    if (typeof value === 'string' && value.trim() !== '') return value.trim()
  }
  if (existsSync(options.tokenFile)) {
    const text = readFileSync(options.tokenFile, 'utf8').trim()
    if (text !== '') return text
  }
  return null
}

/**
 * 读 package.json。
 * @returns {object} 包清单。
 */
function readManifest () {
  return JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'))
}

/**
 * 从 package.json 的 repository 字段解析 owner/name。
 * @param {object} manifest 包清单。
 * @returns {string} `owner/name`。
 */
function repoFromManifest (manifest) {
  const url = String(manifest.repository?.url ?? '')
  const match = url.match(/github\.com[/:]([^/]+)\/([^/.]+)/u)
  return match === null ? '' : `${match[1]}/${match[2]}`
}

/**
 * 收集要发布的文件：package.json 的 files 白名单 + 仓库常规文件。
 * @param {object} manifest 包清单。
 * @returns {string[]} 相对路径（正斜杠）。
 */
function collectFiles (manifest) {
  const roots = [...(manifest.files ?? []), 'package.json', 'LICENSE', 'README.md', '.gitignore', 'scripts']
  const out = new Set()
  const walk = (absolute) => {
    const info = statSync(absolute)
    if (info.isDirectory()) {
      for (const entry of readdirSync(absolute)) walk(join(absolute, entry))
      return
    }
    const rel = relative(ROOT, absolute).split(sep).join('/')
    if (rel.includes('node_modules/')) return
    if (/\.(tmp-\d+|log)$/u.test(rel)) return
    out.add(rel)
  }
  for (const entry of roots) {
    const absolute = join(ROOT, entry)
    if (existsSync(absolute)) walk(absolute)
  }
  return [...out].sort()
}

/**
 * GitHub API 调用。
 * @param {string} token token。
 * @param {string} method 方法。
 * @param {string} path 路径。
 * @param {object} [body] 请求体。
 * @returns {Promise<{ status: number, body: any }>} 响应。
 */
async function call (token, method, path, body) {
  const response = await fetch(API + path, {
    method,
    headers: {
      authorization: `Bearer ${token}`,
      accept: 'application/vnd.github+json',
      'user-agent': 'dsh-custom-skill-publisher',
      'x-github-api-version': '2022-11-28',
      ...(body === undefined ? {} : { 'content-type': 'application/json' }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  let payload = null
  try {
    payload = await response.json()
  } catch {
    payload = null
  }
  return { status: response.status, body: payload }
}

/**
 * 主流程。
 * @returns {Promise<void>} 完成。
 */
async function main () {
  const options = parseArgs(process.argv.slice(2))
  const manifest = readManifest()
  const files = collectFiles(manifest)
  const repo = options.repo !== '' ? options.repo : repoFromManifest(manifest)
  if (repo === '' || !repo.includes('/')) {
    console.error('无法确定仓库：请用 --repo owner/name 指定，或在 package.json 里写 repository.url。')
    process.exit(2)
  }
  const [owner, name] = repo.split('/')
  console.log(`仓库：${repo}（分支 ${options.branch}）`)
  console.log(`文件：${files.length} 个`)
  for (const file of files) console.log(`  ${file}`)

  if (options.dryRun) {
    console.log('\n--dry-run：不写任何东西。')
    return
  }

  const token = readToken(options)
  if (token === null) {
    console.error('缺少 GitHub token：设置 GITHUB_TOKEN，或把 token 写到 ~/.dsh/github-token。')
    process.exit(2)
  }

  // 1. 仓库存在吗？
  let repoInfo = await call(token, 'GET', `/repos/${owner}/${name}`)
  if (repoInfo.status === 404) {
    if (!options.create) {
      console.error(`仓库 ${repo} 不存在。加 --create 让我创建它（私有：加 --private）。`)
      process.exit(2)
    }
    const created = await call(token, 'POST', '/user/repos', {
      name,
      private: options.private === true,
      description: manifest.description ?? '',
      has_issues: true,
      has_wiki: false,
      has_projects: false,
    })
    if (created.status !== 201) {
      console.error(`创建仓库失败：HTTP ${created.status} ${created.body?.message ?? ''}`)
      process.exit(1)
    }
    repoInfo = created
    console.log(`已创建仓库 ${created.body.full_name}`)
  } else if (repoInfo.status !== 200) {
    console.error(`读取仓库失败：HTTP ${repoInfo.status} ${repoInfo.body?.message ?? ''}`)
    process.exit(1)
  }

  // 2. 分支头。
  //
  // 空仓库上 Git Data API（blobs/trees/commits）一律返回 409，所以先用 Contents API
  // 写一个文件把仓库「点亮」，再走正常流程。
  const ref = await call(token, 'GET', `/repos/${owner}/${name}/git/ref/heads/${options.branch}`)
  let headSha = ref.status === 200 ? ref.body.object.sha : null
  if (headSha === null) {
    const bootstrapPath = files.includes('README.md') ? 'README.md' : files[0]
    const content = readFileSync(join(ROOT, bootstrapPath))
    const boot = await call(token, 'PUT', `/repos/${owner}/${name}/contents/${bootstrapPath}`, {
      message: 'chore: bootstrap repository',
      content: content.toString('base64'),
    })
    if (boot.status !== 201) {
      console.error(`初始化空仓库失败：HTTP ${boot.status} ${boot.body?.message ?? ''}`)
      process.exit(1)
    }
    const again = await call(token, 'GET', `/repos/${owner}/${name}/git/ref/heads/${options.branch}`)
    headSha = again.status === 200 ? again.body.object.sha : null
    console.log(`已用 ${bootstrapPath} 完成首次提交，后续走整树提交。`)
  }

  // 3. 每个文件一个 blob。
  const tree = []
  for (const file of files) {
    const content = readFileSync(join(ROOT, file))
    const created = await call(token, 'POST', `/repos/${owner}/${name}/git/blobs`, {
      content: content.toString('base64'),
      encoding: 'base64',
    })
    if (created.status !== 201) {
      console.error(`上传 ${file} 失败：HTTP ${created.status}`)
      process.exit(1)
    }
    tree.push({ path: file, mode: '100644', type: 'blob', sha: created.body.sha })
  }

  // 4. 整树（不带 base_tree：远端多出来的旧文件会被清掉，避免仓库里长垃圾）。
  const treeResult = await call(token, 'POST', `/repos/${owner}/${name}/git/trees`, { tree })
  if (treeResult.status !== 201) {
    console.error(`创建树失败：HTTP ${treeResult.status} ${treeResult.body?.message ?? ''}`)
    process.exit(1)
  }

  // 5. 提交。
  const message = options.message !== '' ? options.message : `release: ${manifest.name}@${manifest.version}`
  const commit = await call(token, 'POST', `/repos/${owner}/${name}/git/commits`, {
    message,
    tree: treeResult.body.sha,
    ...(headSha === null ? {} : { parents: [headSha] }),
  })
  if (commit.status !== 201) {
    console.error(`创建提交失败：HTTP ${commit.status} ${commit.body?.message ?? ''}`)
    process.exit(1)
  }

  // 6. 移动分支。
  if (headSha === null) {
    const created = await call(token, 'POST', `/repos/${owner}/${name}/git/refs`, {
      ref: `refs/heads/${options.branch}`,
      sha: commit.body.sha,
    })
    if (created.status !== 201) {
      console.error(`创建分支失败：HTTP ${created.status} ${created.body?.message ?? ''}`)
      process.exit(1)
    }
  } else {
    const moved = await call(token, 'PATCH', `/repos/${owner}/${name}/git/refs/heads/${options.branch}`, {
      sha: commit.body.sha,
      force: false,
    })
    if (moved.status !== 200) {
      console.error(`移动分支失败：HTTP ${moved.status} ${moved.body?.message ?? ''}`)
      process.exit(1)
    }
  }

  console.log(`\n完成：https://github.com/${owner}/${name}/commit/${commit.body.sha}`)
  console.log(`包版本：${manifest.name}@${manifest.version}，文件 ${files.length} 个`)
}

await main()
