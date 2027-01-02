#!/usr/bin/env node
// 外部 CLI 同步防误冲突实机验收原子（零外部依赖原生 CDP + 真实 hyp CLI + 仓内自隔离会话）。
//
// 在临时隔离会话内现场编译最新 Go 侧车与 hyp CLI，启动真实 dev-web-harness 并开启外部访问端口，
// 用无头 Chromium/Edge 经原生 CDP 驱动真实页面，并用真实 hyp CLI 触发外部修改，端到端核验：
//   1. 文本笔记阅读态打开时，外部 CLI 修改标题/简介/正文（及清空简介）后就地刷新，不标脏、不误报冲突；
//   2. 思维导图笔记进入编辑态时，初始化及连续多次外部 CLI 更新后均不因引擎补字段而自动变脏或循环冲突；
//   3. 存在真实本地未保存改动时，外部 CLI 更新仍正确亮出冲突入口并可经三栏对照窗采用外部版本；
//   4. 零 console.error / 零未捕获异常、截图完整、全部端口关闭、哨兵主目录零越界与工作区零污染。
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath, pathToFileURL } from 'node:url'
import {
  addInitScript,
  attachPageTarget,
  captureScreenshot,
  clickSelector,
  collectDiagnostics,
  createSession,
  evaluate,
  launchHeadlessBrowser,
  navigate,
  reserveLoopbackPort,
  resolveBrowserExecutable,
  samePath,
  setViewport,
  waitForCondition,
  waitForPageTarget,
} from '../../common/node-cdp/index.mjs'

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url))
const REPO_ROOT = path.resolve(SCRIPT_DIR, '..', '..', '..')
const HARNESS_SCRIPT = path.join(REPO_ROOT, 'scripts', 'dev-web-harness.mjs')
const IS_WINDOWS = process.platform === 'win32'

const DEV_ENDPOINT_ROUTE = '/__hypercortex_dev_endpoint'
const SIDECAR_EXE_NAME = IS_WINDOWS ? 'hypercortex-backend.exe' : 'hypercortex-backend'
const HYP_EXE_NAME = IS_WINDOWS ? 'hyp.exe' : 'hyp'
const REPORT_FILE = 'verify-external-sync.report.json'
const SCREENSHOT_FILE = 'external-sync-verified.png'
const SCREENSHOT_MIN_BYTES = 1024
const DEV_ENDPOINT_REQUEST_TIMEOUT_MS = 5_000

const HELP_TEXT = `外部 CLI 同步防误冲突实机验收（verify-external-sync）

用法：
  node .dev-tools/general-verification-tools/verify-external-sync/run.mjs [选项]

选项：
  --backend-exe <path>  复用指定 ${SIDECAR_EXE_NAME}；缺省在临时隔离会话内现场编译
  --hyp-exe <path>      复用指定 ${HYP_EXE_NAME}；缺省在临时隔离会话内现场编译
  -h, --help            显示本帮助
`

export function parseArgs(argv) {
  const options = { backendExe: '', hypExe: '', help: false }
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index]
    if (arg === '--backend-exe') {
      const value = argv[index + 1]
      if (!value || value.startsWith('-')) throw new Error('参数 --backend-exe 缺少取值')
      options.backendExe = value
      index += 1
      continue
    }
    if (arg === '--hyp-exe') {
      const value = argv[index + 1]
      if (!value || value.startsWith('-')) throw new Error('参数 --hyp-exe 缺少取值')
      options.hypExe = value
      index += 1
      continue
    }
    if (arg === '-h' || arg === '--help') {
      options.help = true
      continue
    }
    throw new Error(`未知参数：${arg}；使用 --help 查看用法`)
  }
  return options
}

function buildGoBinary(moduleDir, pkg, targetPath, label) {
  process.stdout.write(`[verify-external-sync] 编译 ${label} 到临时目录：${targetPath}\n`)
  const result = spawnSync('go', ['-C', moduleDir, 'build', '-trimpath', '-o', targetPath, pkg], {
    cwd: REPO_ROOT,
    stdio: 'inherit',
    windowsHide: true,
    timeout: 180_000,
  })
  if (result.error) throw new Error(`无法启动 go build（${label}）：${result.error.message}`)
  if (result.status !== 0) throw new Error(`go build（${label}）失败（退出码 ${result.status}）`)
  if (!fs.existsSync(targetPath)) throw new Error(`go build（${label}）未产出文件：${targetPath}`)
  return targetPath
}

function runHyp(hypExe, hypDataDir, args, env) {
  const fullArgs = ['--data-dir', hypDataDir, ...args]
  const result = spawnSync(hypExe, fullArgs, {
    cwd: REPO_ROOT,
    encoding: 'utf8',
    windowsHide: true,
    timeout: 60_000,
    env,
  })
  if (result.error) throw new Error(`无法执行 hyp：${result.error.message}`)
  if (result.status !== 0) {
    throw new Error(`hyp ${args.join(' ')} 失败（退出码 ${result.status}）：${(result.stderr || result.stdout || '').trim()}`)
  }
  return String(result.stdout || '').trim()
}

function runHypJson(hypExe, hypDataDir, args, env) {
  const stdout = runHyp(hypExe, hypDataDir, ['--json', ...args], env)
  let parsed
  try {
    parsed = JSON.parse(stdout)
  } catch (err) {
    throw new Error(`hyp 输出不是合法 JSON：${err.message}\n原文：${stdout}`)
  }
  if (parsed?.status !== 'success') {
    throw new Error(`hyp 返回非成功状态：${JSON.stringify(parsed)}`)
  }
  return parsed
}

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

class SidecarRpcClient {
  constructor(ws) {
    this.ws = ws
    this.pending = new Map()
    this.seq = 0
    ws.addEventListener('message', (event) => {
      const raw = typeof event.data === 'string' ? event.data : Buffer.from(event.data).toString('utf8')
      let frame
      try {
        frame = JSON.parse(raw)
      } catch {
        return
      }
      if (!frame || frame.type !== 'response' || typeof frame.id !== 'string') return
      const entry = this.pending.get(frame.id)
      if (!entry) return
      this.pending.delete(frame.id)
      clearTimeout(entry.timer)
      if (frame.ok) entry.resolve(frame.result)
      else entry.reject(new Error(String(frame.error?.message || '侧车 RPC 调用失败')))
    })
  }

  static connect(url, token, timeoutMs = 15_000) {
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(`${url}?token=${encodeURIComponent(token)}`)
      let settled = false
      const timer = setTimeout(() => {
        if (settled) return
        settled = true
        try {
          ws.close()
        } catch {
          // ignore
        }
        reject(new Error(`连接侧车 WebSocket 超时：${url}`))
      }, timeoutMs)
      ws.addEventListener('open', () => {
        if (settled) return
        settled = true
        clearTimeout(timer)
        resolve(new SidecarRpcClient(ws))
      }, { once: true })
      ws.addEventListener('error', () => {
        if (settled) return
        settled = true
        clearTimeout(timer)
        reject(new Error(`连接侧车 WebSocket 失败：${url}`))
      }, { once: true })
    })
  }

  invoke(method, params = {}, timeoutMs = 15_000) {
    const id = `ext-sync-${++this.seq}`
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id)
        reject(new Error(`侧车 RPC 超时：${method}`))
      }, timeoutMs)
      this.pending.set(id, { resolve, reject, timer })
      this.ws.send(JSON.stringify({ id, type: 'request', method, params }))
    })
  }

  close() {
    for (const entry of this.pending.values()) {
      clearTimeout(entry.timer)
      entry.reject(new Error('侧车 RPC 连接关闭'))
    }
    this.pending.clear()
    try {
      this.ws.close()
    } catch {
      // ignore
    }
  }
}

const INIT_ERROR_CAPTURE_SCRIPT = `
window.__hypercortexVerifyErrors = []
window.addEventListener('error', (event) => {
  window.__hypercortexVerifyErrors.push('error: ' + String(event.message || event.type))
})
window.addEventListener('unhandledrejection', (event) => {
  window.__hypercortexVerifyErrors.push('unhandledrejection: ' + String(event.reason))
})
`

const WORKSPACE_READY_EXPRESSION = `(() => {
  const initFailDialog = Array.from(document.querySelectorAll('[role="dialog"]'))
    .find(el => (el.textContent || '').includes('初始化失败'))
  if (initFailDialog) {
    return { ready: false, initFailure: (initFailDialog.textContent || '').trim() || '初始化失败弹窗' }
  }
  const btn = document.querySelector('button[aria-label="全部笔记"]')
  if (!btn || btn.disabled) return { ready: false, initFailure: null }
  const cs = getComputedStyle(btn)
  const visible = cs.display !== 'none' && cs.visibility !== 'hidden' && btn.getBoundingClientRect().width > 0
  return { ready: visible, initFailure: null }
})()`

const IS_VISIBLE_FN = `const isVisible = (el) => {
  if (!el) return false
  if (el.getAttribute('aria-hidden') === 'true' || el.closest('[aria-hidden="true"]')) return false
  const cs = getComputedStyle(el)
  if (cs.display === 'none' || cs.visibility === 'hidden') return false
  const r = el.getBoundingClientRect()
  return r.width > 0 && r.height > 0
}`

function readDirtyConflictStateExpression() {
  return `(() => {
    ${IS_VISIBLE_FN}
    const dirtyNodes = Array.from(document.querySelectorAll('[aria-label="有未保存改动"]'))
    const conflictNodes = Array.from(document.querySelectorAll('[aria-label="外部改动冲突"]'))
    const conflictDialog = Array.from(document.querySelectorAll('[data-conflict-dialog="1"]'))
      .some(isVisible)
    return {
      dirtyDomCount: dirtyNodes.length,
      dirtyVisibleCount: dirtyNodes.filter(isVisible).length,
      conflictDomCount: conflictNodes.length,
      conflictVisibleCount: conflictNodes.filter(isVisible).length,
      conflictDialogOpen: conflictDialog,
    }
  })()`
}

async function clickVisibleSelector(connection, selector, label = selector) {
  await waitForCondition(
    `等待可见按钮「${label}」`,
    () =>
      evaluate(
        connection,
        `(() => {
          ${IS_VISIBLE_FN}
          return Array.from(document.querySelectorAll(${JSON.stringify(selector)})).some(isVisible)
        })()`,
      ),
    { timeoutMs: 20_000, intervalMs: 100 },
  )
  const clicked = await evaluate(
    connection,
    `(() => {
      ${IS_VISIBLE_FN}
      const el = Array.from(document.querySelectorAll(${JSON.stringify(selector)})).find(isVisible)
      if (!el) return false
      el.click()
      return true
    })()`,
  )
  if (!clicked) throw new Error(`未能点击可见元素：${label}`)
}

async function waitForDevEndpoint(webPort, dataDir, harness) {
  const url = `http://127.0.0.1:${webPort}${DEV_ENDPOINT_ROUTE}`
  return waitForCondition(
    'dev-web 开发桥接端点',
    async () => {
      if (harness.exited()) {
        throw new Error(`dev-web-harness 提前退出：\n${harness.stderr() || harness.stdout()}`)
      }
      let response
      try {
        response = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(DEV_ENDPOINT_REQUEST_TIMEOUT_MS) })
      } catch {
        return null
      }
      if (!response.ok) return null
      const endpoint = await response.json()
      const endpointUrl = String(endpoint?.url ?? '')
      const endpointToken = String(endpoint?.token ?? '')
      const endpointDataDir = String(endpoint?.dataDir ?? '')
      if (
        !endpointUrl.startsWith('ws://127.0.0.1:') ||
        !endpointToken ||
        !endpointDataDir ||
        !samePath(endpointDataDir, dataDir)
      ) {
        throw new Error(`开发桥接端点校验失败：${JSON.stringify(endpoint)}`)
      }
      return { url: endpointUrl, token: endpointToken, dataDir: endpointDataDir }
    },
    { timeoutMs: 60_000, intervalMs: 250 },
  )
}

async function openNoteByTitle(connection, title) {
  await clickSelector(connection, 'button[aria-label="全部笔记"]')
  await waitForCondition(
    `全部笔记列表出现「${title}」`,
    () =>
      evaluate(
        connection,
        `(() => {
          const all = Array.from(document.querySelectorAll('body *'))
          return all.some(el => {
            if (el.children.length > 0) return false
            if ((el.textContent || '').trim() !== ${JSON.stringify(title)}) return false
            const r = el.getBoundingClientRect()
            return r.width > 0 && r.height > 0
          })
        })()`,
      ),
    { timeoutMs: 30_000, intervalMs: 150 },
  )
  const clicked = await evaluate(
    connection,
    `(() => {
      const target = Array.from(document.querySelectorAll('body *')).find(el => {
        if (el.children.length > 0) return false
        if ((el.textContent || '').trim() !== ${JSON.stringify(title)}) return false
        const r = el.getBoundingClientRect()
        return r.width > 0 && r.height > 0
      })
      if (!target) return false
      const clickable = target.closest('[role="button"], button, .MuiCardActionArea-root') || target
      clickable.click()
      return true
    })()`,
  )
  if (!clicked) throw new Error(`未能点击打开笔记「${title}」`)
  await waitForCondition(
    `笔记「${title}」详情视图就绪`,
    () =>
      evaluate(
        connection,
        `(() => {
          ${IS_VISIBLE_FN}
          const hasModeBtn = Array.from(document.querySelectorAll('button[aria-label="切换到编辑模式"], button[aria-label="切换到阅读模式"]'))
            .some(isVisible)
          return hasModeBtn && (document.body.textContent || '').includes(${JSON.stringify(title)})
        })()`,
      ),
    { timeoutMs: 30_000, intervalMs: 150 },
  )
}

async function runVerification(options) {
  const session = createSession('hc-ext-sync', { repoRoot: REPO_ROOT })
  let browser = null
  let connection = null
  let diagnostics = null
  let rpc = null
  let keepOnFailure = false

  const report = {
    ok: false,
    suite: 'verify-external-sync',
    sessionId: session.id,
    pageUrl: null,
    dataDir: session.dataDir,
    checks: [],
    consoleErrors: [],
    pageErrors: [],
    inPageErrors: [],
    screenshot: SCREENSHOT_FILE,
    generatedAt: null,
    error: null,
  }

  const check = (name, condition, detail) => {
    if (!condition) {
      throw new Error(`断言失败：${name}${detail ? `；${detail}` : ''}`)
    }
    report.checks.push(name)
  }

  try {
    const backendExe = options.backendExe
      ? path.resolve(options.backendExe)
      : buildGoBinary('backend-go', '.', path.join(session.tempDir, SIDECAR_EXE_NAME), 'Go 侧车')
    const hypExe = options.hypExe
      ? path.resolve(options.hypExe)
      : buildGoBinary('hyp-cli', './cmd/hyp', path.join(session.tempDir, HYP_EXE_NAME), 'hyp CLI')

    if (!fs.existsSync(backendExe)) throw new Error(`侧车不存在：${backendExe}`)
    if (!fs.existsSync(hypExe)) throw new Error(`hyp CLI 不存在：${hypExe}`)

    const webPort = session.trackPort(await reserveLoopbackPort())
    const accessPort = session.trackPort(await reserveLoopbackPort())
    const pageUrl = `http://127.0.0.1:${webPort}/`
    report.pageUrl = pageUrl

    const isolatedEnv = session.isolatedEnv()
    const viteCacheDir = path.join(session.tempDir, 'vite-cache')
    const harness = session.spawn(
      'dev-web-harness',
      process.execPath,
      [
        HARNESS_SCRIPT,
        '--web-port',
        String(webPort),
        '--data-dir',
        session.dataDir,
        '--temp-dir',
        session.tempDir,
        '--backend-exe',
        backendExe,
        '--vite-cache-dir',
        viteCacheDir,
      ],
      { cwd: REPO_ROOT, env: isolatedEnv },
    )

    const endpoint = await waitForDevEndpoint(webPort, session.dataDir, harness)
    const backendPort = Number(new URL(endpoint.url).port)
    if (Number.isInteger(backendPort) && backendPort > 0) session.trackPort(backendPort)

    // 通过真实侧车 WebSocket 配置外部访问端口与仓库密钥，并接入真实 hyp CLI。
    rpc = await SidecarRpcClient.connect(endpoint.url, endpoint.token)
    const repos = await rpc.invoke('hypercortex.repos.list', {})
    check('默认仓库已建立', Array.isArray(repos) && repos.length >= 1)
    const repoId = String(repos[0].id || '').trim()
    await rpc.invoke('hypercortex.access.savePort', { port: accessPort })
    const accessDoc = await rpc.invoke('hypercortex.access.createKey', { repoId, name: 'verify-external-sync' })
    const accessKey = String(accessDoc?.keys?.[accessDoc.keys.length - 1]?.key || '').trim()
    check('外部访问服务端口与密钥就绪', accessKey.length > 0)
    rpc.close()
    rpc = null

    const hypDataDir = path.join(session.tempDir, 'hyp-data')
    runHyp(hypExe, hypDataDir, ['config', 'set', '--endpoint', `http://127.0.0.1:${accessPort}`], isolatedEnv)
    runHyp(hypExe, hypDataDir, ['repo', 'add', '--id', 'main', '--key', accessKey, '--desc', '隔离实机验证'], isolatedEnv)
    check('真实 hyp CLI 接入隔离实例成功', true)

    // 启动真实无头浏览器页面。
    const executablePath = resolveBrowserExecutable()
    browser = await launchHeadlessBrowser({
      executablePath,
      profileDir: path.join(session.tempDir, 'browser-profile'),
    })
    const targets = await waitForPageTarget(browser.port)
    connection = await attachPageTarget(targets[0])
    diagnostics = collectDiagnostics(connection)

    await setViewport(connection, 1280, 800)
    await addInitScript(connection, INIT_ERROR_CAPTURE_SCRIPT)
    await navigate(connection, pageUrl, { timeoutMs: 60_000 })

    const readyState = await waitForCondition(
      '工作区就绪',
      async () => {
        const s = await evaluate(connection, WORKSPACE_READY_EXPRESSION)
        if (s?.initFailure) return { initFailure: s.initFailure }
        return s?.ready ? s : null
      },
      { timeoutMs: 60_000, intervalMs: 150 },
    )
    if (readyState.initFailure) throw new Error(`初始化失败：${readyState.initFailure}`)
    check('首屏工作区就绪', true)

    // =========================================================================
    // 场景 1：文本笔记阅读态未修改，外部 CLI 修改标题/简介/正文及清空简介不得误报冲突
    // =========================================================================
    const createdMd = runHypJson(
      hypExe,
      hypDataDir,
      [
        'note',
        'create',
        '-r',
        'main',
        '--title',
        '同步测试初始标题',
        '--note-description',
        '初始简介',
        '--face-kind',
        'markdown',
        '--content',
        '初始正文内容',
      ],
      isolatedEnv,
    )
    const mdNoteId = String(createdMd?.metadata?.noteId || '').trim()
    check('CLI 创建文本测试笔记', mdNoteId.length > 0)

    await openNoteByTitle(connection, '同步测试初始标题')
    await waitForCondition(
      '文本笔记正文加载完成',
      () => evaluate(connection, `(document.body.textContent || '').includes('初始正文内容')`),
      { timeoutMs: 30_000, intervalMs: 100 },
    )

    let state = await evaluate(connection, readDirtyConflictStateExpression())
    check('文本笔记初始打开无脏标无冲突', state.dirtyDomCount === 0 && state.conflictDomCount === 0 && !state.conflictDialogOpen, JSON.stringify(state))

    // 真实外部 CLI 同时改标题、简介、正文（此路径在修复前因索引先到触发竞态误脏与冲突）。
    runHypJson(
      hypExe,
      hypDataDir,
      [
        'note',
        'write',
        '-r',
        'main',
        '--note-id',
        mdNoteId,
        '--title',
        'CLI同步后新标题',
        '--note-description',
        'CLI同步后新简介',
        '--face-kind',
        'markdown',
        '--content',
        'CLI同步后新正文',
      ],
      isolatedEnv,
    )

    await waitForCondition(
      '阅读态文本笔记就地刷新外部标题与正文',
      () =>
        evaluate(
          connection,
          `(() => {
            const text = document.body.textContent || ''
            return text.includes('CLI同步后新标题') && text.includes('CLI同步后新正文')
          })()`,
        ),
      { timeoutMs: 30_000, intervalMs: 120 },
    )
    await delay(300)
    state = await evaluate(connection, readDirtyConflictStateExpression())
    check('外部改标题/简介/正文后无假脏无假冲突', state.dirtyDomCount === 0 && state.conflictDomCount === 0 && !state.conflictDialogOpen, JSON.stringify(state))

    // 真实外部 CLI 清空简介并改标题。
    runHypJson(
      hypExe,
      hypDataDir,
      [
        'note',
        'update-meta',
        '-r',
        'main',
        '--note-id',
        mdNoteId,
        '--title',
        'CLI清空简介后标题',
        '--note-description',
        '',
      ],
      isolatedEnv,
    )
    await waitForCondition(
      '清空简介并改标题后就地刷新',
      () => evaluate(connection, `(document.body.textContent || '').includes('CLI清空简介后标题')`),
      { timeoutMs: 30_000, intervalMs: 120 },
    )
    await delay(300)
    state = await evaluate(connection, readDirtyConflictStateExpression())
    check('外部清空简介后无假脏无假冲突', state.dirtyDomCount === 0 && state.conflictDomCount === 0 && !state.conflictDialogOpen, JSON.stringify(state))

    // =========================================================================
    // 场景 2：思维导图笔记进入编辑态，初始化与连续多次外部 CLI 改写均不自动变脏/冲突
    // =========================================================================
    const mindmapV1 = JSON.stringify({
      data: { text: '导图初始根节点' },
      children: [{ data: { text: '初始分支' }, children: [] }],
    })
    const createdMm = runHypJson(
      hypExe,
      hypDataDir,
      [
        'note',
        'create',
        '-r',
        'main',
        '--title',
        '导图同步笔记',
        '--face-kind',
        'mindmap',
        '--content',
        mindmapV1,
      ],
      isolatedEnv,
    )
    const mmNoteId = String(createdMm?.metadata?.noteId || '').trim()
    check('CLI 创建思维导图测试笔记', mmNoteId.length > 0)

    await openNoteByTitle(connection, '导图同步笔记')
    await clickVisibleSelector(connection, 'button[aria-label="切换到编辑模式"]', '导图切换到编辑模式')
    await waitForCondition(
      '思维导图编辑态画布渲染完成',
      () =>
        evaluate(
          connection,
          `(() => {
            ${IS_VISIBLE_FN}
            return Array.from(document.querySelectorAll('.smm-mind-map-container svg'))
              .some(svg => isVisible(svg) && (svg.textContent || '').includes('导图初始根节点'))
          })()`,
        ),
      { timeoutMs: 30_000, intervalMs: 150 },
    )
    // 等待远超 simple-mind-map 默认 100ms 历史节流窗口，确认初始化不误脏。
    await delay(500)
    state = await evaluate(connection, readDirtyConflictStateExpression())
    check('思维导图进入编辑态后不自动变脏', state.dirtyDomCount === 0 && state.conflictDomCount === 0 && !state.conflictDialogOpen, JSON.stringify(state))

    // 第一次外部 CLI 写入精简导图 JSON（不含 uid/expand/smmVersion）。
    const mindmapV2 = JSON.stringify({
      data: { text: '导图外部更新根' },
      children: [{ data: { text: '外部新分支' }, children: [] }],
    })
    runHypJson(
      hypExe,
      hypDataDir,
      ['note', 'write', '-r', 'main', '--note-id', mmNoteId, '--face-kind', 'mindmap', '--content', mindmapV2],
      isolatedEnv,
    )
    await waitForCondition(
      '导图编辑态就地刷新第一次外部更新',
      () =>
        evaluate(
          connection,
          `(() => {
            ${IS_VISIBLE_FN}
            return Array.from(document.querySelectorAll('.smm-mind-map-container svg'))
              .some(svg => isVisible(svg) && (svg.textContent || '').includes('导图外部更新根'))
          })()`,
        ),
      { timeoutMs: 30_000, intervalMs: 150 },
    )
    await delay(500)
    state = await evaluate(connection, readDirtyConflictStateExpression())
    check('导图首次外部刷新后不自动变脏、不冲突', state.dirtyDomCount === 0 && state.conflictDomCount === 0 && !state.conflictDialogOpen, JSON.stringify(state))

    // 第二次连续外部 CLI 写入（修复前因首次刷新 100ms 后自动变脏，第二次必爆冲突）。
    const mindmapV3 = JSON.stringify({
      data: { text: '导图二次外部更新' },
      children: [{ data: { text: '二次分支' }, children: [] }],
    })
    runHypJson(
      hypExe,
      hypDataDir,
      ['note', 'write', '-r', 'main', '--note-id', mmNoteId, '--face-kind', 'mindmap', '--content', mindmapV3],
      isolatedEnv,
    )
    await waitForCondition(
      '导图编辑态就地刷新第二次外部更新',
      () =>
        evaluate(
          connection,
          `(() => {
            ${IS_VISIBLE_FN}
            return Array.from(document.querySelectorAll('.smm-mind-map-container svg'))
              .some(svg => isVisible(svg) && (svg.textContent || '').includes('导图二次外部更新'))
          })()`,
        ),
      { timeoutMs: 30_000, intervalMs: 150 },
    )
    await delay(500)
    state = await evaluate(connection, readDirtyConflictStateExpression())
    check('导图连续二次外部刷新仍无假脏无假冲突', state.dirtyDomCount === 0 && state.conflictDomCount === 0 && !state.conflictDialogOpen, JSON.stringify(state))

    // =========================================================================
    // 场景 3：真实本地未保存修改 + 外部 CLI 修改 -> 正常亮出冲突并可采用外部版本
    // =========================================================================
    await openNoteByTitle(connection, 'CLI清空简介后标题')
    await clickVisibleSelector(connection, 'button[aria-label="切换到编辑模式"]', '文本笔记切换到编辑模式')
    await waitForCondition(
      '标题输入框出现',
      () =>
        evaluate(
          connection,
          `(() => {
            ${IS_VISIBLE_FN}
            return Array.from(document.querySelectorAll('input[aria-label="编辑笔记标题"]')).some(isVisible)
          })()`,
        ),
      { timeoutMs: 15_000, intervalMs: 100 },
    )
    const edited = await evaluate(
      connection,
      `(() => {
        ${IS_VISIBLE_FN}
        const input = Array.from(document.querySelectorAll('input[aria-label="编辑笔记标题"]')).find(isVisible)
        if (!input) return false
        const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
        input.focus()
        if (setter) setter.call(input, '用户本地未保存修改')
        else input.value = '用户本地未保存修改'
        input.dispatchEvent(new Event('input', { bubbles: true }))
        return input.value === '用户本地未保存修改'
      })()`,
    )
    check('模拟真实本地未保存修改', edited === true)

    await waitForCondition(
      '真实修改后出现未保存黄点',
      async () => (await evaluate(connection, readDirtyConflictStateExpression())).dirtyVisibleCount > 0,
      { timeoutMs: 15_000, intervalMs: 100 },
    )

    runHypJson(
      hypExe,
      hypDataDir,
      [
        'note',
        'write',
        '-r',
        'main',
        '--note-id',
        mdNoteId,
        '--title',
        '外部真实冲突标题',
        '--face-kind',
        'markdown',
        '--content',
        '外部真实冲突正文',
      ],
      isolatedEnv,
    )

    await waitForCondition(
      '真实冲突亮出外部冲突绿点按钮',
      async () => (await evaluate(connection, readDirtyConflictStateExpression())).conflictVisibleCount > 0,
      { timeoutMs: 30_000, intervalMs: 120 },
    )
    await clickVisibleSelector(connection, 'button[aria-label="外部改动冲突"]', '打开外部改动冲突弹窗')
    await waitForCondition(
      '双栏冲突 Diff 窗打开',
      async () => (await evaluate(connection, readDirtyConflictStateExpression())).conflictDialogOpen,
      { timeoutMs: 15_000, intervalMs: 100 },
    )
    const dualPaneReady = await evaluate(
      connection,
      `(() => {
        ${IS_VISIBLE_FN}
        const dlg = Array.from(document.querySelectorAll('[data-conflict-dialog="1"]')).find(isVisible)
        if (!dlg) return false
        const minePane = dlg.querySelector('[data-conflict-pane="mine"]')
        const extPane = dlg.querySelector('[data-conflict-pane="external"]')
        return Boolean(
          isVisible(minePane) &&
          isVisible(extPane) &&
          minePane.querySelector('[data-face-diff-view]') &&
          extPane.querySelector('[data-face-diff-view]'),
        )
      })()`,
    )
    check('真实冲突正常唤出双栏插件化 Diff 对照窗', dualPaneReady === true)

    await clickVisibleSelector(connection, '[data-conflict-select="external"]', '选择采用外部修改')
    await waitForCondition(
      '冲突窗已切换到外部修改方案',
      () =>
        evaluate(
          connection,
          `(() => {
            ${IS_VISIBLE_FN}
            const extPane = Array.from(document.querySelectorAll('[data-conflict-pane="external"]')).find(isVisible)
            return extPane?.getAttribute('data-conflict-selected') === '1'
          })()`,
        ),
      { timeoutMs: 5_000, intervalMs: 80 },
    )
    await clickVisibleSelector(connection, '[data-conflict-accept-btn="1"]', '接受外部修改')
    check('在冲突窗选择采用外部修改并接受', true)

    await waitForCondition(
      '采用外部修改后弹窗关闭且清除全部脏标与冲突',
      async () => {
        const s = await evaluate(connection, readDirtyConflictStateExpression())
        const titleValue = await evaluate(
          connection,
          `(() => {
            ${IS_VISIBLE_FN}
            const input = Array.from(document.querySelectorAll('input[aria-label="编辑笔记标题"]')).find(isVisible)
            return String(input?.value || '')
          })()`,
        )
        return !s.conflictDialogOpen && s.dirtyDomCount === 0 && s.conflictDomCount === 0 && titleValue === '外部真实冲突标题'
      },
      { timeoutMs: 20_000, intervalMs: 120 },
    )
    check('采用外部修改后状态干净且标题与内容同步', true)

    const screenshotPath = path.join(session.evidenceDir, SCREENSHOT_FILE)
    const screenshotBytes = await captureScreenshot(connection, screenshotPath)
    check('页面截图大于 1KB', screenshotBytes > SCREENSHOT_MIN_BYTES, `${screenshotBytes} 字节`)

    const inPageErrors = await evaluate(
      connection,
      `Array.isArray(window.__hypercortexVerifyErrors) ? window.__hypercortexVerifyErrors.slice() : null`,
    )
    check('页面异常监听器已安装', Array.isArray(inPageErrors))
    report.inPageErrors = Array.isArray(inPageErrors) ? inPageErrors : []
    report.consoleErrors = diagnostics.consoleErrors.slice()
    report.pageErrors = diagnostics.pageErrors.slice()
    check('console error 为 0', report.consoleErrors.length === 0, JSON.stringify(report.consoleErrors.slice(0, 8)))
    const uncaught = [...report.pageErrors, ...report.inPageErrors]
    check('页面未捕获异常为 0', uncaught.length === 0, JSON.stringify(uncaught.slice(0, 8)))

    diagnostics.dispose()
    diagnostics = null
    connection.close()
    connection = null
    await browser.close()
    browser = null

    await session.stopAll()
    await session.assertTrackedPortsClosed()
    session.assertSentinelClean('verify-external-sync')
    session.assertWorkspaceClean('verify-external-sync')

    report.ok = true
    report.generatedAt = new Date().toISOString()
    session.writeEvidenceJson(REPORT_FILE, report)
    process.stdout.write(
      `[verify-external-sync] PASS | session=${session.id} | checks=${report.checks.length} | screenshot=${screenshotBytes}B\n`,
    )
    return 0
  } catch (error) {
    keepOnFailure = true
    report.error = String(error?.message || error)
    report.generatedAt = new Date().toISOString()
    const reportPath = session.writeEvidenceJson(REPORT_FILE, report)
    process.stderr.write(`[verify-external-sync] FAIL：${report.error}\n`)
    process.stderr.write(`[verify-external-sync] 留证报告：${reportPath}\n`)
    return 1
  } finally {
    rpc?.close()
    diagnostics?.dispose()
    connection?.close()
    if (browser) await browser.close()
    await session.close({ keepDir: keepOnFailure, verifyPorts: false })
  }
}

async function main() {
  let options
  try {
    options = parseArgs(process.argv.slice(2))
  } catch (error) {
    process.stderr.write(`[verify-external-sync] 参数错误：${error.message}\n${HELP_TEXT}`)
    process.exitCode = 2
    return
  }
  if (options.help) {
    process.stdout.write(HELP_TEXT)
    return
  }
  process.exitCode = await runVerification(options)
}

const isDirectRun =
  process.argv[1] !== undefined &&
  pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url

if (isDirectRun) {
  main()
}
